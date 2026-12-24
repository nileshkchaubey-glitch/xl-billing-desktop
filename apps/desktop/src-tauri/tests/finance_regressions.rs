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
            party_type: Default::default(),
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

#[test]
fn dashboard_reconciles_whole_history_and_future_events_without_pagination_loss() {
    let directory = tempfile::tempdir().unwrap();
    let (db, party, item) = fixture(&directory.path().join("dashboard.sqlite3"));
    let old = db
        .create_invoice(invoice(&party, &item, "old-debt", "10000"))
        .unwrap();
    let receipt = db.create_payment(payment(&party, &old.id, "3000")).unwrap();
    db.reverse_payment(ReversePaymentInput {
        payment_id: receipt.id,
        idempotency_key: "dash-reverse".into(),
        reason: "Synthetic correction".into(),
    })
    .unwrap();
    db.amend_invoice(AmendInvoiceInput {
        invoice_id: old.id.clone(),
        expected_revision: 1,
        input: invoice(&party, &item, "dash-amend", "20000"),
        reason: "Synthetic amendment".into(),
    })
    .unwrap();
    db.cancel_invoice(CancelInvoiceInput {
        invoice_id: old.id,
        expected_revision: 2,
        idempotency_key: "dash-cancel".into(),
        reason: "Synthetic cancellation".into(),
    })
    .unwrap();
    db.create_party(PartyInput {
        party_type: Default::default(),
        creation: Some(PartyCreation {
            idempotency_key: "dash-opening".into(),
            opening_balance_paise: "5000".into(),
            opening_date: "1999-12-01".into(),
        }),
        name: "Synthetic opening".into(),
        phone: "".into(),
        address: "".into(),
        city: "".into(),
    })
    .unwrap();
    for index in 0..205 {
        let mut input = invoice(&party, &item, &format!("dash-{index}"), "100");
        input.invoice_date = "2000-01-10".into();
        db.create_invoice(input).unwrap();
    }
    let period = DashboardPeriod {
        from_date: "2000-01-05".into(),
        to_date: "2000-01-31".into(),
    };
    let dashboard = db.dashboard(period.clone(), None).unwrap().current;
    assert_eq!(dashboard.sales_paise, "20500");
    assert_eq!(dashboard.invoice_count, 205);
    assert_eq!(
        dashboard
            .series
            .iter()
            .map(|p| p.invoice_count)
            .sum::<i64>(),
        205
    );
    assert_eq!(
        dashboard
            .series
            .iter()
            .find(|p| p.date == "2000-01-10")
            .unwrap()
            .invoice_count,
        205
    );
    assert_eq!(dashboard.receipts_paise, "3000");
    assert_eq!(dashboard.reversals_paise, "0"); // Future reversal must not alter January.
    assert_eq!(dashboard.payments_received_paise, "3000");
    assert_eq!(dashboard.outstanding_paise, "32500"); // 20500 + pre-range debt 7000 + independent opening 5000.
    assert_eq!(dashboard.recent_invoices.len(), 5);
    assert_eq!(
        dashboard
            .series
            .iter()
            .map(|p| p.sales_paise.parse::<i64>().unwrap())
            .sum::<i64>(),
        20500
    );
    let mut sales = report("SALES", &period.to_date);
    sales.from_date = Some(period.from_date);
    sales.to_date = Some(period.to_date);
    assert_eq!(
        dashboard.sales_paise,
        db.financial_report(sales).unwrap().debit_paise
    );
    assert_eq!(
        dashboard.outstanding_paise,
        db.financial_report(report("RECEIVABLES", "2000-01-31"))
            .unwrap()
            .balance_paise
    );
    assert!(dashboard
        .recent_invoices
        .iter()
        .all(|r| r.date == "2000-01-10"));
}

#[test]
fn dashboard_rejects_invalid_ranges_and_keeps_leap_year_series_bounded() {
    let directory = tempfile::tempdir().unwrap();
    let (db, _, _) = fixture(&directory.path().join("dashboard-dates.sqlite3"));
    for (from, to) in [
        ("2026-02-29", "2026-03-01"),
        ("2026-10-22", "2026-10-21"),
        ("2024-01-01", "2025-01-01"),
        ("1899-01-01", "1899-01-02"),
    ] {
        assert!(db
            .dashboard(
                DashboardPeriod {
                    from_date: from.into(),
                    to_date: to.into()
                },
                None
            )
            .is_err());
    }
    let leap = db
        .dashboard(
            DashboardPeriod {
                from_date: "2024-01-01".into(),
                to_date: "2024-12-31".into(),
            },
            None,
        )
        .unwrap()
        .current;
    assert_eq!(leap.series.len(), 12);
    assert_eq!(leap.sales_paise, "0");
    assert_eq!(leap.outstanding_paise, "0");
}
fn dash_period(from: &str, to: &str) -> DashboardPeriod {
    DashboardPeriod {
        from_date: from.into(),
        to_date: to.into(),
    }
}

#[test]
fn dashboard_partial_week_compares_full_prior_week_without_future_current_sales() {
    let directory = tempfile::tempdir().unwrap();
    let (db, party, item) = fixture(&directory.path().join("dash-compare.sqlite3"));
    let mut previous = invoice(&party, &item, "previous-week", "100000");
    previous.invoice_date = "2000-01-10".into();
    let old = db.create_invoice(previous).unwrap();
    let mut receipt_input = payment(&party, &old.id, "10000");
    receipt_input.payment_date = "2000-01-12".into();
    let receipt = db.create_payment(receipt_input).unwrap();
    for n in 17..=19 {
        let mut input = invoice(&party, &item, &format!("current-{n}"), "8000");
        input.invoice_date = format!("2000-01-{n}");
        db.create_invoice(input).unwrap();
    }
    let mut future = invoice(&party, &item, "unelapsed-current", "77777");
    future.invoice_date = "2000-01-23".into();
    db.create_invoice(future).unwrap();
    // Later reversal, amendment and cancellation must not rewrite either old scope.
    db.reverse_payment(ReversePaymentInput {
        payment_id: receipt.id,
        idempotency_key: "later-reverse".into(),
        reason: "Synthetic correction".into(),
    })
    .unwrap();
    let mut amend = invoice(&party, &item, "later-amend", "200000");
    amend.invoice_date = "2000-01-10".into();
    db.amend_invoice(AmendInvoiceInput {
        invoice_id: old.id.clone(),
        expected_revision: 1,
        input: amend,
        reason: "Synthetic amendment".into(),
    })
    .unwrap();
    db.cancel_invoice(CancelInvoiceInput {
        invoice_id: old.id,
        expected_revision: 2,
        idempotency_key: "later-cancel".into(),
        reason: "Synthetic cancellation".into(),
    })
    .unwrap();
    let result = db
        .dashboard(
            dash_period("2000-01-17", "2000-01-19"),
            Some(dash_period("2000-01-10", "2000-01-16")),
        )
        .unwrap();
    let prior = result.comparison.unwrap();
    assert_eq!(result.current.sales_paise, "24000");
    assert_eq!(prior.baseline.sales_paise, "100000");
    assert_eq!(result.current.series.len(), 3);
    assert_eq!(prior.baseline.series.len(), 7);
    assert_eq!(result.current.series.last().unwrap().date, "2000-01-19");
    assert_eq!(result.current.outstanding_paise, "114000");
    assert_eq!(prior.baseline.outstanding_paise, "90000");
    assert_eq!(prior.outstanding_delta_paise, "24000");
    assert_eq!(prior.payments_delta_paise, "-10000");
    let benchmark = prior.benchmark.unwrap();
    assert_eq!(benchmark.achieved_percent, "24");
    assert_eq!(benchmark.remaining_percent, "76");
    assert_eq!(benchmark.remaining_paise, "76000");
    assert_eq!(benchmark.exceeded_percent, "0");
    for scope in [
        dash_period("2000-01-17", "2000-01-19"),
        dash_period("2000-01-10", "2000-01-16"),
    ] {
        let projection = db.dashboard(scope.clone(), None).unwrap().current;
        let mut sales = report("SALES", &scope.to_date);
        sales.from_date = Some(scope.from_date);
        sales.to_date = Some(scope.to_date.clone());
        assert_eq!(
            projection.sales_paise,
            db.financial_report(sales).unwrap().debit_paise
        );
        assert_eq!(
            projection.outstanding_paise,
            db.financial_report(report("RECEIVABLES", &scope.to_date))
                .unwrap()
                .balance_paise
        );
    }
    let today = chrono::Utc::now()
        .with_timezone(&chrono::FixedOffset::east_opt(19_800).unwrap())
        .format("%Y-%m-%d")
        .to_string();
    let later = db
        .dashboard(
            dash_period(&today, &today),
            Some(dash_period("2000-01-10", "2000-01-16")),
        )
        .unwrap();
    assert_eq!(later.current.payments_received_paise, "-10000");
    assert_eq!(later.current.outstanding_paise, "101777");
    assert_eq!(
        later.comparison.unwrap().baseline.outstanding_paise,
        "90000"
    );
}

#[test]
fn dashboard_benchmark_matched_exceeded_zero_and_rounding_are_exact() {
    for (current, prior, achievement, remaining, exceeded, state) in [
        ("100000", "100000", "100", "0", "0", "MATCHED"),
        ("112000", "100000", "112", "0", "12", "EXCEEDED"),
        ("1", "3", "33.33", "2", "0", "PROGRESS"),
        ("2", "3", "66.67", "1", "0", "PROGRESS"),
        ("0", "100000", "0", "100000", "0", "PROGRESS"),
    ] {
        let directory = tempfile::tempdir().unwrap();
        let (db, party, item) = fixture(&directory.path().join("bench.sqlite3"));
        let mut old = invoice(&party, &item, "old", prior);
        old.invoice_date = "2000-01-10".into();
        db.create_invoice(old).unwrap();
        let mut now = invoice(&party, &item, "now", current);
        now.invoice_date = "2000-01-17".into();
        db.create_invoice(now).unwrap();
        let result = db
            .dashboard(
                dash_period("2000-01-17", "2000-01-19"),
                Some(dash_period("2000-01-10", "2000-01-16")),
            )
            .unwrap();
        let benchmark = result.comparison.unwrap().benchmark.unwrap();
        assert_eq!(benchmark.achieved_percent, achievement);
        assert_eq!(benchmark.remaining_paise, remaining);
        assert_eq!(benchmark.exceeded_percent, exceeded);
        assert_eq!(benchmark.state, state);
    }
    let directory = tempfile::tempdir().unwrap();
    let (db, _, _) = fixture(&directory.path().join("empty-bench.sqlite3"));
    assert!(db
        .dashboard(
            dash_period("2000-01-17", "2000-01-19"),
            Some(dash_period("2000-01-10", "2000-01-16"))
        )
        .unwrap()
        .comparison
        .unwrap()
        .benchmark
        .is_none());
    assert!(db
        .dashboard(dash_period("2000-01-17", "2000-01-19"), None)
        .unwrap()
        .comparison
        .is_none());
    assert!(db
        .dashboard(
            dash_period("2000-01-17", "2000-01-19"),
            Some(dash_period("2000-02-30", "2000-03-01"))
        )
        .is_err());
}

#[test]
fn dashboard_point_invoice_counts_group_days_zero_and_baseline_period() {
    let directory = tempfile::tempdir().unwrap();
    let (db, party, item) = fixture(&directory.path().join("chart-counts.sqlite3"));
    for (key, date, rate) in [
        ("before", "2000-01-01", "100"),
        ("same-a", "2000-01-02", "123"),
        ("same-b", "2000-01-02", "456"),
        ("after", "2000-01-04", "900"),
    ] {
        let mut input = invoice(&party, &item, key, rate);
        input.invoice_date = date.into();
        db.create_invoice(input).unwrap();
    }
    let result = db
        .dashboard(
            dash_period("2000-01-02", "2000-01-03"),
            Some(dash_period("2000-01-01", "2000-01-01")),
        )
        .unwrap();
    assert_eq!(result.current.invoice_count, 2);
    assert_eq!(
        result
            .current
            .series
            .iter()
            .map(|p| (p.date.as_str(), p.sales_paise.as_str(), p.invoice_count))
            .collect::<Vec<_>>(),
        vec![("2000-01-02", "579", 2), ("2000-01-03", "0", 0)]
    );
    let baseline = result.comparison.unwrap().baseline;
    assert_eq!(baseline.series[0].invoice_count, 1);
    assert_eq!(baseline.series[0].sales_paise, "100");
    let wire = serde_json::to_value(&result.current.series[0]).unwrap();
    assert_eq!(wire["invoiceCount"], 2);
    assert_eq!(wire["salesPaise"], "579");
}

#[test]
fn dashboard_point_invoice_counts_group_months_and_empty_period() {
    let directory = tempfile::tempdir().unwrap();
    let (db, party, item) = fixture(&directory.path().join("chart-months.sqlite3"));
    for (key, date) in [
        ("jan-a", "2000-01-15"),
        ("jan-b", "2000-01-31"),
        ("mar", "2000-03-02"),
    ] {
        let mut input = invoice(&party, &item, key, "101");
        input.invoice_date = date.into();
        db.create_invoice(input).unwrap();
    }
    let current = db
        .dashboard(dash_period("2000-01-15", "2000-03-31"), None)
        .unwrap()
        .current;
    assert_eq!(
        current
            .series
            .iter()
            .map(|p| (p.date.as_str(), p.sales_paise.as_str(), p.invoice_count))
            .collect::<Vec<_>>(),
        vec![
            ("2000-01", "202", 2),
            ("2000-02", "0", 0),
            ("2000-03", "101", 1)
        ]
    );
    assert_eq!(
        current.series.iter().map(|p| p.invoice_count).sum::<i64>(),
        current.invoice_count
    );
    let empty = db
        .dashboard(dash_period("2000-02-01", "2000-02-02"), None)
        .unwrap()
        .current;
    assert!(empty
        .series
        .iter()
        .all(|p| p.invoice_count == 0 && p.sales_paise == "0"));
}

/// A receipt saved with a wrong year and then reversed never counts on any
/// day, so it must not stop the right receipt for the same bill.
#[test]
fn reversed_future_receipt_does_not_block_todays_receipt() {
    let directory = tempfile::tempdir().unwrap();
    let (db, party, item) = fixture(&directory.path().join("wrong-year.sqlite3"));
    let issued = db
        .create_invoice(invoice(&party, &item, "issue", "10000"))
        .unwrap();
    let mut wrong_year = payment(&party, &issued.id, "10000");
    wrong_year.payment_date = "2099-01-05".into();
    let wrong = db.create_payment(wrong_year).unwrap();
    db.reverse_payment(ReversePaymentInput {
        payment_id: wrong.id,
        idempotency_key: "reverse".into(),
        reason: "Synthetic wrong year".into(),
    })
    .unwrap();
    let today = chrono::Utc::now()
        .with_timezone(&chrono::FixedOffset::east_opt(19_800).unwrap())
        .date_naive();
    // The day of the reversal is still a limit, as for any other receipt.
    let mut before = payment(&party, &issued.id, "10000");
    before.idempotency_key = "before-reversal".into();
    before.payment_date = today.pred_opt().unwrap().to_string();
    assert!(db
        .create_payment(before)
        .unwrap_err()
        .contains("latest recorded"));
    let mut right = payment(&party, &issued.id, "10000");
    right.idempotency_key = "right-date".into();
    right.payment_date = today.to_string();
    db.create_payment(right).unwrap();
    // No day counts the bill as paid twice.
    for (as_of, due) in [
        (today.pred_opt().unwrap().to_string(), "10000"),
        (today.to_string(), "0"),
        ("2099-01-05".into(), "0"),
        ("9998-12-31".into(), "0"),
    ] {
        for kind in ["RECEIVABLES", "STATEMENT"] {
            assert_eq!(
                db.financial_report(report(kind, &as_of))
                    .unwrap()
                    .closing_balance_paise,
                due,
                "{kind} as of {as_of}"
            );
        }
    }
}

/// Payment-In lists the open bills as of the last supported day: the same due
/// that a save is checked against, whatever dates were typed.
#[test]
fn receivables_as_of_the_last_day_equal_what_is_due_now() {
    let directory = tempfile::tempdir().unwrap();
    let (db, party, item) = fixture(&directory.path().join("due-now.sqlite3"));
    let paid_ahead = db
        .create_invoice(invoice(&party, &item, "paid-ahead", "10000"))
        .unwrap();
    let mut ahead = payment(&party, &paid_ahead.id, "4000");
    ahead.payment_date = "2099-01-05".into();
    db.create_payment(ahead).unwrap();
    let mut dated_ahead = invoice(&party, &item, "dated-ahead", "2500");
    dated_ahead.invoice_date = "2099-02-01".into();
    db.create_invoice(dated_ahead).unwrap();
    let due = db
        .financial_report(report("RECEIVABLES", "9998-12-31"))
        .unwrap();
    let party = db.bootstrap().unwrap().parties.remove(0);
    assert_eq!(due.balance_paise, "8500");
    assert_eq!(party.outstanding_paise, due.balance_paise);
    let bills: Vec<_> = due.rows.iter().map(|row| &*row.balance_paise).collect();
    assert_eq!(bills, ["6000", "2500"]);
}

/// Home shows the due of now: every saved bill and receipt counts, whatever its
/// date, so "To receive" equals Parties (FIN-18). A day that is over keeps its
/// own figures.
#[test]
fn dashboard_of_today_owes_what_parties_owe_with_future_bills_and_receipts() {
    let directory = tempfile::tempdir().unwrap();
    let (db, party, item) = fixture(&directory.path().join("home-now.sqlite3"));
    let day = |offset: i64| {
        (chrono::Utc::now()
            .with_timezone(&chrono::FixedOffset::east_opt(19_800).unwrap())
            .date_naive()
            + chrono::Duration::days(offset))
        .to_string()
    };
    let bill = |key: &str, rate: &str, date: String| {
        let mut input = invoice(&party, &item, key, rate);
        input.invoice_date = date;
        db.create_invoice(input).unwrap()
    };
    let old = bill("three-days-ago", "10000", day(-3));
    bill("next-month", "2500", day(30));
    let mut ahead = payment(&party, &old.id, "4000");
    ahead.payment_date = day(20);
    db.create_payment(ahead).unwrap();
    let paid_later = bill("paid-next-month", "700", day(-3));
    let mut full = payment(&party, &paid_later.id, "700");
    full.idempotency_key = "paid-later".into();
    full.payment_date = day(20);
    db.create_payment(full).unwrap();

    let home = db
        .dashboard(
            dash_period(&day(0), &day(0)),
            Some(dash_period(&day(-1), &day(-1))),
        )
        .unwrap();
    let parties: i64 = db
        .bootstrap()
        .unwrap()
        .parties
        .iter()
        .map(|party| party.outstanding_paise.parse::<i64>().unwrap())
        .sum();
    assert_eq!(home.due_now_paise, "8500");
    assert_eq!(home.due_now_paise, parties.to_string());
    assert_eq!(home.due_now_count, 2);
    // It is the same for every period, also one that is over.
    let old = db.dashboard(dash_period(&day(-9), &day(-8)), None).unwrap();
    assert_eq!(old.due_now_paise, "8500");
    assert_eq!(old.current.outstanding_paise, "0");
    // The due on a day, here and in reports, leaves out what is dated later.
    let before = home.comparison.unwrap().baseline;
    for on_day in [home.current, before] {
        assert_eq!(on_day.outstanding_paise, "10700");
        assert_eq!(on_day.receivable_count, 2);
        assert_eq!(on_day.payments_received_paise, "0");
    }
    assert_eq!(
        db.financial_report(report("RECEIVABLES", &day(0)))
            .unwrap()
            .balance_paise,
        "10700"
    );
}

/// #228: the ids are random, so bills and receipts of one day keep the order in
/// which they were saved, in every report and on Home.
#[test]
fn bills_of_one_day_stay_in_saved_order_on_home_and_in_reports() {
    let directory = tempfile::tempdir().unwrap();
    let (db, party, item) = fixture(&directory.path().join("day-order.sqlite3"));
    let mut bills = Vec::new();
    let mut receipts = Vec::new();
    for index in 0..7 {
        // The saved time has milliseconds.
        std::thread::sleep(std::time::Duration::from_millis(3));
        let bill = db
            .create_invoice(invoice(&party, &item, &format!("day-{index}"), "10000"))
            .unwrap();
        let receipt = db
            .create_payment(PaymentInput {
                idempotency_key: format!("day-receipt-{index}"),
                payment_date: "2000-01-01".into(),
                ..payment(&party, &bill.id, "1000")
            })
            .unwrap();
        bills.push(bill.id);
        receipts.push(receipt.id);
    }
    for kind in ["SALES", "RECEIVABLES", "AGING"] {
        let rows = db.financial_report(report(kind, "2000-01-01")).unwrap();
        let ids: Vec<_> = rows.rows.into_iter().map(|row| row.id).collect();
        assert_eq!(ids, bills, "{kind}");
    }
    let statement = db
        .financial_report(report("STATEMENT", "2000-01-01"))
        .unwrap();
    let ids: Vec<_> = statement.rows.iter().map(|row| row.id.clone()).collect();
    assert_eq!(ids, [bills.clone(), receipts].concat());
    // The balance runs down the new order and ends at the same closing balance.
    assert_eq!(statement.rows[0].balance_paise, "10000");
    assert_eq!(statement.rows[13].balance_paise, "63000");
    assert_eq!(statement.closing_balance_paise, "63000");
    let home = db
        .dashboard(
            DashboardPeriod {
                from_date: "2000-01-01".into(),
                to_date: "2000-01-01".into(),
            },
            None,
        )
        .unwrap()
        .current;
    let last: Vec<_> = home.recent_invoices.into_iter().map(|row| row.id).collect();
    let newest: Vec<_> = bills.into_iter().rev().take(5).collect();
    assert_eq!(last, newest);
}
