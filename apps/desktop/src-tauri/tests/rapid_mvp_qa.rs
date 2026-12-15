//! Independent numerical, transaction and recovery regressions. Synthetic profiles only.
use rusqlite::{params, Connection};
use std::sync::{Arc, Barrier};
use xl_billing_core::*;

fn fixture(path: &std::path::Path) -> (Backend, InvoiceInput) {
    let backend = Backend::open(path).unwrap();
    backend
        .save_business(BusinessInput {
            name: "QA Rapid Synthetic".into(),
            address: "Fictional address".into(),
            phone: "".into(),
        })
        .unwrap();
    let party = backend
        .create_party(PartyInput {
            party_type: Default::default(),
            creation: None,
            city: "".into(),
            name: "QA Synthetic Party".into(),
            address: "".into(),
            phone: "".into(),
        })
        .unwrap();
    let item = backend
        .create_item(ItemInput {
            name: "QA Synthetic Item".into(),
            unit: "kg".into(),
            sale_rate_paise: "420".into(),
            qty_precision: 3,
            brand: "".into(),
            packing: "".into(),
        })
        .unwrap();
    (
        backend,
        InvoiceInput {
            idempotency_key: "qa-issue-1".into(),
            party_id: party.id,
            invoice_date: "2026-10-15".into(),
            due_date: Some("2026-10-16".into()),
            notes: "Synthetic QA only".into(),
            lines: vec![LineInput {
                item_id: item.id,
                packs: "".into(),
                qty: "25".into(),
                rate_paise: "420".into(),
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

fn payment(input: &InvoiceInput, invoice: &Invoice, key: &str, amount: &str) -> PaymentInput {
    PaymentInput {
        opening_allocations: vec![],
        idempotency_key: key.into(),
        party_id: input.party_id.clone(),
        payment_date: "2026-10-16".into(),
        amount_paise: amount.into(),
        method: "UPI".into(),
        reference: "Synthetic ref".into(),
        notes: "Synthetic receipt".into(),
        allocations: vec![PaymentAllocation {
            invoice_id: invoice.id.clone(),
            amount_paise: amount.into(),
        }],
    }
}

fn filter() -> ListFilter {
    ListFilter {
        party_id: None,
        from_date: None,
        to_date: None,
        offset: 0,
        limit: 100,
    }
}

fn report(kind: &str, party_id: Option<String>) -> ReportFilter {
    ReportFilter {
        kind: kind.into(),
        party_id,
        from_date: None,
        to_date: None,
        as_of_date: "2026-10-20".into(),
        offset: 0,
        limit: 100,
    }
}

// These assertions describe the state after mutations recorded on the current
// India-local day. Keep the fixed historical report helper for cutoff tests.
fn current_report(kind: &str, party_id: Option<String>) -> ReportFilter {
    let mut filter = report(kind, party_id);
    let today = chrono::Utc::now()
        .with_timezone(&chrono::FixedOffset::east_opt(19_800).unwrap())
        .date_naive()
        .to_string();
    filter.as_of_date = today.max(filter.as_of_date);
    filter
}

#[test]
fn multi_invoice_receipt_reconciles_restart_replay_reversal_and_reports() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("qa-reconciliation.sqlite3");
    let (backend, mut input) = fixture(&path);
    input.received_paise = "2500".into();
    let first = backend.create_invoice(input.clone()).unwrap();
    input.idempotency_key = "qa-issue-2".into();
    input.lines[0].qty = "50".into();
    input.received_paise = "0".into();
    let second = backend.create_invoice(input.clone()).unwrap();
    let mut receipt = payment(&input, &first, "qa-multi", "11000");
    receipt.allocations = vec![
        PaymentAllocation {
            invoice_id: first.id.clone(),
            amount_paise: "8000".into(),
        },
        PaymentAllocation {
            invoice_id: second.id.clone(),
            amount_paise: "3000".into(),
        },
    ];
    let saved = backend.create_payment(receipt.clone()).unwrap();
    assert_eq!(backend.create_payment(receipt.clone()).unwrap(), saved);
    let mut changed = receipt.clone();
    changed.notes = "Changed request under same key".into();
    assert!(backend.create_payment(changed).is_err());
    assert_eq!(backend.get_invoice(&first.id).unwrap().balance_paise, "0");
    assert_eq!(
        backend.get_invoice(&second.id).unwrap().balance_paise,
        "18000"
    );
    let statement = backend
        .financial_report(report("STATEMENT", Some(input.party_id.clone())))
        .unwrap();
    assert_eq!(statement.debit_paise, "31500");
    assert_eq!(statement.credit_paise, "13500");
    assert_eq!(statement.closing_balance_paise, "18000");
    drop(backend);
    let backend = Backend::open(&path).unwrap();
    assert_eq!(backend.create_payment(receipt).unwrap(), saved);
    assert_eq!(
        backend.list_payments(filter()).unwrap().active_total_paise,
        "13500"
    );
    let reverse = ReversePaymentInput {
        payment_id: saved.id.clone(),
        idempotency_key: "qa-reverse".into(),
        reason: "Synthetic duplicate receipt".into(),
    };
    let reversed = backend.reverse_payment(reverse.clone()).unwrap();
    assert_eq!(reversed.status, "REVERSED");
    assert_eq!(backend.reverse_payment(reverse.clone()).unwrap(), reversed);
    let mut changed = reverse;
    changed.reason = "Changed reversal reason".into();
    assert!(backend.reverse_payment(changed).is_err());
    assert_eq!(
        backend.get_invoice(&first.id).unwrap().balance_paise,
        "8000"
    );
    assert_eq!(
        backend.get_invoice(&second.id).unwrap().balance_paise,
        "21000"
    );
    let statement = backend
        .financial_report(current_report("STATEMENT", Some(input.party_id.clone())))
        .unwrap();
    assert_eq!(statement.debit_paise, "42500");
    assert_eq!(statement.credit_paise, "13500");
    assert!(statement
        .rows
        .iter()
        .any(|row| row.kind == "REVERSAL" && row.debit_paise == "11000"));
    assert_eq!(statement.closing_balance_paise, "29000");
    let receivables = backend
        .financial_report(current_report("RECEIVABLES", None))
        .unwrap();
    assert_eq!(receivables.balance_paise, "29000");
    assert_eq!(backend.health().unwrap().foreign_key_violations, 0);
}

#[test]
fn independent_connections_cannot_double_allocate_the_same_invoice_balance() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("qa-allocation-race.sqlite3");
    let (backend, input) = fixture(&path);
    let invoice = backend.create_invoice(input.clone()).unwrap();
    let gate = Arc::new(Barrier::new(3));
    let mut workers = Vec::new();
    for index in 0..2 {
        let connection = Backend::open(&path).unwrap();
        let gate = gate.clone();
        let receipt = payment(&input, &invoice, &format!("qa-race-{index}"), "7000");
        workers.push(std::thread::spawn(move || {
            gate.wait();
            connection.create_payment(receipt)
        }));
    }
    gate.wait();
    let outcomes: Vec<_> = workers
        .into_iter()
        .map(|worker| worker.join().unwrap())
        .collect();
    assert_eq!(outcomes.iter().filter(|result| result.is_ok()).count(), 1);
    assert_eq!(
        backend.get_invoice(&invoice.id).unwrap().balance_paise,
        "3500"
    );
    assert_eq!(backend.list_payments(filter()).unwrap().total_rows, 1);
}

#[test]
fn audit_failure_rolls_back_receipt_and_reversal_then_allows_same_key_retry() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("qa-audit-failure.sqlite3");
    let (backend, input) = fixture(&path);
    let invoice = backend.create_invoice(input.clone()).unwrap();
    let sql = Connection::open(&path).unwrap();
    let before: i64 = sql
        .query_row("SELECT count(*) FROM audit_events", [], |r| r.get(0))
        .unwrap();
    sql.execute_batch("CREATE TRIGGER qa_fail_audit BEFORE INSERT ON audit_events BEGIN SELECT RAISE(ABORT, 'Synthetic audit fault'); END;").unwrap();
    let receipt = payment(&input, &invoice, "qa-audit-receipt", "4000");
    assert!(backend.create_payment(receipt.clone()).is_err());
    assert_eq!(backend.list_payments(filter()).unwrap().total_rows, 0);
    assert_eq!(
        backend.get_invoice(&invoice.id).unwrap().balance_paise,
        "10500"
    );
    sql.execute_batch("DROP TRIGGER qa_fail_audit").unwrap();
    let saved = backend.create_payment(receipt).unwrap();
    sql.execute_batch("CREATE TRIGGER qa_fail_audit BEFORE INSERT ON audit_events BEGIN SELECT RAISE(ABORT, 'Synthetic reversal audit fault'); END;").unwrap();
    let reverse = ReversePaymentInput {
        payment_id: saved.id,
        idempotency_key: "qa-audit-reverse".into(),
        reason: "Synthetic reversal".into(),
    };
    assert!(backend.reverse_payment(reverse.clone()).is_err());
    assert_eq!(
        backend.list_payments(filter()).unwrap().rows[0].status,
        "ACTIVE"
    );
    assert_eq!(
        backend.get_invoice(&invoice.id).unwrap().balance_paise,
        "6500"
    );
    sql.execute_batch("DROP TRIGGER qa_fail_audit").unwrap();
    backend.reverse_payment(reverse).unwrap();
    assert_eq!(
        backend.get_invoice(&invoice.id).unwrap().balance_paise,
        "10500"
    );
    let after: i64 = sql
        .query_row("SELECT count(*) FROM audit_events", [], |r| r.get(0))
        .unwrap();
    assert_eq!(
        after - before,
        2,
        "Only the successful receipt and reversal create audit events"
    );
}

#[test]
fn paid_amend_and_cancel_guards_revision_history_and_number_preservation() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("qa-revisions.sqlite3");
    let (backend, mut input) = fixture(&path);
    let issued = backend.create_invoice(input.clone()).unwrap();
    let receipt = backend
        .create_payment(payment(&input, &issued, "qa-paid", "1"))
        .unwrap();
    input.idempotency_key = "qa-amend".into();
    input.lines[0].qty = "30".into();
    let amend = AmendInvoiceInput {
        invoice_id: issued.id.clone(),
        expected_revision: 1,
        input: input.clone(),
        reason: "Synthetic quantity correction".into(),
    };
    let cancel = CancelInvoiceInput {
        invoice_id: issued.id.clone(),
        expected_revision: 1,
        idempotency_key: "qa-cancel".into(),
        reason: "Synthetic cancellation".into(),
    };
    assert!(backend.amend_invoice(amend.clone()).is_err());
    assert!(backend.cancel_invoice(cancel).is_err());
    assert_eq!(backend.get_invoice(&issued.id).unwrap().revision, 1);
    backend
        .reverse_payment(ReversePaymentInput {
            payment_id: receipt.id,
            idempotency_key: "qa-unpay".into(),
            reason: "Synthetic reversal before edit".into(),
        })
        .unwrap();
    let amended = backend.amend_invoice(amend.clone()).unwrap();
    assert_eq!(amended.total_paise, "12600");
    assert_eq!(amended.invoice_number, issued.invoice_number);
    assert_eq!(amended.revision, 2);
    assert_eq!(backend.amend_invoice(amend).unwrap(), amended);
    let history = backend.invoice_history(&issued.id).unwrap();
    assert!(history
        .iter()
        .any(|entry| entry.revision == 1 && entry.invoice.total_paise == "10500"));
    let cancelled = backend
        .cancel_invoice(CancelInvoiceInput {
            invoice_id: issued.id.clone(),
            expected_revision: 2,
            idempotency_key: "qa-cancel-after-edit".into(),
            reason: "Synthetic final cancellation".into(),
        })
        .unwrap();
    assert_eq!(cancelled.status, "CANCELLED");
    assert_eq!(cancelled.invoice_number, issued.invoice_number);
    let saved = backend
        .bootstrap()
        .unwrap()
        .invoices
        .into_iter()
        .find(|row| row.id == issued.id)
        .expect("Cancelled records remain discoverable for audit and reprint");
    assert_eq!(saved.status, "CANCELLED");
    assert_eq!(saved.balance_paise, "0");
    input.idempotency_key = "qa-next-invoice".into();
    let next = backend.create_invoice(input).unwrap();
    assert!(next.invoice_number.ends_with("000002"));
    assert_eq!(
        backend
            .financial_report(current_report("SALES", None))
            .unwrap()
            .debit_paise,
        "12600"
    );
    assert_eq!(
        backend
            .financial_report(current_report("RECEIVABLES", None))
            .unwrap()
            .balance_paise,
        "12600"
    );
}

#[test]
fn version_one_upgrade_preserves_original_receipts_and_atomic_failure_is_retryable() {
    let old = include_str!("../migrations/0001_core.sql");
    assert_eq!(
        xl_billing_core::infrastructure::sqlite::checksum(old.as_bytes()),
        "e26efe0fa044bcff9b9d17d05aa9d20b2cb134e9ea57369d6071801394354842",
        "Applied version-one migration must match reviewed d44cf366 source"
    );
    verify_version_one_upgrade(old);
}

#[test]
fn historical_windows_v1_crlf_checksum_upgrades_without_rewriting_its_ledger() {
    let old = include_str!("../migrations/0001_core.sql").replace('\n', "\r\n");
    assert_eq!(
        xl_billing_core::infrastructure::sqlite::checksum(old.as_bytes()),
        "64cfd4d616ce4c2e00047e1f40ad90d1e89e0f36b3ba7b62c731f23bc52e3795"
    );
    verify_version_one_upgrade(&old);
}

fn verify_version_one_upgrade(old: &str) {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("qa-v1.sqlite3");
    let sql = Connection::open(&path).unwrap();
    sql.execute_batch("PRAGMA foreign_keys=ON; CREATE TABLE schema_migrations(version INTEGER PRIMARY KEY, checksum TEXT NOT NULL, applied_at TEXT NOT NULL);").unwrap();
    sql.execute_batch(old).unwrap();
    sql.execute(
        "INSERT INTO schema_migrations VALUES(1,?1,'2026-10-15')",
        params![xl_billing_core::infrastructure::sqlite::checksum(
            old.as_bytes()
        )],
    )
    .unwrap();
    sql.execute_batch("INSERT INTO businesses(id,name,created_at,updated_at) VALUES('business','QA Legacy Synthetic','2026-10-15','2026-10-15');
      INSERT INTO parties(id,business_id,name,created_at,updated_at) VALUES('party','business','QA Legacy Party','2026-10-15','2026-10-15');
      INSERT INTO items(id,business_id,name,unit,sale_rate_paise,qty_precision,created_at,updated_at) VALUES('item','business','QA Legacy Item','kg',420,3,'2026-10-15','2026-10-15');
      INSERT INTO invoice_series VALUES('series','business','2026-27','XL',2);
      INSERT INTO invoices(id,business_id,party_id,series_id,invoice_number,idempotency_key,request_hash,invoice_date,subtotal_paise,discount_paise,discount_kind,discount_value,total_paise,party_name_snapshot,party_phone_snapshot,party_address_snapshot,business_name_snapshot,business_phone_snapshot,business_address_snapshot,created_at,updated_at) VALUES('invoice','business','party','series','XL/2026-27/000001','legacy-key','synthetic-hash','2026-10-15',10500,0,'AMOUNT','0',10500,'QA Legacy Party','','','QA Legacy Synthetic','','','2026-10-15','2026-10-15');
      INSERT INTO invoice_lines VALUES('line','invoice',0,'item','QA Legacy Item','kg','','',3,NULL,'25','25',420,10500);
      INSERT INTO payments(id,business_id,party_id,payment_date,amount_paise,method,idempotency_key,created_at) VALUES('initial','business','party','2026-10-15',2500,'Cash','invoice:invoice','2026-10-15');
      INSERT INTO payment_allocations VALUES('allocation','initial','invoice',2500);
      CREATE TABLE invoice_revisions(synthetic_conflict INTEGER);").unwrap();
    assert!(Backend::open(&path).is_err());
    let version: i64 = sql
        .query_row("SELECT max(version) FROM schema_migrations", [], |r| {
            r.get(0)
        })
        .unwrap();
    assert_eq!(version, 1, "Failed migration must not record success");
    let columns: i64 = sql
        .query_row(
            "SELECT count(*) FROM pragma_table_info('payments') WHERE name='reference'",
            [],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!(
        columns, 0,
        "Failed migration must roll back ALTER TABLE too"
    );
    sql.execute_batch("DROP TABLE invoice_revisions").unwrap();
    let backend = Backend::open(&path).unwrap();
    assert_eq!(
        backend.health().unwrap().schema_version,
        xl_billing_core::infrastructure::sqlite::SCHEMA_VERSION
    );
    assert_eq!(
        sql.query_row(
            "SELECT checksum FROM schema_migrations WHERE version=1",
            [],
            |r| r.get::<_, String>(0)
        )
        .unwrap(),
        xl_billing_core::infrastructure::sqlite::checksum(old.as_bytes()),
        "Upgrade must preserve the applied v1 ledger checksum"
    );
    let backup = dir.path().join("upgraded-backup");
    backend
        .create_backup(backup.to_string_lossy().into_owned())
        .unwrap();
    backend
        .validate_backup(backup.to_string_lossy().into_owned())
        .unwrap();
    let invoice = backend.get_invoice("invoice").unwrap();
    assert_eq!(invoice.total_paise, "10500");
    assert_eq!(invoice.received_paise, "2500");
    assert_eq!(invoice.balance_paise, "8000");
    let receipts = backend.list_payments(filter()).unwrap();
    assert_eq!(receipts.total_rows, 1);
    assert_eq!(receipts.rows[0].amount_paise, "2500");
    backend
        .create_payment(PaymentInput {
            opening_allocations: vec![],
            idempotency_key: "qa-after-upgrade".into(),
            party_id: invoice.party_id.clone(),
            payment_date: "2026-10-16".into(),
            amount_paise: "100".into(),
            method: "Cash".into(),
            reference: "Synthetic upgrade receipt".into(),
            notes: "".into(),
            allocations: vec![PaymentAllocation {
                invoice_id: invoice.id.clone(),
                amount_paise: "100".into(),
            }],
        })
        .unwrap();
    assert_eq!(
        backend.get_invoice("invoice").unwrap().received_paise,
        "2600"
    );
    let original_revision = backend
        .invoice_history("invoice")
        .unwrap()
        .into_iter()
        .find(|revision| revision.revision == 1)
        .unwrap();
    assert_eq!(original_revision.invoice.received_paise, "2500");
    assert_eq!(original_revision.invoice.balance_paise, "8000");

    assert!(backend
        .reverse_payment(ReversePaymentInput {
            payment_id: "initial".into(),
            idempotency_key: "qa-reverse-legacy".into(),
            reason: "Cannot reverse initial receipt".into()
        })
        .is_err());
    assert_eq!(backend.health().unwrap().integrity, "ok");
}

#[test]
fn verified_backup_preserves_financial_history_and_failure_keeps_active_profile_usable() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("qa-backup-source.sqlite3");
    let (backend, mut input) = fixture(&path);
    let original = backend.create_invoice(input.clone()).unwrap();
    let receipt = backend
        .create_payment(payment(&input, &original, "qa-backup-receipt", "3000"))
        .unwrap();
    backend
        .reverse_payment(ReversePaymentInput {
            payment_id: receipt.id,
            idempotency_key: "qa-backup-reversal".into(),
            reason: "Synthetic restore fixture".into(),
        })
        .unwrap();
    input.idempotency_key = "qa-backup-amend".into();
    input.lines[0].qty = "30".into();
    let amended = backend
        .amend_invoice(AmendInvoiceInput {
            invoice_id: original.id.clone(),
            expected_revision: 1,
            input,
            reason: "Synthetic backup revision".into(),
        })
        .unwrap();
    let occupied = dir.path().join("occupied");
    std::fs::create_dir(&occupied).unwrap();
    std::fs::write(occupied.join("keep.txt"), "Synthetic sentinel").unwrap();
    assert!(backend
        .create_backup(occupied.to_string_lossy().into_owned())
        .is_err());
    assert_eq!(
        std::fs::read_to_string(occupied.join("keep.txt")).unwrap(),
        "Synthetic sentinel"
    );
    assert_eq!(backend.get_invoice(&original.id).unwrap(), amended);
    let before = backend.bootstrap().unwrap();
    let receipt_history = backend.list_payments(filter()).unwrap();
    let revisions = backend.invoice_history(&original.id).unwrap();
    let backup = dir.path().join("verified");
    let result = backend
        .create_backup(backup.to_string_lossy().into_owned())
        .unwrap();
    assert_eq!(
        backend.validate_backup(result.directory.clone()).unwrap(),
        result.manifest
    );
    let restored = dir.path().join("restored");
    backend
        .restore_backup(
            result.directory,
            restored.to_string_lossy().into_owned(),
            "RESTORE TO NEW TEST PROFILE".into(),
        )
        .unwrap();
    assert_eq!(
        backend.bootstrap().unwrap(),
        before,
        "Restore must not replace current profile"
    );
    drop(backend);
    let restored_backend = Backend::open(restored.join("xl-billing-test-profile.sqlite3")).unwrap();
    assert_eq!(restored_backend.bootstrap().unwrap(), before);
    assert_eq!(restored_backend.get_invoice(&original.id).unwrap(), amended);
    assert_eq!(
        restored_backend.list_payments(filter()).unwrap(),
        receipt_history
    );
    assert_eq!(
        restored_backend.invoice_history(&original.id).unwrap(),
        revisions
    );
    assert_eq!(restored_backend.health().unwrap().integrity, "ok");
    assert_eq!(restored_backend.health().unwrap().foreign_key_violations, 0);
    assert_eq!(Backend::open(path).unwrap().bootstrap().unwrap(), before);
}

#[test]
fn same_receipt_key_race_creates_one_receipt_and_invalid_allocations_leave_no_rows() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("qa-receipt-key-race.sqlite3");
    let (backend, input) = fixture(&path);
    let invoice = backend.create_invoice(input.clone()).unwrap();
    let mut duplicate = payment(&input, &invoice, "qa-duplicate-invoice", "1000");
    duplicate.allocations = vec![
        PaymentAllocation {
            invoice_id: invoice.id.clone(),
            amount_paise: "500".into(),
        },
        PaymentAllocation {
            invoice_id: invoice.id.clone(),
            amount_paise: "500".into(),
        },
    ];
    assert!(backend.create_payment(duplicate).is_err());
    let other = backend
        .create_party(PartyInput {
            party_type: Default::default(),
            creation: None,
            city: "".into(),
            name: "QA Unrelated Synthetic Party".into(),
            phone: "".into(),
            address: "".into(),
        })
        .unwrap();
    let mut wrong_party = payment(&input, &invoice, "qa-wrong-party", "1000");
    wrong_party.party_id = other.id;
    assert!(backend.create_payment(wrong_party).is_err());
    assert_eq!(backend.list_payments(filter()).unwrap().total_rows, 0);
    let gate = Arc::new(Barrier::new(3));
    let receipt = payment(&input, &invoice, "qa-concurrent-same-key", "1000");
    let mut workers = vec![];
    for _ in 0..2 {
        let connection = Backend::open(&path).unwrap();
        let gate = gate.clone();
        let receipt = receipt.clone();
        workers.push(std::thread::spawn(move || {
            gate.wait();
            connection.create_payment(receipt).unwrap()
        }));
    }
    gate.wait();
    let saved: Vec<_> = workers
        .into_iter()
        .map(|worker| worker.join().unwrap())
        .collect();
    assert_eq!(saved[0], saved[1]);
    assert_eq!(backend.list_payments(filter()).unwrap().total_rows, 1);
    assert_eq!(
        backend.get_invoice(&invoice.id).unwrap().balance_paise,
        "9500"
    );
}

#[test]
fn reports_exclude_future_invoices_and_keep_totals_consistent_across_pages() {
    let dir = tempfile::tempdir().unwrap();
    let (backend, mut input) = fixture(&dir.path().join("qa-report-pages.sqlite3"));
    let first = backend.create_invoice(input.clone()).unwrap();
    input.idempotency_key = "qa-report-second".into();
    input.lines[0].qty = "50".into();
    backend.create_invoice(input.clone()).unwrap();
    input.idempotency_key = "qa-report-future".into();
    input.invoice_date = "2026-10-21".into();
    input.due_date = None;
    let future = backend.create_invoice(input).unwrap();
    let mut page_filter = report("RECEIVABLES", None);
    page_filter.limit = 1;
    let first_page = backend.financial_report(page_filter.clone()).unwrap();
    page_filter.offset = 1;
    let second_page = backend.financial_report(page_filter).unwrap();
    assert_eq!(first_page.total_rows, 2);
    assert_eq!(second_page.total_rows, 2);
    assert_eq!(first_page.balance_paise, "31500");
    assert_eq!(second_page.balance_paise, "31500");
    let rows: Vec<_> = first_page
        .rows
        .into_iter()
        .chain(second_page.rows)
        .collect();
    assert_eq!(rows.len(), 2);
    assert_ne!(rows[0].id, rows[1].id);
    assert!(rows.iter().any(|row| row.id == first.id));
    assert!(!rows.iter().any(|row| row.id == future.id));
}
