//! B1 synthetic-only service acceptance. No installed profile or native binary.
#[path = "support/schema_two.rs"]
mod schema_two;
use chrono::{Days, FixedOffset, Utc};
use rusqlite::{params, Connection};
use std::{
    path::Path,
    sync::{Arc, Barrier},
};
use xl_billing_core::{infrastructure::sqlite, *};

fn today() -> String {
    Utc::now()
        .with_timezone(&FixedOffset::east_opt(19_800).unwrap())
        .date_naive()
        .to_string()
}
fn filter() -> ListFilter {
    ListFilter {
        party_id: None,
        from_date: None,
        to_date: None,
        offset: 0,
        limit: 200,
    }
}
fn report(kind: &str, as_of: &str) -> ReportFilter {
    ReportFilter {
        kind: kind.into(),
        party_id: None,
        from_date: None,
        to_date: None,
        as_of_date: as_of.into(),
        offset: 0,
        limit: 200,
    }
}
fn fixture(path: &Path) -> (Backend, InvoiceInput) {
    let db = Backend::open(path).unwrap();
    db.save_business(BusinessInput {
        name: "Synthetic B1".into(),
        address: "".into(),
        phone: "".into(),
    })
    .unwrap();
    let party = db
        .create_party(PartyInput {
            name: "Synthetic ग्राहक 商店".into(),
            city: "".into(),
            address: "".into(),
            phone: "".into(),
            creation: Some(PartyCreation {
                idempotency_key: "party-opening".into(),
                opening_balance_paise: "30000".into(),
                opening_date: "2000-01-01".into(),
            }),
        })
        .unwrap();
    let item = db
        .create_item(ItemInput {
            name: "Synthetic Item".into(),
            unit: "pcs".into(),
            sale_rate_paise: "10000".into(),
            qty_precision: 0,
            brand: "".into(),
            packing: "".into(),
        })
        .unwrap();
    (
        db,
        InvoiceInput {
            idempotency_key: "invoice-one".into(),
            party_id: party.id,
            invoice_date: "2000-01-02".into(),
            due_date: None,
            notes: "".into(),
            lines: vec![LineInput {
                item_id: item.id,
                packs: "".into(),
                qty: "1".into(),
                rate_paise: "10000".into(),
            }],
            discount: DiscountInput {
                kind: "AMOUNT".into(),
                value: "0".into(),
            },
            received_paise: "0".into(),
            payment_method: "Cash".into(),
            editor_state: None,
        },
    )
}
fn receipt(db: &Backend, input: &InvoiceInput, key: &str) -> Payment {
    let invoice = db.create_invoice(input.clone()).unwrap();
    db.create_payment(PaymentInput {
        idempotency_key: key.into(),
        party_id: input.party_id.clone(),
        payment_date: "2000-01-05".into(),
        amount_paise: "1001".into(),
        method: "UPI".into(),
        reference: "Synthetic RCPT-एक".into(),
        notes: "Preserve original".into(),
        allocations: vec![PaymentAllocation {
            invoice_id: invoice.id,
            amount_paise: "1001".into(),
        }],
        opening_allocations: vec![],
    })
    .unwrap()
}
fn move_input(p: &Payment, key: &str) -> MovePaymentToBinInput {
    MovePaymentToBinInput {
        payment_id: p.id.clone(),
        idempotency_key: key.into(),
        reason: "Synthetic owner correction".into(),
    }
}
fn count(c: &Connection, table: &str) -> i64 {
    c.query_row(&format!("SELECT count(*) FROM {table}"), [], |r| r.get(0))
        .unwrap()
}
fn original_rows(c: &Connection, table: &str) -> Vec<String> {
    let mut s = c
        .prepare(&format!("SELECT * FROM {table} ORDER BY 1"))
        .unwrap();
    let columns = s.column_count();
    s.query_map([], |r| {
        Ok((0..columns)
            .map(|i| format!("{:?}", r.get_ref(i).unwrap()))
            .collect::<Vec<_>>()
            .join("|"))
    })
    .unwrap()
    .map(Result::unwrap)
    .collect()
}

#[test]
fn schema_nine_upgrade_preserves_financial_history_and_fresh_ten_is_empty() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("genuine-nine.sqlite3");
    schema_two::fixture(&path);
    let mut c = Connection::open(&path).unwrap();
    c.execute_batch("PRAGMA foreign_keys=OFF;").unwrap();
    let tx = c.transaction().unwrap();
    for (v, sql) in [
        (3, include_str!("../migrations/0003_party_city.sql")),
        (4, include_str!("../migrations/0004_legacy_openings.sql")),
        (5, include_str!("../migrations/0005_unified_legacy.sql")),
        (6, include_str!("../migrations/0006_manual_openings.sql")),
        (7, include_str!("../migrations/0007_numbering.sql")),
        (
            8,
            include_str!("../migrations/0008_sales_column_widths.sql"),
        ),
        (
            9,
            include_str!("../migrations/0009_invoice_print_options.sql"),
        ),
    ] {
        tx.execute_batch(sql).unwrap();
        tx.execute(
            "INSERT INTO schema_migrations VALUES(?1,?2,'2026-11-05T00:00:00.000Z')",
            params![v, sqlite::checksum(sql.as_bytes())],
        )
        .unwrap();
    }
    tx.commit().unwrap();
    sqlite::validate_database_version(&c, 9).unwrap();
    let ledger = original_rows(&c, "schema_migrations");
    let history = schema_two::records(&path);
    assert!(count(&c, "payments") > 0);
    drop(c);
    let db = Backend::open(&path).unwrap();
    assert_eq!(db.health().unwrap().schema_version, 10);
    assert!(db.list_recycle_bin_entries(filter()).unwrap().is_empty());
    assert_eq!(schema_two::records(&path), history);
    let c = Connection::open(&path).unwrap();
    assert_eq!(&original_rows(&c, "schema_migrations")[..9], ledger);
    assert_eq!(count(&c, "schema_migrations"), 10);
    assert!(dir.path().join("verified-backups").exists());
    let (fresh, _) = fixture(&dir.path().join("fresh.sqlite3"));
    assert_eq!(fresh.health().unwrap().schema_version, 10);
    assert!(fresh.list_recycle_bin_entries(filter()).unwrap().is_empty());
}

#[test]
fn multi_invoice_and_opening_reversal_reconciles_reports_history_and_restart() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("reconcile.sqlite3");
    let (db, mut input) = fixture(&path);
    let one = db.create_invoice(input.clone()).unwrap();
    input.idempotency_key = "invoice-two".into();
    input.lines[0].rate_paise = "20000".into();
    let two = db.create_invoice(input.clone()).unwrap();
    let opening = db
        .list_opening_receivables(Some(input.party_id.clone()))
        .unwrap()[0]
        .clone();
    let p = db
        .create_payment(PaymentInput {
            idempotency_key: "multi-allocation".into(),
            party_id: input.party_id.clone(),
            payment_date: "2000-01-05".into(),
            amount_paise: "6006".into(),
            method: "Bank".into(),
            reference: "Synthetic multi".into(),
            notes: "Original receipt".into(),
            allocations: vec![
                PaymentAllocation {
                    invoice_id: one.id.clone(),
                    amount_paise: "1001".into(),
                },
                PaymentAllocation {
                    invoice_id: two.id.clone(),
                    amount_paise: "2002".into(),
                },
            ],
            opening_allocations: vec![OpeningAllocation {
                opening_receivable_id: opening.id.clone(),
                amount_paise: "3003".into(),
            }],
        })
        .unwrap();
    let c = Connection::open(&path).unwrap();
    let tables = [
        "payment_allocations",
        "opening_allocations",
        "invoice_revisions",
        "opening_versions",
    ];
    let before: Vec<_> = tables.iter().map(|t| original_rows(&c, t)).collect();
    let historical: Vec<_> = ["RECEIVABLES", "AGING", "STATEMENT", "SALES"]
        .iter()
        .map(|kind| db.financial_report(report(kind, "2000-01-10")).unwrap())
        .collect();
    assert_eq!(db.get_invoice(&one.id).unwrap().balance_paise, "8999");
    assert_eq!(db.get_invoice(&two.id).unwrap().balance_paise, "17998");
    assert_eq!(
        db.list_opening_receivables(None).unwrap()[0].balance_paise,
        "26997"
    );
    assert_eq!(
        db.bootstrap().unwrap().parties[0].outstanding_paise,
        "53994"
    );
    let entry = db
        .move_payment_to_bin(move_input(&p, "trash-multi"))
        .unwrap();
    assert_eq!(entry.deleted_on, today());
    assert_eq!(db.get_invoice(&one.id).unwrap().balance_paise, "10000");
    assert_eq!(db.get_invoice(&two.id).unwrap().balance_paise, "20000");
    assert_eq!(
        db.list_opening_receivables(None).unwrap()[0].balance_paise,
        "30000"
    );
    assert_eq!(
        db.bootstrap().unwrap().parties[0].outstanding_paise,
        "60000"
    );
    for (i, kind) in ["RECEIVABLES", "AGING", "STATEMENT", "SALES"]
        .iter()
        .enumerate()
    {
        assert_eq!(
            db.financial_report(report(kind, "2000-01-10")).unwrap(),
            historical[i]
        );
    }
    for kind in ["RECEIVABLES", "AGING", "STATEMENT"] {
        assert_eq!(
            db.financial_report(report(kind, &today()))
                .unwrap()
                .balance_paise,
            "60000"
        );
    }
    assert_eq!(db.list_payments(filter()).unwrap().active_total_paise, "0");
    assert_eq!(
        tables
            .iter()
            .map(|t| original_rows(&c, t))
            .collect::<Vec<_>>(),
        before
    );
    let stored: String = c
        .query_row(
            "SELECT original_snapshot_json FROM recycle_bin_entries",
            [],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!(serde_json::from_str::<Payment>(&stored).unwrap(), p);
    let reversed = db.list_payments(filter()).unwrap().rows.remove(0);
    let mut expected = p.clone();
    expected.status = "REVERSED".into();
    expected.reversal_reason = reversed.reversal_reason.clone();
    expected.reversed_at = reversed.reversed_at.clone();
    assert_eq!(reversed, expected);
    for action in ["REVERSED", "MOVED_TO_BIN"] {
        assert_eq!(
            c.query_row(
                "SELECT count(*) FROM audit_events WHERE entity_id=?1 AND action=?2",
                params![p.id, action],
                |r| r.get::<_, i64>(0)
            )
            .unwrap(),
            1
        );
    }
    for sql in [
        "UPDATE recycle_bin_entries SET reason='rewrite'",
        "DELETE FROM recycle_bin_entries",
        "UPDATE audit_events SET action='rewrite'",
        "DELETE FROM audit_events",
    ] {
        assert!(c.execute(sql, []).is_err(), "{sql}");
    }
    drop(db);
    let reopened = Backend::open(&path).unwrap();
    assert_eq!(
        reopened.list_recycle_bin_entries(filter()).unwrap(),
        vec![entry.clone()]
    );
    assert_eq!(
        reopened
            .move_payment_to_bin(move_input(&p, "trash-multi"))
            .unwrap(),
        entry
    );
    assert_eq!(reopened.health().unwrap().foreign_key_violations, 0);
}

#[test]
fn duplicate_and_conflicting_requests_keep_reverse_and_bin_intents_distinct() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("keys.sqlite3");
    let (db, mut input) = fixture(&path);
    let p = receipt(&db, &input, "receipt-one");
    let request = move_input(&p, "bin-key");
    let entry = db.move_payment_to_bin(request.clone()).unwrap();
    assert_eq!(db.move_payment_to_bin(request.clone()).unwrap(), entry);
    let mut conflict = request.clone();
    conflict.reason = "Different reason".into();
    assert!(db
        .move_payment_to_bin(conflict)
        .unwrap_err()
        .contains("different data"));
    assert!(db
        .move_payment_to_bin(move_input(&p, "another-key"))
        .unwrap_err()
        .contains("already reversed"));
    assert!(db
        .reverse_payment(ReversePaymentInput {
            payment_id: p.id.clone(),
            idempotency_key: request.idempotency_key,
            reason: request.reason
        })
        .unwrap_err()
        .contains("different data"));
    input.idempotency_key = "second-invoice".into();
    let other = receipt(&db, &input, "receipt-two");
    assert!(db
        .move_payment_to_bin(move_input(&other, "bin-key"))
        .unwrap_err()
        .contains("different data"));
    let reverse = ReversePaymentInput {
        payment_id: other.id.clone(),
        idempotency_key: "direct-reverse".into(),
        reason: "Direct correction".into(),
    };
    let reversed = db.reverse_payment(reverse.clone()).unwrap();
    assert_eq!(db.reverse_payment(reverse.clone()).unwrap(), reversed);
    let direct_bin = MovePaymentToBinInput {
        payment_id: other.id.clone(),
        idempotency_key: reverse.idempotency_key,
        reason: reverse.reason,
    };
    assert!(db
        .move_payment_to_bin(direct_bin)
        .unwrap_err()
        .contains("different data"));
    assert!(db
        .move_payment_to_bin(move_input(&other, "new-bin-key"))
        .unwrap_err()
        .contains("already reversed"));
    assert_eq!(db.list_recycle_bin_entries(filter()).unwrap(), vec![entry]);
    assert_eq!(
        count(&Connection::open(path).unwrap(), "recycle_bin_entries"),
        1
    );
}

#[test]
fn every_write_failure_rolls_back_reversal_intent_audits_and_allocation_effects() {
    for failure in [
        "CREATE TRIGGER synthetic_failure BEFORE INSERT ON recycle_bin_entries BEGIN SELECT RAISE(ABORT,'synthetic trash failure'); END;",
        "CREATE TRIGGER synthetic_failure BEFORE INSERT ON audit_events WHEN NEW.action='REVERSED' BEGIN SELECT RAISE(ABORT,'synthetic reversal audit failure'); END;",
        "CREATE TRIGGER synthetic_failure BEFORE INSERT ON audit_events WHEN NEW.action='MOVED_TO_BIN' BEGIN SELECT RAISE(ABORT,'synthetic bin audit failure'); END;",
    ] {
        let dir=tempfile::tempdir().unwrap(); let path=dir.path().join("rollback.sqlite3");
        let (db,input)=fixture(&path); let p=receipt(&db,&input,"receipt"); let c=Connection::open(&path).unwrap();
        let before=db.bootstrap().unwrap(); let audits=original_rows(&c,"audit_events"); let payments=original_rows(&c,"payments");
        c.execute_batch(failure).unwrap();
        assert!(db.move_payment_to_bin(move_input(&p,"retry-key")).unwrap_err().contains("synthetic"));
        assert_eq!(db.bootstrap().unwrap(),before); assert_eq!(original_rows(&c,"payments"),payments);
        assert_eq!(original_rows(&c,"audit_events"),audits); assert_eq!(count(&c,"recycle_bin_entries"),0);
        c.execute_batch("DROP TRIGGER synthetic_failure;").unwrap();
        db.move_payment_to_bin(move_input(&p,"retry-key")).unwrap();
        assert_eq!(count(&c,"recycle_bin_entries"),1);
    }
}

#[test]
fn invalid_reason_unknown_initial_imported_and_legacy_receipts_are_rejected() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("protected.sqlite3");
    let (db, mut input) = fixture(&path);
    let p = receipt(&db, &input, "ordinary");
    for reason in ["", "  ", "\0", &"x".repeat(1001)] {
        let mut req = move_input(&p, "invalid");
        req.reason = reason.into();
        assert!(db.move_payment_to_bin(req).is_err());
    }
    let mut unknown = move_input(&p, "unknown");
    unknown.payment_id = "unrecognized-old-source".into();
    assert!(db
        .move_payment_to_bin(unknown)
        .unwrap_err()
        .contains("current business"));
    input.idempotency_key = "initial-invoice".into();
    input.received_paise = "500".into();
    let issued = db.create_invoice(input.clone()).unwrap();
    let initial = db
        .list_payments(filter())
        .unwrap()
        .rows
        .into_iter()
        .find(|r| r.idempotency_key == format!("invoice:{}", issued.id))
        .unwrap();
    assert!(db
        .move_payment_to_bin(move_input(&initial, "initial-bin"))
        .unwrap_err()
        .contains("Initial invoice"));
    let c = Connection::open(&path).unwrap();
    // Deliberately synthetic provenance fixture, using existing immutable source tables.
    let business = db.bootstrap().unwrap().business.unwrap().id;
    c.execute("INSERT INTO import_batches(id,business_id,source_sha256,source_created_at,cutoff_date,synthetic_only,summary_json,created_at) VALUES('batch',?1,?2,'2000-01-01','2000-01-01',1,'{}','2000-01-01')",params![business,"a".repeat(64)]).unwrap();
    c.execute("INSERT INTO imported_invoice_snapshots(invoice_id,batch_id,source_collection,source_id,source_version,source_state,snapshot_json,snapshot_sha256) VALUES(?1,'batch','invoices','source','1','active','{}',?2)",params![issued.id,"b".repeat(64)]).unwrap();
    c.execute("INSERT INTO imported_payment_sources(payment_id,invoice_id,batch_id,source_id,source_mode) VALUES(?1,?2,'batch','original-receipt','CASH')",params![p.id,issued.id]).unwrap();
    let source = original_rows(&c, "imported_payment_sources");
    assert!(db
        .move_payment_to_bin(move_input(&p, "imported-bin"))
        .unwrap_err()
        .contains("Imported receipts"));
    // A legacy-key record without provenance is also protected, rather than guessed ordinary.
    c.execute("INSERT INTO payments(id,business_id,party_id,payment_date,amount_paise,method,idempotency_key,created_at) VALUES('legacy-receipt',?1,?2,'2000-01-05',1,'Cash','legacy:source','2000-01-05')",params![business,input.party_id]).unwrap();
    c.execute("INSERT INTO payment_allocations(id,payment_id,invoice_id,amount_paise) VALUES('legacy-allocation','legacy-receipt',?1,1)",[issued.id]).unwrap();
    let mut legacy = move_input(&p, "legacy-bin");
    legacy.payment_id = "legacy-receipt".into();
    assert!(db
        .move_payment_to_bin(legacy)
        .unwrap_err()
        .contains("Legacy source"));
    assert_eq!(original_rows(&c, "imported_payment_sources"), source);
    assert_eq!(count(&c, "recycle_bin_entries"), 0);
}

#[test]
fn list_is_read_only_exact_camel_case_unicode_filtered_and_business_scoped() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("contract.sqlite3");
    let (db, mut input) = fixture(&path);
    // Beyond Number.MAX_SAFE_INTEGER, within checked i64 totals including opening.
    input.lines[0].rate_paise = "9007199254740993".into();
    let invoice = db.create_invoice(input.clone()).unwrap();
    let p = db
        .create_payment(PaymentInput {
            idempotency_key: "large".into(),
            party_id: input.party_id.clone(),
            payment_date: "2000-01-05".into(),
            amount_paise: "9007199254740993".into(),
            method: "Cash".into(),
            reference: "Synthetic बड़े".into(),
            notes: "".into(),
            allocations: vec![PaymentAllocation {
                invoice_id: invoice.id,
                amount_paise: "9007199254740993".into(),
            }],
            opening_allocations: vec![],
        })
        .unwrap();
    let entry = db.move_payment_to_bin(move_input(&p, "large-bin")).unwrap();
    let c = Connection::open(&path).unwrap();
    let before = original_rows(&c, "audit_events");
    let entries = db.list_recycle_bin_entries(filter()).unwrap();
    assert_eq!(
        serde_json::to_value(&entries[0]).unwrap(),
        serde_json::json!({"id":entry.id,"transactionDate":"2000-01-05","reference":p.reference,"partyName":p.party_name,"transactionType":"Payment-In","paymentMethod":"Cash","amountPaise":"9007199254740993","deletedOn":today()})
    );
    assert_eq!(original_rows(&c, "audit_events"), before);
    let yesterday = Utc::now()
        .with_timezone(&FixedOffset::east_opt(19_800).unwrap())
        .date_naive()
        .checked_sub_days(Days::new(1))
        .unwrap()
        .to_string();
    let mut f = filter();
    f.to_date = Some(yesterday);
    assert!(db.list_recycle_bin_entries(f).unwrap().is_empty());
    let mut f = filter();
    f.from_date = Some(today());
    f.to_date = Some(today());
    f.party_id = Some(input.party_id.clone());
    assert_eq!(db.list_recycle_bin_entries(f).unwrap(), entries);
    let mut f = filter();
    f.offset = 1;
    assert!(db.list_recycle_bin_entries(f).unwrap().is_empty());
    let mut f = filter();
    f.party_id = Some("another-party".into());
    assert!(db.list_recycle_bin_entries(f).unwrap().is_empty());
    // Current product has one business. Synthetic alternate selector exercises
    // explicit business scoping even if foreign rows exist in a damaged profile.
    c.execute_batch("PRAGMA ignore_check_constraints=ON; UPDATE businesses SET singleton=2; INSERT INTO businesses(id,singleton,name,created_at,updated_at) VALUES('foreign',1,'Synthetic alternate','2000-01-01','2000-01-01'); PRAGMA ignore_check_constraints=OFF;").unwrap();
    assert!(db.list_recycle_bin_entries(filter()).unwrap().is_empty());
    assert!(db
        .move_payment_to_bin(move_input(&p, "foreign-key"))
        .unwrap_err()
        .contains("current business"));
    assert!(db
        .move_payment_to_bin(move_input(&p, "large-bin"))
        .unwrap_err()
        .contains("current business"));
}

#[test]
fn concurrent_clicks_on_independent_connections_commit_one_event() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("race.sqlite3");
    let (db, input) = fixture(&path);
    let p = receipt(&db, &input, "race-receipt");
    let other = Backend::open(&path).unwrap();
    let barrier = Arc::new(Barrier::new(2));
    let request = move_input(&p, "race-bin");
    let a_barrier = barrier.clone();
    let a_request = request.clone();
    let a = std::thread::spawn(move || {
        a_barrier.wait();
        db.move_payment_to_bin(a_request)
    });
    let b = std::thread::spawn(move || {
        barrier.wait();
        other.move_payment_to_bin(request)
    });
    assert_eq!(a.join().unwrap().unwrap(), b.join().unwrap().unwrap());
    let c = Connection::open(path).unwrap();
    assert_eq!(count(&c, "recycle_bin_entries"), 1);
    assert_eq!(
        c.query_row(
            "SELECT count(*) FROM audit_events WHERE action IN ('REVERSED','MOVED_TO_BIN')",
            [],
            |r| r.get::<_, i64>(0)
        )
        .unwrap(),
        2
    );
}

#[test]
fn india_midnight_dates_and_tied_timestamp_pagination_are_stable() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("synthetic-clock.sqlite3");
    let (db, mut input) = fixture(&path);
    let mut expected = Vec::new();
    let c = Connection::open(&path).unwrap();
    // These are explicit synthetic recorded mutations, never a production clock
    // input. Events are only INSERTed; no immutable event is rewritten.
    for (n, at, day) in [
        (1, "2026-11-04T18:29:59.999Z", "2026-11-04"),
        (2, "2026-11-04T18:30:00.000Z", "2026-11-05"),
        (3, "2026-11-04T18:30:00.000Z", "2026-11-05"),
    ] {
        input.idempotency_key = format!("clock-invoice-{n}");
        let p = receipt(&db, &input, &format!("clock-receipt-{n}"));
        let request = move_input(&p, &format!("clock-bin-{n}"));
        let hash = sqlite::checksum(
            serde_json::to_string(&("MOVED_TO_BIN", &request))
                .unwrap()
                .as_bytes(),
        );
        let snapshot = serde_json::to_string(&p).unwrap();
        let id = format!("00000000-0000-4000-8000-{n:012}");
        let business = db.bootstrap().unwrap().business.unwrap().id;
        c.execute("UPDATE payments SET status='REVERSED',reversal_reason=?1,reversed_at=?2,reversal_key=?3,reversal_hash=?4 WHERE id=?5",params![request.reason,at,request.idempotency_key,hash,p.id]).unwrap();
        c.execute("INSERT INTO recycle_bin_entries(id,business_id,entity_type,entity_id,deleted_at,reason,idempotency_key,request_hash,original_snapshot_json,original_snapshot_hash,transaction_date,reference,party_name,payment_method,amount_paise) VALUES(?1,?2,'PAYMENT',?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14)",params![id,business,p.id,at,request.reason,request.idempotency_key,hash,snapshot,sqlite::checksum(snapshot.as_bytes()),p.payment_date,p.reference,p.party_name,p.method,p.amount_paise]).unwrap();
        expected.push((id, day.to_string()));
    }
    expected.reverse();
    let rows = db.list_recycle_bin_entries(filter()).unwrap();
    assert_eq!(
        rows.iter()
            .map(|r| (r.id.clone(), r.deleted_on.clone()))
            .collect::<Vec<_>>(),
        expected
    );
    let mut f = filter();
    f.limit = 1;
    f.offset = 1;
    assert_eq!(
        db.list_recycle_bin_entries(f).unwrap(),
        vec![rows[1].clone()]
    );
    let mut f = filter();
    f.from_date = Some("2026-11-05".into());
    f.to_date = f.from_date.clone();
    assert_eq!(db.list_recycle_bin_entries(f).unwrap(), rows[..2]);
    assert!(serde_json::from_value::<MovePaymentToBinInput>(serde_json::json!({"paymentId":"id","idempotencyKey":"key","reason":"reason","deletedOn":"2000-01-01"})).is_err());
}

#[test]
fn bin_preserves_existing_checked_overflow_guard_without_partial_events() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("overflow.sqlite3");
    let (db, mut input) = fixture(&path);
    // Keep total Party debt within i64 while the first invoice is fully paid.
    let max = (i64::MAX - 30000).to_string();
    input.lines[0].rate_paise = max.clone();
    let invoice = db.create_invoice(input.clone()).unwrap();
    let p = db
        .create_payment(PaymentInput {
            idempotency_key: "max-receipt".into(),
            party_id: input.party_id.clone(),
            payment_date: "2000-01-05".into(),
            amount_paise: max.clone(),
            method: "Cash".into(),
            reference: "".into(),
            notes: "".into(),
            allocations: vec![PaymentAllocation {
                invoice_id: invoice.id,
                amount_paise: max,
            }],
            opening_allocations: vec![],
        })
        .unwrap();
    input.idempotency_key = "max-second".into();
    db.create_invoice(input).unwrap();
    assert!(db
        .move_payment_to_bin(move_input(&p, "overflow-bin"))
        .unwrap_err()
        .contains("money limit"));
    assert!(db.list_recycle_bin_entries(filter()).unwrap().is_empty());
    assert_eq!(db.list_payments(filter()).unwrap().rows[0], p);
    let c = Connection::open(path).unwrap();
    assert_eq!(
        c.query_row(
            "SELECT count(*) FROM audit_events WHERE action IN ('REVERSED','MOVED_TO_BIN')",
            [],
            |r| r.get::<_, i64>(0)
        )
        .unwrap(),
        0
    );
}
