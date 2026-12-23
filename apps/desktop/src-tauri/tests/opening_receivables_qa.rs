//! Independent opening-debt reconciliation. Every record lives in a disposable profile.
use chrono::{Days, FixedOffset, Utc};
use rusqlite::{params, Connection};
use std::path::Path;
use std::sync::{Arc, Barrier};
use xl_billing_core::*;

const OPENING: &str = "qa-opening";
const BATCH: &str = "qa-import-batch";
const DATABASE: &str = "xl-billing-test-profile.sqlite3";

fn day(days_ago: u64) -> String {
    Utc::now()
        .with_timezone(&FixedOffset::east_opt(19_800).unwrap())
        .date_naive()
        .checked_sub_days(Days::new(days_ago))
        .unwrap()
        .to_string()
}

fn fixture(path: &Path, amount: &str) -> (Backend, InvoiceInput) {
    let backend = Backend::open(path).unwrap();
    let business = backend
        .save_business(BusinessInput {
            name: "Independent Synthetic Opening QA".into(),
            address: "Fictional test address".into(),
            phone: "".into(),
        })
        .unwrap();
    let party = backend
        .create_party(PartyInput {
            party_type: Default::default(),
            creation: None,
            name: "Synthetic Opening Party".into(),
            city: "Synthetic City".into(),
            phone: "".into(),
            address: "".into(),
        })
        .unwrap();
    let item = backend
        .create_item(ItemInput {
            name: "Synthetic New Sale Item".into(),
            unit: "piece".into(),
            sale_rate_paise: "300000".into(),
            qty_precision: 0,
            brand: "".into(),
            packing: "".into(),
        })
        .unwrap();
    // This bypasses the importer intentionally: independent financial QA must
    // establish its own known principal instead of trusting parser arithmetic.
    let mut sql = Connection::open(path).unwrap();
    sql.execute_batch("PRAGMA foreign_keys=ON;").unwrap();
    let tx = sql.transaction().unwrap();
    tx.execute(
        "INSERT INTO import_batches(id,business_id,source_sha256,source_created_at,cutoff_date,synthetic_only,summary_json,created_at) VALUES(?1,?2,?3,?4,?5,1,'{}',?4)",
        params![BATCH, business.id, "a".repeat(64), format!("{}T00:00:00.000Z", day(5)), day(5)],
    ).unwrap();
    tx.execute(
        "INSERT INTO opening_receivables(id,business_id,party_id,batch_id,cutoff_date,source_references) VALUES(?1,?2,?3,?4,?5,?6)",
        params![OPENING, business.id, party.id, BATCH, day(5), "[\"synthetic-old-invoice\"]"],
    ).unwrap();
    tx.execute(
        "INSERT INTO opening_versions(opening_id,revision,amount_paise,effective_date,reason,created_at) VALUES(?1,1,?2,?3,'Verified synthetic source opening',?4)",
        params![OPENING, amount.parse::<i64>().unwrap(), day(5), format!("{}T00:00:00.000Z", day(5))],
    ).unwrap();
    for (id, status, total, paid) in [
        ("synthetic-old-invoice", "ISSUED", 2_500_000, 500_000),
        ("synthetic-cancelled-invoice", "CANCELLED", 900_000, 0),
    ] {
        tx.execute(
            "INSERT INTO legacy_archive(id,batch_id,collection,source_id,reference,business_date,party_name,status,total_paise,paid_paise,body_json) VALUES(?1,?2,'invoices',?1,'XL/2026-27/000001',?3,'Synthetic Opening Party',?4,?5,?6,'{}')",
            params![id, BATCH, day(6), status, total, paid],
        ).unwrap();
    }
    tx.commit().unwrap();
    (
        backend,
        InvoiceInput {
            idempotency_key: "qa-new-invoice".into(),
            party_id: party.id,
            invoice_date: day(3),
            due_date: None,
            notes: "Synthetic current sale".into(),
            lines: vec![LineInput {
                item_id: item.id,
                packs: "".into(),
                qty: "1".into(),
                rate_paise: "300000".into(),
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

fn payment(party_id: &str, key: &str, amount: &str) -> PaymentInput {
    PaymentInput {
        idempotency_key: key.into(),
        party_id: party_id.into(),
        payment_date: day(2),
        amount_paise: amount.into(),
        method: "Bank".into(),
        reference: "Synthetic receipt reference".into(),
        notes: "Independent opening QA".into(),
        allocations: vec![],
        opening_allocations: vec![OpeningAllocation {
            opening_receivable_id: OPENING.into(),
            amount_paise: amount.into(),
        }],
    }
}

fn correction(amount: &str, revision: i64, key: &str) -> OpeningCorrectionInput {
    OpeningCorrectionInput {
        id: OPENING.into(),
        expected_revision: revision,
        amount_paise: amount.into(),
        reason: "Owner verified synthetic correction".into(),
        idempotency_key: key.into(),
    }
}

fn report(kind: &str, party_id: &str, as_of: &str) -> ReportFilter {
    ReportFilter {
        kind: kind.into(),
        party_id: Some(party_id.into()),
        from_date: None,
        to_date: None,
        as_of_date: as_of.into(),
        offset: 0,
        limit: 200,
    }
}

fn outstanding(backend: &Backend, party_id: &str) -> String {
    backend
        .bootstrap()
        .unwrap()
        .parties
        .into_iter()
        .find(|party| party.id == party_id)
        .unwrap()
        .outstanding_paise
}

fn count(sql: &Connection, table: &str) -> i64 {
    // Table names are test-owned constants, never business input.
    sql.query_row(&format!("SELECT count(*) FROM {table}"), [], |row| {
        row.get(0)
    })
    .unwrap()
}

#[test]
fn opening_and_new_invoice_reconcile_mixed_receipt_replay_and_reversal() {
    let root = tempfile::tempdir().unwrap();
    let path = root.path().join(DATABASE);
    let (backend, input) = fixture(&path, "2000000");
    assert_eq!(outstanding(&backend, &input.party_id), "2000000");
    assert!(backend.bootstrap().unwrap().invoices.is_empty());
    backend
        .create_payment(payment(&input.party_id, "qa-opening-first", "500000"))
        .unwrap();
    assert_eq!(outstanding(&backend, &input.party_id), "1500000");
    let invoice = backend.create_invoice(input.clone()).unwrap();
    assert_eq!(outstanding(&backend, &input.party_id), "1800000");
    let mut mixed = payment(&input.party_id, "qa-mixed", "400000");
    mixed.opening_allocations[0].amount_paise = "250000".into();
    mixed.allocations.push(PaymentAllocation {
        invoice_id: invoice.id.clone(),
        amount_paise: "150000".into(),
    });
    let receipt = backend.create_payment(mixed.clone()).unwrap();
    assert_eq!(
        backend.create_payment(mixed.clone()).unwrap().id,
        receipt.id
    );
    assert_eq!(receipt.opening_allocations.len(), 1);
    assert_eq!(receipt.allocations.len(), 1);
    assert_eq!(outstanding(&backend, &input.party_id), "1400000");
    assert_eq!(
        backend.get_invoice(&invoice.id).unwrap().balance_paise,
        "150000"
    );
    mixed.reference = "Changed request must fail".into();
    assert!(backend.create_payment(mixed).is_err());
    let reverse = ReversePaymentInput {
        payment_id: receipt.id.clone(),
        reason: "Synthetic reversal of mixed receipt".into(),
        idempotency_key: "qa-mixed-reversal".into(),
    };
    assert_eq!(
        backend.reverse_payment(reverse.clone()).unwrap().status,
        "REVERSED"
    );
    assert_eq!(backend.reverse_payment(reverse).unwrap().id, receipt.id);
    assert_eq!(outstanding(&backend, &input.party_id), "1800000");
    assert_eq!(
        backend.get_invoice(&invoice.id).unwrap().balance_paise,
        "300000"
    );
    let opening = &backend
        .list_opening_receivables(Some(input.party_id.clone()))
        .unwrap()[0];
    assert_eq!(opening.paid_paise, "500000");
    assert_eq!(opening.balance_paise, "1500000");
    let sales = backend
        .financial_report(report("SALES", &input.party_id, &day(0)))
        .unwrap();
    assert_eq!(sales.debit_paise, "300000");
    assert_eq!(
        sales.total_rows, 1,
        "Archive and opening must never become new Sales"
    );
    let sql = Connection::open(&path).unwrap();
    assert_eq!(count(&sql, "payments"), 2);
    assert_eq!(count(&sql, "legacy_archive"), 2);
    let next_sequence: i64 = sql
        .query_row("SELECT next_sequence FROM invoice_series", [], |row| {
            row.get(0)
        })
        .unwrap();
    assert_eq!(
        next_sequence, 2,
        "Historical numbers must not reserve current sequences"
    );
}

#[test]
fn correction_is_audited_idempotent_and_keeps_paid_principal_and_history_consistent() {
    let root = tempfile::tempdir().unwrap();
    let path = root.path().join(DATABASE);
    let (backend, input) = fixture(&path, "2000000");
    backend
        .create_payment(payment(&input.party_id, "qa-before-correction", "500000"))
        .unwrap();
    let intent = correction("1800000", 1, "qa-correction");
    let changed = backend.correct_opening_receivable(intent.clone()).unwrap();
    assert_eq!(changed.revision, 2);
    assert_eq!(changed.amount_paise, "1800000");
    assert_eq!(changed.paid_paise, "500000");
    assert_eq!(changed.balance_paise, "1300000");
    assert_eq!(
        backend
            .correct_opening_receivable(intent.clone())
            .unwrap()
            .revision,
        2
    );
    let mut altered = intent;
    altered.amount_paise = "1700000".into();
    assert!(backend.correct_opening_receivable(altered).is_err());
    assert!(backend
        .correct_opening_receivable(correction("1700000", 1, "qa-stale"))
        .is_err());
    assert!(backend
        .correct_opening_receivable(correction("499999", 2, "qa-below-paid"))
        .is_err());
    let before = backend
        .financial_report(report("RECEIVABLES", &input.party_id, &day(1)))
        .unwrap();
    assert_eq!(
        before.balance_paise, "1500000",
        "Correction must not rewrite earlier as-of debt"
    );
    let today = backend
        .financial_report(report("RECEIVABLES", &input.party_id, &day(0)))
        .unwrap();
    assert_eq!(today.balance_paise, "1300000");
    assert_ne!(before.dataset_token, today.dataset_token);
    let statement = backend
        .financial_report(report("STATEMENT", &input.party_id, &day(0)))
        .unwrap();
    assert_eq!(statement.closing_balance_paise, "1300000");
    let sql = Connection::open(&path).unwrap();
    assert_eq!(count(&sql, "opening_versions"), 2);
    assert_eq!(count(&sql, "opening_operations"), 1);
    assert!(count(&sql, "audit_events") >= 3);
    let mut backdated = payment(&input.party_id, "qa-backdate-after-correction", "1");
    backdated.payment_date = day(1);
    assert!(backend.create_payment(backdated).is_err());
}

#[test]
fn mixed_receipt_reversal_and_correction_roll_back_if_audit_fails_then_retry() {
    let root = tempfile::tempdir().unwrap();
    let path = root.path().join(DATABASE);
    let (backend, input) = fixture(&path, "2000000");
    let invoice = backend.create_invoice(input.clone()).unwrap();
    let mut intent = payment(&input.party_id, "qa-audit-mixed", "600000");
    intent.opening_allocations[0].amount_paise = "500000".into();
    intent.allocations.push(PaymentAllocation {
        invoice_id: invoice.id,
        amount_paise: "100000".into(),
    });
    let sql = Connection::open(&path).unwrap();
    let baseline_audits = count(&sql, "audit_events");
    let fail_audit = "CREATE TRIGGER qa_opening_audit_failure BEFORE INSERT ON audit_events BEGIN SELECT RAISE(ABORT,'Synthetic audit failure'); END;";
    sql.execute_batch(fail_audit).unwrap();
    assert!(backend.create_payment(intent.clone()).is_err());
    assert_eq!(count(&sql, "payments"), 0);
    assert_eq!(count(&sql, "payment_allocations"), 0);
    assert_eq!(count(&sql, "opening_allocations"), 0);
    assert_eq!(outstanding(&backend, &input.party_id), "2300000");
    sql.execute_batch("DROP TRIGGER qa_opening_audit_failure")
        .unwrap();
    let saved = backend.create_payment(intent).unwrap();
    let reverse = ReversePaymentInput {
        payment_id: saved.id,
        reason: "Synthetic audit reversal".into(),
        idempotency_key: "qa-audit-reverse".into(),
    };
    sql.execute_batch(fail_audit).unwrap();
    assert!(backend.reverse_payment(reverse.clone()).is_err());
    assert_eq!(outstanding(&backend, &input.party_id), "1700000");
    sql.execute_batch("DROP TRIGGER qa_opening_audit_failure")
        .unwrap();
    backend.reverse_payment(reverse).unwrap();
    let correct = correction("1900000", 1, "qa-audit-correct");
    sql.execute_batch(fail_audit).unwrap();
    assert!(backend.correct_opening_receivable(correct.clone()).is_err());
    assert_eq!(count(&sql, "opening_versions"), 1);
    assert_eq!(count(&sql, "opening_operations"), 0);
    assert_eq!(outstanding(&backend, &input.party_id), "2300000");
    sql.execute_batch("DROP TRIGGER qa_opening_audit_failure")
        .unwrap();
    backend.correct_opening_receivable(correct).unwrap();
    assert_eq!(outstanding(&backend, &input.party_id), "2200000");
    assert_eq!(count(&sql, "audit_events") - baseline_audits, 3);
}

#[test]
fn invalid_opening_allocations_leave_no_partial_receipt_or_audit() {
    let root = tempfile::tempdir().unwrap();
    let path = root.path().join(DATABASE);
    let (backend, input) = fixture(&path, "2000000");
    let other = backend
        .create_party(PartyInput {
            party_type: Default::default(),
            creation: None,
            name: "Other Synthetic Party".into(),
            city: "".into(),
            phone: "".into(),
            address: "".into(),
        })
        .unwrap();
    let sql = Connection::open(&path).unwrap();
    let baseline = count(&sql, "audit_events");
    let mut cases = vec![
        payment(&other.id, "qa-wrong-party", "1"),
        payment(&input.party_id, "qa-overpay", "2000001"),
    ];
    let mut missing = payment(&input.party_id, "qa-missing-opening", "1");
    missing.opening_allocations[0].opening_receivable_id = "missing-source-reference".into();
    cases.push(missing);
    let mut early = payment(&input.party_id, "qa-before-cutoff", "1");
    early.payment_date = day(6);
    cases.push(early);
    let mut mismatch = payment(&input.party_id, "qa-mismatched-sum", "2");
    mismatch.opening_allocations[0].amount_paise = "1".into();
    cases.push(mismatch);
    let mut duplicate = payment(&input.party_id, "qa-duplicate-opening", "2");
    duplicate.opening_allocations[0].amount_paise = "1".into();
    duplicate
        .opening_allocations
        .push(duplicate.opening_allocations[0].clone());
    cases.push(duplicate);
    for intent in cases {
        assert!(backend.create_payment(intent).is_err());
    }
    assert_eq!(count(&sql, "payments"), 0);
    assert_eq!(count(&sql, "opening_allocations"), 0);
    assert_eq!(count(&sql, "audit_events"), baseline);
    assert_eq!(outstanding(&backend, &input.party_id), "2000000");
}

#[test]
fn reports_preserve_cutoff_unknown_aging_and_receipt_reversal_business_dates() {
    let root = tempfile::tempdir().unwrap();
    let path = root.path().join(DATABASE);
    let (backend, input) = fixture(&path, "2000000");
    let before = backend
        .financial_report(report("RECEIVABLES", &input.party_id, &day(6)))
        .unwrap();
    assert_eq!(before.balance_paise, "0");
    let receipt = backend
        .create_payment(payment(&input.party_id, "qa-asof-receipt", "500000"))
        .unwrap();
    backend
        .reverse_payment(ReversePaymentInput {
            payment_id: receipt.id,
            reason: "Synthetic as-of reversal".into(),
            idempotency_key: "qa-asof-reverse".into(),
        })
        .unwrap();
    let earlier = backend
        .financial_report(report("RECEIVABLES", &input.party_id, &day(1)))
        .unwrap();
    assert_eq!(earlier.balance_paise, "1500000");
    let current = backend
        .financial_report(report("AGING", &input.party_id, &day(0)))
        .unwrap();
    assert_eq!(current.balance_paise, "2000000");
    assert_eq!(current.rows.len(), 1);
    assert_eq!(current.rows[0].kind, "OPENING");
    assert_eq!(current.rows[0].aging_bucket, "UNKNOWN");
    assert_eq!(current.rows[0].due_date, None);
    let mut filter = report("STATEMENT", &input.party_id, &day(0));
    filter.from_date = Some(day(1));
    let statement = backend.financial_report(filter).unwrap();
    assert_eq!(statement.opening_balance_paise, "1500000");
    assert_eq!(statement.debit_paise, "500000");
    assert_eq!(statement.credit_paise, "0");
    assert_eq!(statement.closing_balance_paise, "2000000");
}

#[test]
fn schema_four_restart_and_verified_isolated_restore_keep_opening_history_and_archive() {
    let root = tempfile::tempdir().unwrap();
    let path = root.path().join(DATABASE);
    let (backend, input) = fixture(&path, "2000000");
    backend
        .create_payment(payment(&input.party_id, "qa-recovery-receipt", "500000"))
        .unwrap();
    backend
        .correct_opening_receivable(correction("1800000", 1, "qa-recovery-correction"))
        .unwrap();
    let expected = backend.list_opening_receivables(None).unwrap();
    let before = backend
        .financial_report(report("STATEMENT", &input.party_id, &day(0)))
        .unwrap();
    drop(backend);
    let reopened = Backend::open(&path).unwrap();
    assert_eq!(
        reopened.health().unwrap().schema_version,
        xl_billing_core::infrastructure::sqlite::SCHEMA_VERSION
    );
    assert_eq!(outstanding(&reopened, &input.party_id), "1300000");
    assert_eq!(
        reopened.list_opening_receivables(None).unwrap()[0].revision,
        expected[0].revision
    );
    let backup_path = root.path().join("verified-backup");
    let backup = reopened
        .create_backup(backup_path.to_str().unwrap().into())
        .unwrap();
    assert_eq!(
        backup.manifest.schema_version,
        xl_billing_core::infrastructure::sqlite::SCHEMA_VERSION
    );
    let source_bytes = std::fs::read(backup_path.join(DATABASE)).unwrap();
    let restore_path = root.path().join("isolated-recovery");
    reopened
        .restore_backup(
            backup_path.to_str().unwrap().into(),
            restore_path.to_str().unwrap().into(),
            "RESTORE TO NEW TEST PROFILE".into(),
        )
        .unwrap();
    assert_eq!(
        std::fs::read(backup_path.join(DATABASE)).unwrap(),
        source_bytes
    );
    let recovered = Backend::open(restore_path.join(DATABASE)).unwrap();
    let restored = recovered.list_opening_receivables(None).unwrap();
    assert_eq!(restored[0].id, expected[0].id);
    assert_eq!(restored[0].batch_id, expected[0].batch_id);
    assert_eq!(restored[0].source_references, expected[0].source_references);
    assert_eq!(restored[0].amount_paise, expected[0].amount_paise);
    assert_eq!(restored[0].paid_paise, expected[0].paid_paise);
    assert_eq!(restored[0].balance_paise, expected[0].balance_paise);
    assert_eq!(restored[0].revision, expected[0].revision);
    let after = recovered
        .financial_report(report("STATEMENT", &input.party_id, &day(0)))
        .unwrap();
    assert_eq!(after.dataset_token, before.dataset_token);
    assert_eq!(after.closing_balance_paise, "1300000");
    let sql = Connection::open(restore_path.join(DATABASE)).unwrap();
    for (table, expected_count) in [
        ("import_batches", 1),
        ("legacy_archive", 2),
        ("opening_versions", 2),
        ("opening_operations", 1),
        ("opening_allocations", 1),
    ] {
        assert_eq!(
            count(&sql, table),
            expected_count,
            "Recovery must preserve {table}"
        );
    }
}

#[test]
fn opening_principal_participates_in_new_invoice_and_reversal_overflow_guards() {
    let root = tempfile::tempdir().unwrap();
    let path = root.path().join(DATABASE);
    let (backend, mut input) = fixture(&path, &i64::MAX.to_string());
    assert_eq!(outstanding(&backend, &input.party_id), i64::MAX.to_string());
    assert!(backend.create_invoice(input.clone()).is_err());
    let receipt = backend
        .create_payment(payment(&input.party_id, "qa-overflow-release", "1"))
        .unwrap();
    input.lines[0].rate_paise = "1".into();
    backend.create_invoice(input.clone()).unwrap();
    assert_eq!(outstanding(&backend, &input.party_id), i64::MAX.to_string());
    assert!(backend
        .reverse_payment(ReversePaymentInput {
            payment_id: receipt.id,
            reason: "Synthetic overflow guard".into(),
            idempotency_key: "qa-overflow-reverse".into()
        })
        .is_err());
    let sql = Connection::open(&path).unwrap();
    let status: String = sql
        .query_row(
            "SELECT status FROM payments WHERE idempotency_key='qa-overflow-release'",
            [],
            |row| row.get(0),
        )
        .unwrap();
    assert_eq!(status, "ACTIVE");
    assert_eq!(count(&sql, "invoices"), 1);
}

#[test]
fn independent_connections_cannot_double_allocate_the_same_opening_balance() {
    let root = tempfile::tempdir().unwrap();
    let path = root.path().join(DATABASE);
    let (backend, input) = fixture(&path, "2000000");
    let gate = Arc::new(Barrier::new(3));
    let mut workers = Vec::new();
    for index in 0..2 {
        let independent = Backend::open(&path).unwrap();
        let gate = gate.clone();
        let intent = payment(
            &input.party_id,
            &format!("qa-opening-race-{index}"),
            "1500000",
        );
        workers.push(std::thread::spawn(move || {
            gate.wait();
            independent.create_payment(intent)
        }));
    }
    gate.wait();
    let outcomes: Vec<_> = workers
        .into_iter()
        .map(|worker| worker.join().unwrap())
        .collect();
    assert_eq!(outcomes.iter().filter(|outcome| outcome.is_ok()).count(), 1);
    assert_eq!(outstanding(&backend, &input.party_id), "500000");
    let sql = Connection::open(&path).unwrap();
    assert_eq!(count(&sql, "payments"), 1);
    assert_eq!(count(&sql, "opening_allocations"), 1);
}

#[test]
fn sqlite_guards_share_receipt_capacity_across_both_allocation_tables() {
    let root = tempfile::tempdir().unwrap();
    let path = root.path().join(DATABASE);
    let (backend, input) = fixture(&path, "2000000");
    let invoice = backend.create_invoice(input.clone()).unwrap();
    let sql = Connection::open(&path).unwrap();
    sql.execute_batch("PRAGMA foreign_keys=ON;").unwrap();
    let business = backend.bootstrap().unwrap().business.unwrap();
    for id in ["qa-guard-opening-first", "qa-guard-invoice-first"] {
        sql.execute(
            "INSERT INTO payments(id,business_id,party_id,payment_date,amount_paise,method,idempotency_key,created_at) VALUES(?1,?2,?3,?4,100,'Cash',?1,?5)",
            params![id, business.id, input.party_id, day(2), format!("{}T00:00:00Z", day(2))],
        ).unwrap();
    }
    sql.execute(
        "INSERT INTO opening_allocations(id,payment_id,opening_id,amount_paise) VALUES('qa-first-opening','qa-guard-opening-first',?1,60)",
        [OPENING],
    ).unwrap();
    assert!(sql.execute(
        "INSERT INTO payment_allocations(id,payment_id,invoice_id,amount_paise) VALUES('qa-over-invoice','qa-guard-opening-first',?1,41)",
        [&invoice.id],
    ).is_err(), "Invoice allocation must subtract existing opening allocation");
    sql.execute(
        "INSERT INTO payment_allocations(id,payment_id,invoice_id,amount_paise) VALUES('qa-valid-invoice','qa-guard-opening-first',?1,40)",
        [&invoice.id],
    ).unwrap();
    sql.execute(
        "INSERT INTO payment_allocations(id,payment_id,invoice_id,amount_paise) VALUES('qa-first-invoice','qa-guard-invoice-first',?1,60)",
        [&invoice.id],
    ).unwrap();
    assert!(sql.execute(
        "INSERT INTO opening_allocations(id,payment_id,opening_id,amount_paise) VALUES('qa-over-opening','qa-guard-invoice-first',?1,41)",
        [OPENING],
    ).is_err(), "Opening allocation must subtract existing invoice allocation");
    sql.execute(
        "INSERT INTO opening_allocations(id,payment_id,opening_id,amount_paise) VALUES('qa-valid-opening','qa-guard-invoice-first',?1,40)",
        [OPENING],
    ).unwrap();
    assert_eq!(count(&sql, "opening_allocations"), 2);
    assert_eq!(count(&sql, "payment_allocations"), 2);
    assert_eq!(outstanding(&backend, &input.party_id), "2299800");
}

#[test]
fn correction_cannot_take_effect_before_an_existing_future_dated_receipt() {
    let root = tempfile::tempdir().unwrap();
    let path = root.path().join(DATABASE);
    let (backend, input) = fixture(&path, "2000000");
    let mut future = payment(&input.party_id, "qa-future-opening-receipt", "500000");
    future.payment_date = Utc::now()
        .with_timezone(&FixedOffset::east_opt(19_800).unwrap())
        .date_naive()
        .checked_add_days(Days::new(1))
        .unwrap()
        .to_string();
    backend.create_payment(future).unwrap();
    assert!(backend
        .correct_opening_receivable(correction("1800000", 1, "qa-before-future-receipt"))
        .is_err());
    let opening = backend.list_opening_receivables(None).unwrap();
    assert_eq!(opening[0].revision, 1);
    assert_eq!(opening[0].amount_paise, "2000000");
    let as_of_today = backend
        .financial_report(report("RECEIVABLES", &input.party_id, &day(0)))
        .unwrap();
    assert_eq!(as_of_today.balance_paise, "2000000");
    let sql = Connection::open(&path).unwrap();
    assert_eq!(count(&sql, "opening_operations"), 0);
    assert_eq!(count(&sql, "opening_versions"), 1);
}

#[test]
fn reversed_future_receipt_blocks_neither_a_receipt_nor_a_correction_of_the_old_balance() {
    let root = tempfile::tempdir().unwrap();
    let path = root.path().join(DATABASE);
    let (backend, input) = fixture(&path, "2000000");
    let mut wrong_year = payment(&input.party_id, "qa-wrong-year", "500000");
    wrong_year.payment_date = "2099-01-05".into();
    let wrong = backend.create_payment(wrong_year).unwrap();
    backend
        .reverse_payment(ReversePaymentInput {
            payment_id: wrong.id,
            idempotency_key: "qa-wrong-year-reverse".into(),
            reason: "Synthetic wrong year".into(),
        })
        .unwrap();
    backend
        .correct_opening_receivable(correction("1800000", 1, "qa-after-wrong-year"))
        .unwrap();
    let mut right = payment(&input.party_id, "qa-right-date", "500000");
    right.payment_date = Utc::now()
        .with_timezone(&FixedOffset::east_opt(19_800).unwrap())
        .date_naive()
        .to_string();
    backend.create_payment(right).unwrap();
    for as_of in [day(0), "2099-01-05".into(), "9998-12-31".into()] {
        assert_eq!(
            backend
                .financial_report(report("RECEIVABLES", &input.party_id, &as_of))
                .unwrap()
                .balance_paise,
            "1300000",
            "{as_of}"
        );
    }
}
