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
            party_type: Default::default(),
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
fn schema_nine_upgrade_preserves_financial_history_and_fresh_current_is_empty() {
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
    assert_eq!(db.health().unwrap().schema_version, sqlite::SCHEMA_VERSION);
    assert!(db.list_recycle_bin_entries(filter()).unwrap().is_empty());
    assert_eq!(schema_two::records(&path), history);
    let c = Connection::open(&path).unwrap();
    assert_eq!(&original_rows(&c, "schema_migrations")[..9], ledger);
    assert_eq!(count(&c, "schema_migrations"), sqlite::SCHEMA_VERSION);
    assert!(dir.path().join("verified-backups").exists());
    let (fresh, _) = fixture(&dir.path().join("fresh.sqlite3"));
    assert_eq!(
        fresh.health().unwrap().schema_version,
        sqlite::SCHEMA_VERSION
    );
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

fn sale_move(i: &Invoice, key: &str) -> MoveInvoiceToBinInput {
    MoveInvoiceToBinInput {
        invoice_id: i.id.clone(),
        expected_revision: i.revision,
        idempotency_key: key.into(),
        reason: "Synthetic Sale correction".into(),
    }
}
fn direct_cancel(i: &Invoice, key: &str) -> CancelInvoiceInput {
    CancelInvoiceInput {
        invoice_id: i.id.clone(),
        expected_revision: i.revision,
        idempotency_key: key.into(),
        reason: "Synthetic Sale correction".into(),
    }
}

#[test]
fn zero_total_sales_issue_and_direct_cancel_but_bin_rejection_has_no_effects() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("zero-total-sale.sqlite3");
    let (db, mut input) = fixture(&path);
    input.discount.value = "10000".into();
    let invoice = db.create_invoice(input).unwrap();
    assert_eq!(invoice.total_paise, "0");
    assert_eq!(invoice.status, "ISSUED");
    let c = Connection::open(&path).unwrap();
    let tables = [
        "invoices",
        "invoice_lines",
        "invoice_revisions",
        "invoice_operations",
        "invoice_edit_context",
        "audit_events",
        "payments",
        "payment_allocations",
        "recycle_bin_entries",
    ];
    let before: Vec<_> = tables.iter().map(|t| original_rows(&c, t)).collect();
    assert_eq!(
        db.move_invoice_to_bin(sale_move(&invoice, "zero-total-bin"))
            .unwrap_err(),
        "Zero-total Sales cannot currently be moved to Recycle Bin; awaiting reviewed support."
    );
    for (n, table) in tables.iter().enumerate() {
        assert_eq!(original_rows(&c, table), before[n], "{table}");
    }
    assert_eq!(db.get_invoice(&invoice.id).unwrap(), invoice);
    assert_eq!(count(&c, "recycle_bin_entries"), 0);
    assert!(db.list_recycle_bin_entries(filter()).unwrap().is_empty());

    let cancelled = db
        .cancel_invoice(direct_cancel(&invoice, "zero-total-bin"))
        .unwrap();
    assert_eq!(cancelled.status, "CANCELLED");
    assert_eq!(cancelled.total_paise, "0");
    assert_eq!(cancelled.revision, invoice.revision + 1);
    assert_eq!(count(&c, "recycle_bin_entries"), 0);
    assert!(db.list_recycle_bin_entries(filter()).unwrap().is_empty());
}

#[test]
fn sales_move_preserves_originals_number_lines_audit_and_as_of_reports_on_restart() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("sale.sqlite3");
    let (db, mut input) = fixture(&path);
    // Exact string amounts above the JS safe-integer limit.
    input.lines[0].rate_paise = "9007199254740993".into();
    input.notes = "Synthetic मूल 商店".into();
    let invoice = db.create_invoice(input.clone()).unwrap();
    let c = Connection::open(&path).unwrap();
    let lines = original_rows(&c, "invoice_lines");
    let before_history = db.invoice_history(&invoice.id).unwrap();
    let before_reports: Vec<_> = ["SALES", "RECEIVABLES", "AGING", "STATEMENT"]
        .iter()
        .map(|k| db.financial_report(report(k, "2000-02-01")).unwrap())
        .collect();
    assert_eq!(
        db.bootstrap().unwrap().parties[0].outstanding_paise,
        "9007199254770993"
    );
    let request = sale_move(&invoice, "sale-bin");
    let entry = db.move_invoice_to_bin(request.clone()).unwrap();
    assert_eq!(
        serde_json::to_value(&entry).unwrap(),
        serde_json::json!({"id":entry.id,"transactionDate":invoice.invoice_date,"reference":invoice.invoice_number,"partyName":invoice.party_name,"transactionType":"Sale","paymentMethod":null,"amountPaise":"9007199254740993","deletedOn":today()})
    );
    let mut cancelled = invoice.clone();
    cancelled.status = "CANCELLED".into();
    cancelled.revision += 1;
    assert_eq!(db.get_invoice(&invoice.id).unwrap(), cancelled);
    assert_eq!(original_rows(&c, "invoice_lines"), lines);
    let history = db.invoice_history(&invoice.id).unwrap();
    assert_eq!(history[0], before_history[0]);
    assert_eq!(history[1].invoice, cancelled);
    assert_eq!(history[1].action, "CANCELLED");
    let snapshot: String = c
        .query_row(
            "SELECT original_snapshot_json FROM recycle_bin_entries",
            [],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!(serde_json::from_str::<Invoice>(&snapshot).unwrap(), invoice);
    for action in ["CANCELLED", "MOVED_TO_BIN"] {
        let (n, before): (i64, String) = c
            .query_row(
                "SELECT count(*),before_json FROM audit_events WHERE entity_id=?1 AND action=?2",
                params![invoice.id, action],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .unwrap();
        assert_eq!(n, 1);
        assert_eq!(serde_json::from_str::<Invoice>(&before).unwrap(), invoice);
    }
    assert_eq!(
        db.bootstrap().unwrap().parties[0].outstanding_paise,
        "30000"
    );
    for (n, k) in ["SALES", "RECEIVABLES", "AGING", "STATEMENT"]
        .iter()
        .enumerate()
    {
        assert_eq!(
            db.financial_report(report(k, "2000-02-01")).unwrap(),
            before_reports[n]
        );
        let mut current = report(k, "9998-01-01");
        current.party_id = Some(input.party_id.clone());
        let current = db.financial_report(current).unwrap();
        assert!(!current.rows.iter().any(|r| r.id == invoice.id));
    }
    assert_eq!(count(&c, "invoice_edit_context"), 0);
    drop(db);
    let db = Backend::open(&path).unwrap();
    assert_eq!(db.move_invoice_to_bin(request).unwrap(), entry);
    assert_eq!(db.list_recycle_bin_entries(filter()).unwrap(), vec![entry]);
    input.idempotency_key = "next-sale".into();
    input.lines[0].rate_paise = "1".into();
    assert_ne!(
        db.create_invoice(input).unwrap().invoice_number,
        invoice.invoice_number
    );
    assert_eq!(db.health().unwrap().foreign_key_violations, 0);
}

#[test]
fn sales_retry_conflicts_direct_cancel_and_cross_type_keys_never_reclassify_history() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("sale-keys.sqlite3");
    let (db, mut input) = fixture(&path);
    let one = db.create_invoice(input.clone()).unwrap();
    let req = sale_move(&one, "sale-key");
    let entry = db.move_invoice_to_bin(req.clone()).unwrap();
    assert_eq!(db.move_invoice_to_bin(req.clone()).unwrap(), entry);
    for field in ["reason", "revision", "id"] {
        let mut changed = req.clone();
        match field {
            "reason" => changed.reason = "Different".into(),
            "revision" => changed.expected_revision = 2,
            _ => changed.invoice_id = "missing".into(),
        };
        assert!(db
            .move_invoice_to_bin(changed)
            .unwrap_err()
            .contains("different data"));
    }
    assert!(db
        .move_invoice_to_bin(sale_move(&one, "new-key"))
        .unwrap_err()
        .contains("Cancelled"));
    assert!(db
        .cancel_invoice(direct_cancel(&one, "sale-key"))
        .unwrap_err()
        .contains("different data"));
    input.idempotency_key = "second".into();
    let two = db.create_invoice(input.clone()).unwrap();
    let cancelled = db
        .cancel_invoice(direct_cancel(&two, "direct-key"))
        .unwrap();
    assert_eq!(
        db.cancel_invoice(direct_cancel(&two, "direct-key"))
            .unwrap(),
        cancelled
    );
    assert!(db
        .move_invoice_to_bin(sale_move(&two, "direct-key"))
        .unwrap_err()
        .contains("different data"));
    assert!(db
        .move_invoice_to_bin(sale_move(&two, "different-direct-key"))
        .is_err());
    input.idempotency_key = "third".into();
    let p = receipt(&db, &input, "independent");
    assert!(db
        .move_payment_to_bin(move_input(&p, "sale-key"))
        .unwrap_err()
        .contains("different data"));
    let payment_entry = db
        .move_payment_to_bin(move_input(&p, "payment-key"))
        .unwrap();
    input.idempotency_key = "fourth".into();
    let four = db.create_invoice(input).unwrap();
    assert!(db
        .move_invoice_to_bin(sale_move(&four, "payment-key"))
        .unwrap_err()
        .contains("different data"));
    let rows = db.list_recycle_bin_entries(filter()).unwrap();
    assert_eq!(rows.len(), 2);
    assert!(rows.contains(&entry));
    assert!(rows.contains(&payment_entry));
    assert_eq!(
        count(&Connection::open(&path).unwrap(), "recycle_bin_entries"),
        2
    );
    let c = Connection::open(&path).unwrap();
    c.execute_batch("PRAGMA ignore_check_constraints=ON; UPDATE businesses SET singleton=2; INSERT INTO businesses(id,singleton,name,created_at,updated_at) VALUES('foreign',1,'Synthetic alternate','2000-01-01','2000-01-01'); PRAGMA ignore_check_constraints=OFF;").unwrap();
    assert!(db.list_recycle_bin_entries(filter()).unwrap().is_empty());
    assert!(db
        .move_invoice_to_bin(req)
        .unwrap_err()
        .contains("current business"));
}

#[test]
fn sales_rejects_paid_initial_imported_stale_cancelled_unknown_and_foreign_business() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("sale-blocked.sqlite3");
    let (db, mut input) = fixture(&path);
    let p = receipt(&db, &input, "active-receipt");
    let invoice = db.get_invoice(&p.allocations[0].invoice_id).unwrap();
    let c = Connection::open(&path).unwrap();
    let payments = original_rows(&c, "payments");
    let allocations = original_rows(&c, "payment_allocations");
    assert!(db
        .move_invoice_to_bin(sale_move(&invoice, "paid-bin"))
        .unwrap_err()
        .contains("Paid invoices"));
    assert_eq!(original_rows(&c, "payments"), payments);
    assert_eq!(original_rows(&c, "payment_allocations"), allocations);
    input.idempotency_key = "initial".into();
    input.received_paise = "1".into();
    let initial = db.create_invoice(input.clone()).unwrap();
    assert!(db
        .move_invoice_to_bin(sale_move(&initial, "initial-bin"))
        .unwrap_err()
        .contains("Paid invoices"));
    input.received_paise = "0".into();
    input.idempotency_key = "unpaid".into();
    let unpaid = db.create_invoice(input).unwrap();
    let mut stale = sale_move(&unpaid, "stale");
    stale.expected_revision = 0;
    assert!(db
        .move_invoice_to_bin(stale)
        .unwrap_err()
        .contains("reload"));
    for reason in ["", "  ", "\0", &"x".repeat(1001)] {
        let mut r = sale_move(&unpaid, "invalid");
        r.reason = reason.into();
        assert!(db.move_invoice_to_bin(r).is_err());
    }
    for key in ["", " ", &"k".repeat(129)] {
        assert!(db.move_invoice_to_bin(sale_move(&unpaid, key)).is_err());
    }
    let mut unknown = sale_move(&unpaid, "unknown");
    unknown.invoice_id = "missing".into();
    assert!(db.move_invoice_to_bin(unknown).is_err());
    db.cancel_invoice(direct_cancel(&unpaid, "cancel")).unwrap();
    assert!(db
        .move_invoice_to_bin(sale_move(&unpaid, "cancelled"))
        .is_err());
    let business = db.bootstrap().unwrap().business.unwrap().id;
    c.execute("INSERT INTO import_batches(id,business_id,source_sha256,source_created_at,cutoff_date,synthetic_only,summary_json,created_at) VALUES('batch',?1,?2,'2000-01-01','2000-01-01',1,'{}','2000-01-01')",params![business,"a".repeat(64)]).unwrap();
    let mut imported = initial.clone();
    imported.imported = Some(ImportedInvoiceInfo {
        source_id: "source".into(),
        batch_id: "batch".into(),
        source_version: "1".into(),
        source_state: "active".into(),
        source_balance_paise: initial.balance_paise.clone(),
        source_paid_paise: initial.received_paise.clone(),
        tax_paise: "0".into(),
        settlement_discount_paise: "0".into(),
        payment_terms: "".into(),
        dispatch_status: "".into(),
        unresolved_item_lines: vec![],
    });
    let source = serde_json::to_string(&imported).unwrap();
    c.execute("INSERT INTO imported_invoice_snapshots(invoice_id,batch_id,source_collection,source_id,source_version,source_state,snapshot_json,snapshot_sha256) VALUES(?1,'batch','invoices','source','1','active',?2,?3)",params![initial.id,source,sqlite::checksum(source.as_bytes())]).unwrap();
    assert_eq!(db.get_invoice(&initial.id).unwrap(), imported);
    let provenance = original_rows(&c, "imported_invoice_snapshots");
    assert!(db
        .move_invoice_to_bin(sale_move(&initial, "imported"))
        .unwrap_err()
        .contains("Imported invoices"));
    assert_eq!(original_rows(&c, "imported_invoice_snapshots"), provenance);
    c.execute_batch("PRAGMA ignore_check_constraints=ON; UPDATE businesses SET singleton=2; INSERT INTO businesses(id,singleton,name,created_at,updated_at) VALUES('foreign',1,'Synthetic alternate','2000-01-01','2000-01-01'); PRAGMA ignore_check_constraints=OFF;").unwrap();
    assert!(db
        .move_invoice_to_bin(sale_move(&invoice, "foreign"))
        .unwrap_err()
        .contains("current business"));
    assert!(db.list_recycle_bin_entries(filter()).unwrap().is_empty());
    assert_eq!(count(&c, "recycle_bin_entries"), 0);
    assert!(serde_json::from_value::<MoveInvoiceToBinInput>(serde_json::json!({"invoiceId":"id","expectedRevision":1,"idempotencyKey":"key","reason":"reason","businessId":"client"})).is_err());
}

#[test]
fn sales_all_failure_stages_rollback_revisions_operations_state_audits_and_allow_retry() {
    for failure in [
        "CREATE TRIGGER synthetic_failure BEFORE UPDATE ON invoices BEGIN SELECT RAISE(ABORT,'synthetic header'); END;",
        "CREATE TRIGGER synthetic_failure BEFORE INSERT ON invoice_revisions WHEN NEW.action='CANCELLED' BEGIN SELECT RAISE(ABORT,'synthetic revision'); END;",
        "CREATE TRIGGER synthetic_failure BEFORE INSERT ON invoice_operations BEGIN SELECT RAISE(ABORT,'synthetic operation'); END;",
        "CREATE TRIGGER synthetic_failure BEFORE INSERT ON audit_events WHEN NEW.action='CANCELLED' BEGIN SELECT RAISE(ABORT,'synthetic cancellation audit'); END;",
        "CREATE TRIGGER synthetic_failure BEFORE INSERT ON recycle_bin_entries BEGIN SELECT RAISE(ABORT,'synthetic bin'); END;",
        "CREATE TRIGGER synthetic_failure BEFORE INSERT ON audit_events WHEN NEW.action='MOVED_TO_BIN' BEGIN SELECT RAISE(ABORT,'synthetic bin audit'); END;",
    ] {
        let dir=tempfile::tempdir().unwrap();let path=dir.path().join("sale-rollback.sqlite3");let (db,input)=fixture(&path);let invoice=db.create_invoice(input).unwrap();let c=Connection::open(&path).unwrap();
        let tables=["invoices","invoice_lines","invoice_revisions","invoice_operations","invoice_edit_context","audit_events","payments","payment_allocations","recycle_bin_entries"];
        let before:Vec<_>=tables.iter().map(|t|original_rows(&c,t)).collect();let boot=db.bootstrap().unwrap();
        c.execute_batch(failure).unwrap();assert!(db.move_invoice_to_bin(sale_move(&invoice,"retry")).unwrap_err().contains("synthetic"));
        for (n,t) in tables.iter().enumerate(){assert_eq!(original_rows(&c,t),before[n],"{t} after {failure}");}assert_eq!(db.bootstrap().unwrap(),boot);
        c.execute_batch("DROP TRIGGER synthetic_failure").unwrap();db.move_invoice_to_bin(sale_move(&invoice,"retry")).unwrap();assert_eq!(count(&c,"recycle_bin_entries"),1);
    }
}

#[test]
fn sales_after_reversed_independent_receipt_and_amendment_preserves_each_revision() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("sale-revisions.sqlite3");
    let (db, mut input) = fixture(&path);
    let p = receipt(&db, &input, "receipt");
    let invoice = db.get_invoice(&p.allocations[0].invoice_id).unwrap();
    db.reverse_payment(ReversePaymentInput {
        payment_id: p.id,
        idempotency_key: "reverse".into(),
        reason: "Synthetic".into(),
    })
    .unwrap();
    input.idempotency_key = "amend".into();
    input.lines[0].rate_paise = "20000".into();
    let amended = db
        .amend_invoice(AmendInvoiceInput {
            invoice_id: invoice.id.clone(),
            expected_revision: 1,
            input,
            reason: "Synthetic amendment".into(),
        })
        .unwrap();
    let before = db.invoice_history(&invoice.id).unwrap();
    assert!(db
        .move_invoice_to_bin(sale_move(&invoice, "stale-after-amend"))
        .unwrap_err()
        .contains("reload"));
    db.move_invoice_to_bin(sale_move(&amended, "bin")).unwrap();
    let history = db.invoice_history(&invoice.id).unwrap();
    assert_eq!(&history[..2], before);
    assert_eq!(history.len(), 3);
    assert_eq!(history[2].invoice.invoice_number, invoice.invoice_number);
    assert_eq!(db.list_recycle_bin_entries(filter()).unwrap().len(), 1);
}

#[test]
fn schema_ten_to_eleven_preserves_payment_bin_ledger_history_and_immutable_guards() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("genuine-ten.sqlite3");
    schema_two::fixture(&path);
    let mut c = Connection::open(&path).unwrap();
    c.execute_batch("PRAGMA foreign_keys=OFF").unwrap();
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
        (10, include_str!("../migrations/0010_recycle_bin.sql")),
    ] {
        tx.execute_batch(sql).unwrap();
        tx.execute(
            "INSERT INTO schema_migrations VALUES(?1,?2,'2026-11-05T00:00:00.000Z')",
            params![v, sqlite::checksum(sql.as_bytes())],
        )
        .unwrap();
    }
    tx.commit().unwrap();
    let (business, party, name): (String, String, String) = c
        .query_row("SELECT business_id,id,name FROM parties LIMIT 1", [], |r| {
            Ok((r.get(0)?, r.get(1)?, r.get(2)?))
        })
        .unwrap();
    let allocated_invoice: String = c
        .query_row(
            "SELECT id FROM invoices WHERE party_id=?1 AND status='ISSUED' LIMIT 1",
            [&party],
            |r| r.get(0),
        )
        .unwrap();
    let before = Payment {
        id: sqlite::id(),
        party_id: party,
        party_name: name,
        payment_date: "2000-01-05".into(),
        amount_paise: "7".into(),
        method: "Cash".into(),
        idempotency_key: "genuine-b1".into(),
        reference: "Synthetic B1".into(),
        notes: "".into(),
        status: "ACTIVE".into(),
        reversal_reason: None,
        reversed_at: None,
        created_at: "2000-01-05".into(),
        allocations: vec![PaymentAllocation {
            invoice_id: allocated_invoice.clone(),
            amount_paise: "7".into(),
        }],
        opening_allocations: vec![],
        source_mode: None,
        imported: false,
    };
    let snapshot = serde_json::to_string(&before).unwrap();
    let hash = "a".repeat(64);
    let at = "2026-11-04T18:30:00.000Z";
    let id = sqlite::id();
    c.execute("INSERT INTO payments(id,business_id,party_id,payment_date,amount_paise,method,idempotency_key,reference,created_at) VALUES(?1,?2,?3,?4,7,'Cash',?5,?6,?7)",params![before.id,business,before.party_id,before.payment_date,before.idempotency_key,before.reference,before.created_at]).unwrap();
    c.execute(
        "INSERT INTO payment_allocations VALUES(?1,?2,?3,7)",
        params![sqlite::id(), before.id, allocated_invoice],
    )
    .unwrap();
    c.execute("UPDATE payments SET status='REVERSED',reversal_reason='Synthetic B1',reversed_at=?1,reversal_key='genuine-b1-bin',reversal_hash=?2 WHERE id=?3",params![at,hash,before.id]).unwrap();
    c.execute("INSERT INTO recycle_bin_entries VALUES(?1,?2,'PAYMENT',?3,?4,'Synthetic B1','genuine-b1-bin',?5,?6,?7,?8,?9,?10,'Cash','7')",params![id,business,before.id,at,hash,snapshot,sqlite::checksum(snapshot.as_bytes()),before.payment_date,before.reference,before.party_name]).unwrap();
    sqlite::validate_database_version(&c, 10).unwrap();
    let tables = [
        "schema_migrations",
        "invoices",
        "invoice_lines",
        "invoice_revisions",
        "invoice_operations",
        "payments",
        "payment_allocations",
        "audit_events",
        "recycle_bin_entries",
    ];
    let records: Vec<_> = tables.iter().map(|t| original_rows(&c, t)).collect();
    let guards:Vec<(String,String)>=c.prepare("SELECT name,sql FROM sqlite_master WHERE type='trigger' AND name!='recycle_bin_payment_guard' ORDER BY name").unwrap().query_map([],|r|Ok((r.get(0)?,r.get(1)?))).unwrap().map(Result::unwrap).collect();
    drop(c);
    let db = Backend::open(&path).unwrap();
    assert_eq!(db.health().unwrap().schema_version, sqlite::SCHEMA_VERSION);
    let c = Connection::open(&path).unwrap();
    for (n, t) in tables.iter().enumerate() {
        let rows = original_rows(&c, t);
        if *t == "schema_migrations" {
            assert_eq!(&rows[..10], records[n]);
            assert_eq!(rows.len() as i64, sqlite::SCHEMA_VERSION);
        } else {
            assert_eq!(rows, records[n], "{t}");
        }
    }
    for (name, sql) in guards {
        assert_eq!(
            c.query_row("SELECT sql FROM sqlite_master WHERE name=?1", [name], |r| r
                .get::<_, String>(0))
                .unwrap(),
            sql
        );
    }
    let entries = db.list_recycle_bin_entries(filter()).unwrap();
    assert_eq!(entries.len(), 1);
    assert_eq!(entries[0].id, id);
    assert_eq!(entries[0].deleted_on, "2026-11-05");
    assert!(dir.path().join("verified-backups").exists());
    sqlite::validate_database_version(&c, sqlite::SCHEMA_VERSION).unwrap();
    for sql in [
        "UPDATE recycle_bin_entries SET reason='rewrite'",
        "DELETE FROM recycle_bin_entries",
    ] {
        assert!(c.execute(sql, []).is_err());
    }
    let (fresh, _) = fixture(&dir.path().join("fresh-eleven.sqlite3"));
    assert_eq!(
        fresh.health().unwrap().schema_version,
        sqlite::SCHEMA_VERSION
    );
    assert!(fresh.list_recycle_bin_entries(filter()).unwrap().is_empty());
}

// Construct genuine append-only Sales events at fixed synthetic times, using
// the normal cancellation and immutable revisions/operation guards.
fn clock_sale(db: &Backend, c: &Connection, input: &InvoiceInput, n: i64, at: &str) -> String {
    let mut input = input.clone();
    input.idempotency_key = format!("clock-sale-{n}");
    let before = db.create_invoice(input).unwrap();
    let request = sale_move(&before, &format!("clock-sale-bin-{n}"));
    let hash = sqlite::checksum(
        serde_json::to_string(&("MOVE_INVOICE_TO_BIN", &request))
            .unwrap()
            .as_bytes(),
    );
    let mut after = before.clone();
    after.status = "CANCELLED".into();
    after.revision += 1;
    c.execute(
        "INSERT INTO invoice_edit_context VALUES(?1,?2,'CANCELLED')",
        params![before.id, before.revision],
    )
    .unwrap();
    c.execute(
        "UPDATE invoices SET status='CANCELLED',revision=revision+1,updated_at=?1 WHERE id=?2",
        params![at, before.id],
    )
    .unwrap();
    c.execute(
        "DELETE FROM invoice_edit_context WHERE invoice_id=?1",
        [&before.id],
    )
    .unwrap();
    let snapshot = serde_json::to_string(&before).unwrap();
    let cancelled = serde_json::to_string(&after).unwrap();
    c.execute(
        "INSERT INTO invoice_revisions VALUES(?1,?2,'CANCELLED',?3,?4,?5)",
        params![before.id, after.revision, request.reason, cancelled, at],
    )
    .unwrap();
    c.execute(
        "INSERT INTO invoice_operations VALUES(?1,?2,?3,?4)",
        params![request.idempotency_key, hash, before.id, cancelled],
    )
    .unwrap();
    let id = format!("00000000-0000-4000-8000-{n:012}");
    c.execute("INSERT INTO recycle_bin_entries VALUES(?1,?2,'INVOICE',?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,NULL,?13)",params![id,before.business.id,before.id,at,request.reason,request.idempotency_key,hash,snapshot,sqlite::checksum(snapshot.as_bytes()),before.invoice_date,before.invoice_number,before.party_name,before.total_paise]).unwrap();
    id
}

#[test]
fn mixed_type_dates_unicode_global_filters_tied_pagination_and_restart() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("mixed.sqlite3");
    let (db, input) = fixture(&path);
    let c = Connection::open(&path).unwrap();
    let early = clock_sale(&db, &c, &input, 1, "2026-11-04T18:29:59.999Z");
    let late = clock_sale(&db, &c, &input, 3, "2026-11-04T18:30:00.000Z");
    let p = receipt(&db, &input, "mixed-receipt");
    let req = move_input(&p, "mixed-payment");
    let hash = sqlite::checksum(
        serde_json::to_string(&("MOVED_TO_BIN", &req))
            .unwrap()
            .as_bytes(),
    );
    let snapshot = serde_json::to_string(&p).unwrap();
    let mid = "00000000-0000-4000-8000-000000000002";
    c.execute("UPDATE payments SET status='REVERSED',reversal_reason=?1,reversed_at='2026-11-04T18:30:00.000Z',reversal_key=?2,reversal_hash=?3 WHERE id=?4",params![req.reason,req.idempotency_key,hash,p.id]).unwrap();
    let business = db.bootstrap().unwrap().business.unwrap().id;
    c.execute("INSERT INTO recycle_bin_entries VALUES(?1,?2,'PAYMENT',?3,'2026-11-04T18:30:00.000Z',?4,?5,?6,?7,?8,?9,?10,?11,?12,?13)",params![mid,business,p.id,req.reason,req.idempotency_key,hash,snapshot,sqlite::checksum(snapshot.as_bytes()),p.payment_date,p.reference,p.party_name,p.method,p.amount_paise]).unwrap();
    let audits = original_rows(&c, "audit_events");
    let rows = db.list_recycle_bin_entries(filter()).unwrap();
    assert_eq!(
        rows.iter().map(|r| r.id.as_str()).collect::<Vec<_>>(),
        vec![late.as_str(), mid, early.as_str()]
    );
    assert_eq!(
        rows.iter()
            .map(|r| r.deleted_on.as_str())
            .collect::<Vec<_>>(),
        vec!["2026-11-05", "2026-11-05", "2026-11-04"]
    );
    assert_eq!(rows[0].transaction_type, RecycleBinTransactionType::Sale);
    assert_eq!(
        rows[1].transaction_type,
        RecycleBinTransactionType::PaymentIn
    );
    for (offset, expected) in rows.iter().enumerate() {
        let mut f = filter();
        f.offset = offset as i64;
        f.limit = 1;
        assert_eq!(
            db.list_recycle_bin_entries(f).unwrap(),
            vec![expected.clone()]
        );
    }
    let mut f = filter();
    f.party_id = Some(input.party_id.clone());
    f.from_date = Some("2026-11-05".into());
    f.to_date = f.from_date.clone();
    f.limit = 1;
    f.offset = 1;
    assert_eq!(
        db.list_recycle_bin_entries(f).unwrap(),
        vec![rows[1].clone()]
    );
    let mut f = filter();
    f.party_id = Some("other".into());
    assert!(db.list_recycle_bin_entries(f).unwrap().is_empty());
    assert!(rows.iter().all(|r| r.party_name.contains("ग्राहक 商店")));
    assert_eq!(original_rows(&c, "audit_events"), audits);
    drop(db);
    let db = Backend::open(&path).unwrap();
    assert_eq!(db.list_recycle_bin_entries(filter()).unwrap(), rows);
}

#[test]
fn invoice_insert_guard_rejects_incoherent_source_and_list_rejects_snapshot_corruption() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("sale-guard.sqlite3");
    let (db, input) = fixture(&path);
    let invoice = db.create_invoice(input).unwrap();
    db.cancel_invoice(direct_cancel(&invoice, "direct"))
        .unwrap();
    let c = Connection::open(&path).unwrap();
    let original: String = c
        .query_row(
            "SELECT snapshot_json FROM invoice_revisions WHERE invoice_id=?1 AND revision=1",
            [&invoice.id],
            |r| r.get(0),
        )
        .unwrap();
    let (hash,at):(String,String)=c.query_row("SELECT op.request_hash,i.updated_at FROM invoice_operations op JOIN invoices i ON i.id=op.invoice_id WHERE i.id=?1",[&invoice.id],|r|Ok((r.get(0)?,r.get(1)?))).unwrap();
    let base = serde_json::json!({"id":sqlite::id(),"business":invoice.business.id,"entity":invoice.id,"at":at,"reason":"Synthetic Sale correction","key":"direct","hash":hash,"snapshot":original,"date":invoice.invoice_date,"reference":invoice.invoice_number,"party":invoice.party_name,"amount":invoice.total_paise});
    let insert = |v: &serde_json::Value| {
        c.execute("INSERT INTO recycle_bin_entries VALUES(?1,?2,'INVOICE',?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,NULL,?13)",params![v["id"].as_str(),v["business"].as_str(),v["entity"].as_str(),v["at"].as_str(),v["reason"].as_str(),v["key"].as_str(),v["hash"].as_str(),v["snapshot"].as_str(),sqlite::checksum(v["snapshot"].as_str().unwrap().as_bytes()),v["date"].as_str(),v["reference"].as_str(),v["party"].as_str(),v["amount"].as_str()])
    };
    for (field, value) in [
        ("business", "other"),
        ("entity", "missing"),
        ("at", "2000-01-01T00:00:00.000Z"),
        ("reason", "other"),
        ("key", "other"),
        ("hash", &"a".repeat(64)),
        ("snapshot", "{}"),
        ("date", "2000-01-03"),
        ("reference", "other"),
        ("party", "other"),
        ("amount", "1"),
    ] {
        let mut bad = base.clone();
        bad[field] = value.into();
        assert!(insert(&bad).is_err(), "{field}");
        assert_eq!(count(&c, "recycle_bin_entries"), 0);
    }
    assert!(
        db.list_recycle_bin_entries(filter()).unwrap().is_empty(),
        "Direct Cancel has no bin event"
    );
    // Valid synthetic event, followed by deliberately damaged stored bytes.
    insert(&base).unwrap();
    assert_eq!(db.list_recycle_bin_entries(filter()).unwrap().len(), 1);
    c.execute_batch("DROP TRIGGER recycle_bin_no_update; UPDATE recycle_bin_entries SET original_snapshot_hash=printf('%064d',0)").unwrap();
    assert!(db
        .list_recycle_bin_entries(filter())
        .unwrap_err()
        .contains("integrity"));
}

#[test]
fn sales_concurrent_duplicate_requests_commit_one_cancellation_and_intent() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("sale-race.sqlite3");
    let (db, input) = fixture(&path);
    let invoice = db.create_invoice(input).unwrap();
    let other = Backend::open(&path).unwrap();
    let request = sale_move(&invoice, "race");
    let req = request.clone();
    let b = Arc::new(Barrier::new(2));
    let a = b.clone();
    let first = std::thread::spawn(move || {
        a.wait();
        db.move_invoice_to_bin(req)
    });
    let second = std::thread::spawn(move || {
        b.wait();
        other.move_invoice_to_bin(request)
    });
    assert_eq!(
        first.join().unwrap().unwrap(),
        second.join().unwrap().unwrap()
    );
    let c = Connection::open(path).unwrap();
    assert_eq!(count(&c, "recycle_bin_entries"), 1);
    assert_eq!(count(&c, "invoice_revisions"), 2);
    assert_eq!(count(&c, "invoice_operations"), 1);
}

#[test]
fn specialized_read_filters_match_unicode_and_types_before_global_pagination_without_writes() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("read-filters.sqlite3");
    let (db, mut input) = fixture(&path);
    let p = receipt(&db, &input, "filter-receipt");
    let payment_entry = db
        .move_payment_to_bin(move_input(&p, "filter-move"))
        .unwrap();
    // Put the only Payment-In beyond a normal UI page of newer Sales.
    for n in 0..30 {
        input.idempotency_key = format!("read-sale-{n}");
        let sale = db.create_invoice(input.clone()).unwrap();
        db.move_invoice_to_bin(sale_move(&sale, &format!("read-bin-{n}")))
            .unwrap();
    }
    let c = Connection::open(&path).unwrap();
    let before = [
        "audit_events",
        "payments",
        "invoices",
        "recycle_bin_entries",
    ]
    .map(|table| original_rows(&c, table));
    let all = db.list_recycle_bin_entries(filter()).unwrap();
    assert_eq!(all.len(), 31);
    assert!(all.iter().position(|e| e.id == payment_entry.id).unwrap() >= 25);
    let mut f: RecycleBinFilter = filter().into();
    f.limit = 1;
    f.transaction_type = Some(RecycleBinTransactionType::PaymentIn);
    assert_eq!(
        db.list_recycle_bin_entries(f.clone()).unwrap(),
        vec![payment_entry.clone()]
    );
    f.search = Some("  rCpT-एक  ".into());
    f.party_id = Some(input.party_id.clone());
    f.from_date = Some(payment_entry.deleted_on.clone());
    f.to_date = f.from_date.clone();
    assert_eq!(
        db.list_recycle_bin_entries(f.clone()).unwrap(),
        vec![payment_entry]
    );
    f.offset = 1;
    assert!(db.list_recycle_bin_entries(f.clone()).unwrap().is_empty());
    f.offset = 0;
    f.transaction_type = Some(RecycleBinTransactionType::Sale);
    assert!(db.list_recycle_bin_entries(f.clone()).unwrap().is_empty());
    f.search = Some("ग्राहक 商店".into());
    let sales: Vec<_> = all
        .iter()
        .filter(|e| e.transaction_type == RecycleBinTransactionType::Sale)
        .cloned()
        .collect();
    f.limit = 7;
    f.offset = 7;
    assert_eq!(
        db.list_recycle_bin_entries(f.clone()).unwrap(),
        sales[7..14]
    );
    f.search = Some("%' OR 1=1 --".into());
    assert!(db.list_recycle_bin_entries(f.clone()).unwrap().is_empty());
    f.search = Some("a".repeat(1001));
    assert!(db
        .list_recycle_bin_entries(f)
        .unwrap_err()
        .contains("search"));
    assert_eq!(
        [
            "audit_events",
            "payments",
            "invoices",
            "recycle_bin_entries"
        ]
        .map(|table| original_rows(&c, table)),
        before
    );
}

#[test]
fn specialized_read_filter_wire_defaults_and_unicode_case_matching() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("read-unicode.sqlite3");
    let (db, mut input) = fixture(&path);
    let p = db
        .create_party(PartyInput {
            party_type: Default::default(),
            name: "Synthetic Café दुकान".into(),
            city: "".into(),
            address: "".into(),
            phone: "".into(),
            creation: None,
        })
        .unwrap();
    input.party_id = p.id;
    let invoice = db.create_invoice(input).unwrap();
    let entry = db
        .move_invoice_to_bin(sale_move(&invoice, "unicode-bin"))
        .unwrap();
    let mut f: RecycleBinFilter = serde_json::from_value(serde_json::json!({ "partyId":null, "fromDate":null, "toDate":null, "offset":0, "limit":25 })).unwrap();
    assert!(f.transaction_type.is_none());
    assert_eq!(
        db.list_recycle_bin_entries(f.clone()).unwrap(),
        vec![entry.clone()]
    );
    f = serde_json::from_value(serde_json::json!({ "partyId":null, "fromDate":null, "toDate":null, "offset":0, "limit":25, "transactionType":"Sale", "search":" CAFÉ " })).unwrap();
    assert_eq!(db.list_recycle_bin_entries(f).unwrap(), vec![entry]);
    assert!(serde_json::from_value::<RecycleBinFilter>(serde_json::json!({ "partyId":null, "fromDate":null, "toDate":null, "offset":0, "limit":25, "transactionType":"Unknown" })).is_err());
}
