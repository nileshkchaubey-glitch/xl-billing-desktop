//! Focused service regressions complement independently owned sprint QA.
use xl_billing_core::*;

fn fixture(path: &std::path::Path) -> (Backend, String, String) {
    let db = Backend::open(path).unwrap();
    db.save_business(BusinessInput {
        name: "Synthetic Finance".into(),
        address: "".into(),
        phone: "".into(),
    })
    .unwrap();
    let party = db
        .create_party(PartyInput {
            creation: None,
            city: "".into(),
            name: "Synthetic Party".into(),
            phone: "".into(),
            address: "".into(),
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
    (db, party.id, item.id)
}
fn invoice(party: &str, item: &str, key: &str, rate: &str) -> InvoiceInput {
    InvoiceInput {
        idempotency_key: key.into(),
        party_id: party.into(),
        invoice_date: "2000-01-01".into(),
        due_date: None,
        notes: "".into(),
        lines: vec![LineInput {
            item_id: item.into(),
            packs: "".into(),
            qty: "1".into(),
            rate_paise: rate.into(),
        }],
        discount: DiscountInput {
            kind: "AMOUNT".into(),
            value: "0".into(),
        },
        received_paise: "0".into(),
        payment_method: "Cash".into(),
        editor_state: None,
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
fn payment(party: &str, id: &str, amount: &str) -> PaymentInput {
    PaymentInput {
        opening_allocations: vec![],
        idempotency_key: "independent-receipt".into(),
        party_id: party.into(),
        payment_date: "2000-01-05".into(),
        amount_paise: amount.into(),
        method: "Bank".into(),
        reference: "Synthetic reference".into(),
        notes: "".into(),
        allocations: vec![PaymentAllocation {
            invoice_id: id.into(),
            amount_paise: amount.into(),
        }],
    }
}

#[test]
fn historical_revision_and_reversal_dates_reconstruct_original_debt() {
    let directory = tempfile::tempdir().unwrap();
    let (db, party, item) = fixture(&directory.path().join("history.sqlite3"));
    let original = db
        .create_invoice(invoice(&party, &item, "original", "10000"))
        .unwrap();
    let receipt = db
        .create_payment(payment(&party, &original.id, "3000"))
        .unwrap();
    db.reverse_payment(ReversePaymentInput {
        payment_id: receipt.id,
        idempotency_key: "reverse".into(),
        reason: "Synthetic correction".into(),
    })
    .unwrap();
    db.amend_invoice(AmendInvoiceInput {
        invoice_id: original.id.clone(),
        expected_revision: 1,
        input: invoice(&party, &item, "amend", "20000"),
        reason: "Synthetic amendment".into(),
    })
    .unwrap();
    let historical = db
        .financial_report(report("RECEIVABLES", "2000-01-10"))
        .unwrap();
    assert_eq!(
        (
            &historical.debit_paise,
            &historical.credit_paise,
            &historical.balance_paise
        ),
        (&"10000".into(), &"3000".into(), &"7000".into())
    );
    let current = db
        .financial_report(report("RECEIVABLES", "9998-01-01"))
        .unwrap();
    assert_eq!(current.balance_paise, "20000");
    db.cancel_invoice(CancelInvoiceInput {
        invoice_id: original.id,
        expected_revision: 2,
        idempotency_key: "cancel".into(),
        reason: "Synthetic cancellation".into(),
    })
    .unwrap();
    assert_eq!(
        db.financial_report(report("RECEIVABLES", "2000-01-10"))
            .unwrap()
            .balance_paise,
        "7000"
    );
    assert_eq!(
        db.financial_report(report("RECEIVABLES", "9998-01-01"))
            .unwrap()
            .total_rows,
        0
    );
}

#[test]
fn report_fingerprint_is_page_independent_and_detects_financial_changes() {
    let directory = tempfile::tempdir().unwrap();
    let (db, party, item) = fixture(&directory.path().join("token.sqlite3"));
    let first = db
        .create_invoice(invoice(&party, &item, "first", "10000"))
        .unwrap();
    db.create_invoice(invoice(&party, &item, "second", "20000"))
        .unwrap();
    let mut filter = report("SALES", "9998-01-01");
    filter.limit = 1;
    let page_one = db.financial_report(filter.clone()).unwrap();
    filter.offset = 1;
    let page_two = db.financial_report(filter.clone()).unwrap();
    assert_eq!(page_one.dataset_token, page_two.dataset_token);
    db.create_payment(payment(&party, &first.id, "1000"))
        .unwrap();
    let changed = db.financial_report(filter).unwrap();
    assert_ne!(page_one.dataset_token, changed.dataset_token);
}

#[test]
fn snapshots_reject_unlogged_mutation_and_reversal_overflow_rolls_back() {
    let directory = tempfile::tempdir().unwrap();
    let path = directory.path().join("guards.sqlite3");
    let (db, party, item) = fixture(&path);
    let max = i64::MAX.to_string();
    let first = db
        .create_invoice(invoice(&party, &item, "first", &max))
        .unwrap();
    let receipt = db.create_payment(payment(&party, &first.id, &max)).unwrap();
    db.create_invoice(invoice(&party, &item, "second", &max))
        .unwrap();
    assert!(db
        .reverse_payment(ReversePaymentInput {
            payment_id: receipt.id.clone(),
            idempotency_key: "overflow-reverse".into(),
            reason: "Synthetic correction".into()
        })
        .unwrap_err()
        .contains("limit"));
    assert_eq!(db.get_invoice(&first.id).unwrap().balance_paise, "0");
    let c = rusqlite::Connection::open(&path).unwrap();
    assert!(c
        .execute("DELETE FROM invoice_lines WHERE invoice_id=?1", [&first.id])
        .is_err());
    assert!(c
        .execute(
            "UPDATE invoices SET notes='unlogged',revision=revision+1 WHERE id=?1",
            [&first.id]
        )
        .is_err());
    assert!(c
        .execute(
            "UPDATE invoice_revisions SET reason='unlogged' WHERE invoice_id=?1",
            [&first.id]
        )
        .is_err());
    assert_eq!(db.health().unwrap().integrity, "ok");
}

#[test]
fn replacement_receipt_cannot_overlap_reversed_history_and_keys_are_case_consistent() {
    let directory = tempfile::tempdir().unwrap();
    let (db, party, item) = fixture(&directory.path().join("timeline.sqlite3"));
    let issued = db
        .create_invoice(invoice(&party, &item, "issue", "10000"))
        .unwrap();
    let mut entered = payment(&party, &issued.id, "3000");
    entered.idempotency_key = "Invoice:independent".into();
    let receipt = db.create_payment(entered.clone()).unwrap();
    db.reverse_payment(ReversePaymentInput {
        payment_id: receipt.id,
        idempotency_key: "reverse".into(),
        reason: "Synthetic correction".into(),
    })
    .unwrap();
    entered.idempotency_key = "backdated-replacement".into();
    assert!(db
        .create_payment(entered)
        .unwrap_err()
        .contains("latest recorded"));
    assert_eq!(
        db.financial_report(report("RECEIVABLES", "2000-01-10"))
            .unwrap()
            .balance_paise,
        "7000"
    );
    assert_eq!(
        db.financial_report(report("RECEIVABLES", "9998-01-01"))
            .unwrap()
            .balance_paise,
        "10000"
    );
}

#[test]
fn future_receipt_reversal_never_enters_statement_before_receipt_effective_day() {
    let directory = tempfile::tempdir().unwrap();
    let (db, party, item) = fixture(&directory.path().join("future-reversal.sqlite3"));
    let issued = db
        .create_invoice(invoice(&party, &item, "issue", "10000"))
        .unwrap();
    let mut entered = payment(&party, &issued.id, "3000");
    entered.payment_date = "2099-01-05".into();
    let receipt = db.create_payment(entered).unwrap();
    db.reverse_payment(ReversePaymentInput {
        payment_id: receipt.id,
        idempotency_key: "reverse".into(),
        reason: "Synthetic future cancellation".into(),
    })
    .unwrap();
    let mut filter = report("STATEMENT", "2099-01-10");
    filter.from_date = Some("2099-01-01".into());
    let statement = db.financial_report(filter).unwrap();
    assert_eq!(statement.opening_balance_paise, "10000");
    assert_eq!(statement.closing_balance_paise, "10000");
    assert!(statement.rows.iter().all(|row| row.date == "2099-01-05"));
    assert_eq!(statement.rows.len(), 2);
}
