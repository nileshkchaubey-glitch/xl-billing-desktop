//! Independent synthetic acceptance for unified historical Sales and receipts.
//! No browser storage, customer export, or installed owner profile is opened.
use rusqlite::Connection;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::{
    collections::BTreeMap,
    fs,
    path::{Path, PathBuf},
};
use xl_billing_core::*;

const CUTOFF: &str = "2026-10-10";
const DATABASE: &str = "xl-billing-test-profile.sqlite3";

#[test]
fn continuous_numbering_reserves_real_imported_and_cancelled_snapshots_without_rewriting_them() {
    let root = tempfile::tempdir().unwrap();
    let mut source = records();
    source["invoices"][0]["invoiceNo"] = json!("INV-1095");
    source["invoices"][1]["invoiceNo"] = json!("INV-999");
    source["invoices"][2]["invoiceNo"] = json!("inv-1100");
    source["invoices"][2]["date"] = json!("2001-01-01");
    source["invoice_recycle"][0]["invoice"]["invoiceNo"] = json!("INV-1099");
    let (db, result, _) = imported_records(root.path(), &source);
    let boot = db.bootstrap().unwrap();
    let documents: Vec<_> = boot
        .invoices
        .iter()
        .map(|i| db.get_invoice(&i.id).unwrap())
        .collect();
    let receipts = db.list_payments(list_filter()).unwrap();
    let c = Connection::open(Path::new(&result.directory).join(DATABASE)).unwrap();
    assert_eq!(c.query_row("SELECT next_sequence FROM invoice_series WHERE prefix='INV' AND financial_year='CONTINUOUS'", [], |row| row.get::<_, i64>(0)).unwrap(), 1101, "import reserves the continuous series even while XL is selected");
    db.set_invoice_numbering(InvoiceNumberingConfiguration {
        mode: InvoiceNumberingMode::InvContinuous,
    })
    .unwrap();
    assert_eq!(
        db.preview_invoice_number(CUTOFF, None).unwrap().next_number,
        "INV-1101"
    );
    let issued = db
        .create_invoice(InvoiceInput {
            idempotency_key: "synthetic-inv-after-import".into(),
            party_id: boot.parties[0].id.clone(),
            invoice_date: CUTOFF.into(),
            due_date: None,
            notes: "".into(),
            lines: vec![LineInput {
                item_id: boot.items[0].id.clone(),
                packs: "".into(),
                qty: "1".into(),
                rate_paise: "100".into(),
            }],
            discount: DiscountInput {
                kind: "AMOUNT".into(),
                value: "0".into(),
            },
            received_paise: "0".into(),
            payment_method: "Cash".into(),
            editor_state: None,
        })
        .unwrap();
    assert_eq!(issued.invoice_number, "INV-1101");
    for document in documents {
        assert_eq!(db.get_invoice(&document.id).unwrap(), document);
    }
    assert_eq!(db.list_payments(list_filter()).unwrap(), receipts);
}

#[test]
fn master_corrections_preserve_imported_documents_receipts_and_verified_rate_links() {
    let root = tempfile::tempdir().unwrap();
    let mut source = records();
    source["invoices"][0]["items"][0]["itemId"] = json!("master1");
    let (db, _, _) = imported_records(root.path(), &source);
    let boot = db.bootstrap().unwrap();
    let party = &boot.parties[0];
    let item = &boot.items[0];
    let documents: Vec<_> = boot
        .invoices
        .iter()
        .map(|i| db.get_invoice(&i.id).unwrap())
        .collect();
    let mut receipts = db.list_payments(list_filter()).unwrap();
    let rates = db.item_rate_history(&party.id, &item.id).unwrap();
    assert_eq!(rates.len(), 1);
    assert!(rates[0].imported);
    let changed = db
        .update_party(PartyUpdateInput {
            party_type: None,
            party_id: party.id.clone(),
            name: "Corrected Synthetic Party".into(),
            phone: "123".into(),
            address: "Corrected address".into(),
            city: "Corrected City".into(),
        })
        .unwrap();
    db.update_item(ItemUpdateInput {
        item_id: item.id.clone(),
        name: "Corrected Synthetic Item".into(),
        brand: "New brand".into(),
        packing: "New pack".into(),
        sale_rate_paise: "12345".into(),
    })
    .unwrap();
    assert_eq!(changed.outstanding_paise, party.outstanding_paise);
    for receipt in &mut receipts.rows {
        receipt.party_name = changed.name.clone();
    }
    for document in documents {
        assert_eq!(db.get_invoice(&document.id).unwrap(), document);
    }
    assert_eq!(db.list_payments(list_filter()).unwrap(), receipts);
    assert_eq!(db.item_rate_history(&party.id, &item.id).unwrap(), rates);
    assert!(db
        .list_opening_receivables(Some(party.id.clone()))
        .unwrap()
        .is_empty());
}

#[test]
fn item_sales_trace_preserves_imported_snapshots_and_requires_verified_item_links() {
    let root = tempfile::tempdir().unwrap();
    let mut source = records();
    source["invoices"][0]["partyName"] = json!("Saved नमूना 客户");
    source["invoices"][0]["items"][0]["itemId"] = json!("master1");
    let linked = source["invoices"][0]["items"][0].clone();
    let mut unresolved = linked.clone();
    unresolved["itemId"] = json!("unresolved-item");
    unresolved["id"] = json!("unresolved-line");
    let mut repeated = linked.clone();
    repeated["id"] = json!("repeated-line");
    source["invoices"][0]["items"] = json!([linked, repeated, unresolved]);
    source["invoices"][0]["subtotal"] = json!(3000);
    source["invoices"][0]["total"] = json!(3000);
    source["invoices"][0]["balance"] = json!(2600);
    // An actual linked cancelled imported line must still be excluded.
    let mut cancelled_line = source["invoices"][0]["items"][0].clone();
    cancelled_line["qty"] = json!(2);
    cancelled_line["packCount"] = json!(1);
    cancelled_line["qtyPerPack"] = json!(2);
    cancelled_line["amt"] = json!(200);
    source["invoices"][2]["items"] = json!([cancelled_line]);
    let (db, result, source_path) = imported_records(root.path(), &source);
    let original_bytes = fs::read(&source_path).unwrap();
    let boot = db.bootstrap().unwrap();
    let documents: Vec<_> = boot
        .invoices
        .iter()
        .map(|i| db.get_invoice(&i.id).unwrap())
        .collect();
    let database = Path::new(&result.directory).join(DATABASE);
    let c = Connection::open(&database).unwrap();
    let provenance = || {
        c.query_row("SELECT group_concat(snapshot_json,'|') FROM (SELECT snapshot_json FROM imported_invoice_snapshots ORDER BY invoice_id)", [], |r| r.get::<_, String>(0)).unwrap()
    };
    let before = provenance();
    let filter = |offset, limit| ItemSalesTraceFilter {
        item_id: Some(boot.items[0].id.clone()),
        search: None,
        offset,
        limit,
    };
    let page = db.item_sales_trace(filter(0, 25)).unwrap();
    assert_eq!(
        page.rows.len(),
        2,
        "unresolved and cancelled lines must not match"
    );
    assert!(!page.has_more);
    assert_eq!(page.rows[0].position, 1);
    assert_eq!(page.rows[1].position, 0);
    for row in &page.rows {
        assert!(row.imported);
        assert_eq!(row.party_name, "Saved नमूना 客户");
        assert_eq!(row.quantity, "10");
        assert_eq!(row.unit, "Pcs");
        assert_eq!(row.rate_paise, "10000");
        assert_eq!(row.amount_paise, "100000");
        let invoice = db.get_invoice(&row.invoice_id).unwrap();
        assert!(invoice.imported.is_some());
        assert_eq!(
            invoice.lines[row.position as usize].amount_paise,
            row.amount_paise
        );
    }
    assert_eq!(
        db.item_sales_trace(filter(0, 1)).unwrap().rows,
        page.rows[..1]
    );
    assert!(db.item_sales_trace(filter(0, 1)).unwrap().has_more);
    assert_eq!(
        db.item_sales_trace(filter(1, 1)).unwrap().rows,
        page.rows[1..]
    );
    assert_eq!(db.bootstrap().unwrap(), boot);
    for invoice in documents {
        assert_eq!(db.get_invoice(&invoice.id).unwrap(), invoice);
    }
    assert_eq!(provenance(), before);
    assert_eq!(fs::read(source_path).unwrap(), original_bytes);
    let native = db
        .create_invoice(InvoiceInput {
            idempotency_key: "synthetic-mixed-trace".into(),
            party_id: boot.parties[0].id.clone(),
            invoice_date: "2026-10-15".into(),
            due_date: None,
            notes: "".into(),
            lines: vec![LineInput {
                item_id: boot.items[0].id.clone(),
                packs: "".into(),
                qty: "1".into(),
                rate_paise: "12345".into(),
            }],
            discount: DiscountInput {
                kind: "AMOUNT".into(),
                value: "0".into(),
            },
            received_paise: "0".into(),
            payment_method: "Cash".into(),
            editor_state: None,
        })
        .unwrap();
    let mixed = db.item_sales_trace(filter(0, 25)).unwrap();
    assert_eq!(mixed.rows.len(), 3);
    assert_eq!(mixed.rows[0].invoice_id, native.id);
    assert!(!mixed.rows[0].imported);
    assert_eq!(mixed.rows[1..], page.rows);
    let combined = db
        .item_sales_trace(ItemSalesTraceFilter {
            search: Some(ItemSalesTraceSearch {
                item_name: Some("current master".into()),
                party_name: Some("customer".into()),
                sort: Some(ItemSalesTraceSort::Rate),
                descending: Some(false),
                ..Default::default()
            }),
            limit: 25,
            ..Default::default()
        })
        .unwrap();
    assert_eq!(combined.rows[..2], page.rows);
    assert_eq!(combined.rows[2].invoice_id, native.id);
    for row in &combined.rows[..2] {
        assert_eq!(
            row.item_name,
            db.get_invoice(&row.invoice_id).unwrap().lines[row.position as usize].item_name
        );
    }

    assert_eq!(db.item_sales_trace(filter(1, 2)).unwrap().rows, page.rows);
    assert_eq!(provenance(), before);
    drop(db);
    assert_eq!(
        Backend::open(database)
            .unwrap()
            .item_sales_trace(filter(0, 25))
            .unwrap(),
        mixed
    );
}

fn records() -> Value {
    json!({
        "settings":{"shopName":"Unified Synthetic Wholesale","address":"Fictional Road","phone":"","prefix":"INV-","invNo":1001,"cloudApiKey":"EXCLUDE-SYNTHETIC-SECRET","deletePin":"EXCLUDE-SYNTHETIC-PIN"},
        "parties":[{"id":"p1","name":"Synthetic Customer","address":"Fictional customer address","phone":"","openingBal":0}],
        "items":[{"id":"master1","name":"Current synthetic master","unit":"Pcs","saleRate":100}],
        // Purchases and retail deliberately absent: a legitimate private-v1 export.
        "invoices":[
            {"id":"sale1","invoiceNo":"XL/2026-27/000001","date":"2026-09-01","due":"2026-09-30","partyId":"p1","partyName":"Saved Synthetic Customer","subtotal":1000,"discount":0,"taxPct":0,"taxAmt":0,"total":1000,"paid":400,"balance":600,"paymentType":"Credit","dispatchStatus":"dispatched","notes":"Saved historical note","createdAt":"2026-09-01T12:00:00Z","items":[{"id":"line1","itemId":"removed-item","name":"Saved removed item","unit":"Pcs","colour":"Saved brand","packType":"Carton","packCount":2,"quantityMode":"packs","qtyPerPack":5,"qty":10,"rate":100,"amt":1000}],"payments":[{"id":"cash1","date":"2026-09-10","amt":300,"mode":"Cheque","note":"Saved historical receipt"},{"id":"discount1","date":"2026-09-11","amt":100,"mode":"Discount","note":"Settlement discount"}]},
            {"id":"manual","invoiceNo":"OLD-MANUAL-2","date":"2026-09-02","partyId":"p1","partyName":"Synthetic Customer","subtotal":400,"discount":0,"taxAmt":0,"total":400,"paid":0,"balance":400,"paymentType":"Credit","dispatchStatus":"pending","isManual":true,"items":[],"payments":[]},
            {"id":"cancelled","invoiceNo":"OLD-CANCELLED","date":"2026-09-03","partyId":"p1","partyName":"Synthetic Customer","subtotal":200,"discount":0,"taxAmt":0,"total":200,"paid":50,"balance":150,"status":"cancelled","dispatchStatus":"cancelled","cancelledAt":"2026-09-15T12:00:00Z","isManual":true,"items":[],"payments":[{"id":"cancelled-cash","date":"2026-09-04","amt":50,"mode":"Cash","note":"Before cancellation"}]}
        ],
        "invoice_recycle":[{"id":"recycled","deletedAt":"2026-09-20T12:00:00Z","invoice":{"id":"recycled","invoiceNo":"OLD-RECYCLED","date":"2026-09-05","partyId":"p1","partyName":"Synthetic Customer","subtotal":300,"discount":0,"taxAmt":0,"total":300,"paid":0,"balance":300,"isManual":true,"items":[],"payments":[]}}],
        "audit":[{"id":"audit-payment","type":"payment","entity":"party","entityId":"p1","label":"Synthetic supporting audit","details":"Paid: 300.00, Discount: 100.00","date":"2026-09-11"}]
    })
}

fn encode(records: &Value) -> Vec<u8> {
    let rows: Vec<_> = records.as_object().unwrap().iter().map(|(key, value)| {
        json!({"key":format!("shop4_{key}"),"value":serde_json::to_string(value).unwrap()})
    }).collect();
    let payload = json!({"records":rows});
    // Construct the source encoder's property order, independently of the reader.
    let signed = format!("{{\"format\":\"xl-billing-private\",\"version\":1,\"createdAt\":\"2026-10-10T12:00:00.000Z\",\"payload\":{}}}", serde_json::to_string(&payload).unwrap());
    let checksum = format!("{:x}", Sha256::digest(signed.as_bytes()));
    serde_json::to_vec(&json!({"format":"xl-billing-private","version":1,"createdAt":"2026-10-10T12:00:00.000Z","payload":payload,"checksum":{"algorithm":"SHA-256","value":checksum}})).unwrap()
}

fn preview_input(path: &Path) -> LegacyPreviewInput {
    LegacyPreviewInput {
        independent_openings_approved: false,
        source_path: path.to_str().unwrap().into(),
        cutoff_date: CUTOFF.into(),
        party_mappings: BTreeMap::new(),
    }
}

fn import_input(path: &Path, parent: &Path, p: &LegacyImportPreview) -> LegacyImportInput {
    LegacyImportInput {
        independent_openings_approved: false,
        source_path: path.to_str().unwrap().into(),
        cutoff_date: CUTOFF.into(),
        source_sha256: p.source_sha256.clone(),
        destination_parent: parent.to_str().unwrap().into(),
        confirmation: "IMPORT INTO NEW PROFILE".into(),
        synthetic_only: true,
        party_mappings: p.party_mappings.clone(),
    }
}

fn imported(root: &Path) -> (Backend, LegacyImportResult, PathBuf) {
    imported_records(root, &records())
}

fn imported_records(root: &Path, records: &Value) -> (Backend, LegacyImportResult, PathBuf) {
    let source = root.join("synthetic-source.json");
    fs::write(&source, encode(records)).unwrap();
    let original = Backend::open(":memory:").unwrap();
    let p = original
        .preview_legacy_import(preview_input(&source))
        .unwrap();
    assert!(
        p.errors.is_empty(),
        "Unexpected fixture blockers: {:?}",
        p.errors
    );
    let result = original
        .import_legacy(import_input(&source, root, &p))
        .unwrap();
    let database = Path::new(&result.directory).join(DATABASE);
    (Backend::open(database).unwrap(), result, source)
}

fn invoice(db: &Backend, number: &str) -> Invoice {
    let boot = db.bootstrap().unwrap();
    let row = boot
        .invoices
        .iter()
        .find(|i| i.invoice_number == number)
        .unwrap();
    db.get_invoice(&row.id).unwrap()
}

fn list_filter() -> ListFilter {
    ListFilter {
        party_id: None,
        from_date: None,
        to_date: None,
        offset: 0,
        limit: 200,
    }
}

fn report_filter(kind: &str) -> ReportFilter {
    ReportFilter {
        kind: kind.into(),
        party_id: None,
        from_date: None,
        to_date: None,
        as_of_date: CUTOFF.into(),
        offset: 0,
        limit: 200,
    }
}

fn payment_input(
    key: &str,
    party: &str,
    allocations: &[(&str, &str)],
    amount: &str,
) -> PaymentInput {
    PaymentInput {
        idempotency_key: key.into(),
        party_id: party.into(),
        payment_date: CUTOFF.into(),
        amount_paise: amount.into(),
        method: "UPI".into(),
        reference: "Synthetic receipt".into(),
        notes: "".into(),
        allocations: allocations
            .iter()
            .map(|(id, amount)| PaymentAllocation {
                invoice_id: (*id).into(),
                amount_paise: (*amount).into(),
            })
            .collect(),
        opening_allocations: vec![],
    }
}

#[test]
fn regular_sales_preserve_snapshots_and_cash_is_distinct_from_settlement_discount() {
    let root = tempfile::tempdir().unwrap();
    let (db, result, source) = imported(root.path());
    assert_eq!(result.invoice_count, 4);
    assert_eq!(result.payment_count, 2);
    assert_eq!(result.opening_total_paise, "0");
    let boot = db.bootstrap().unwrap();
    assert_eq!(boot.invoices.len(), 4);
    assert!(boot.invoices.iter().all(|i| i.imported));
    assert_eq!(boot.parties[0].outstanding_paise, "100000");
    assert!(db.list_opening_receivables(None).unwrap().is_empty());
    let saved = invoice(&db, "XL/2026-27/000001");
    assert_eq!(saved.invoice_date, "2026-09-01");
    assert_eq!(saved.due_date.as_deref(), Some("2026-09-30"));
    assert_eq!(saved.party_name, "Saved Synthetic Customer");
    assert_eq!(saved.notes, "Saved historical note");
    assert_eq!(saved.total_paise, "100000");
    assert_eq!(saved.received_paise, "30000");
    assert_eq!(saved.balance_paise, "60000");
    assert_eq!(saved.lines[0].item_name, "Saved removed item");
    assert_eq!(saved.lines[0].brand, "Saved brand");
    assert_eq!(saved.lines[0].packing, "Carton");
    assert_eq!(saved.lines[0].packs, "2");
    assert_eq!(saved.lines[0].qty, "5");
    assert_eq!(saved.lines[0].final_qty, "10");
    assert_eq!(saved.lines[0].amount_paise, "100000");
    let info = saved.imported.as_ref().unwrap();
    assert_eq!(info.source_id, "sale1");
    assert_eq!(info.source_version, "xl-billing-private/v1");
    assert_eq!(info.batch_id, result.batch_id);
    assert_eq!(info.settlement_discount_paise, "10000");
    assert_eq!(info.payment_terms, "Credit");
    assert_eq!(info.dispatch_status, "dispatched");
    assert_eq!(info.unresolved_item_lines, vec![1]);
    assert!(invoice(&db, "OLD-MANUAL-2").lines.is_empty());
    assert_eq!(boot.items.len(), 1, "Missing Item must not invent a master");
    let ledger = db.list_payments(list_filter()).unwrap();
    assert_eq!(
        ledger.total_rows, 2,
        "Audit and discount must not duplicate cash"
    );
    assert_eq!(ledger.active_total_paise, "35000");
    assert!(ledger.rows.iter().all(|p| p.imported));
    let cash = ledger
        .rows
        .iter()
        .find(|p| p.amount_paise == "30000")
        .unwrap();
    assert_eq!(cash.payment_date, "2026-09-10");
    assert_eq!(cash.source_mode.as_deref(), Some("Cheque"));
    assert_eq!(cash.notes, "Saved historical receipt");
    assert_eq!(cash.allocations[0].invoice_id, saved.id);
    assert_eq!(fs::read(source).unwrap(), encode(&records()));
    let archive = db
        .legacy_archive(LegacyArchiveFilter {
            search: "".into(),
            collection: None,
            offset: 0,
            limit: 200,
        })
        .unwrap();
    let safe = serde_json::to_string(&archive).unwrap();
    assert!(!safe.contains("EXCLUDE-SYNTHETIC"));
}

#[test]
fn new_receipts_allocate_to_imported_invoices_and_reverse_without_rewriting_history() {
    let root = tempfile::tempdir().unwrap();
    let (db, _, _) = imported(root.path());
    let first = invoice(&db, "XL/2026-27/000001");
    let second = invoice(&db, "OLD-MANUAL-2");
    let history = db.list_payments(list_filter()).unwrap();
    let partial = payment_input("partial", &first.party_id, &[(&first.id, "10000")], "10000");
    let receipt = db.create_payment(partial.clone()).unwrap();
    assert_eq!(db.create_payment(partial.clone()).unwrap().id, receipt.id);
    assert!(!receipt.imported);
    assert_eq!(invoice(&db, "XL/2026-27/000001").balance_paise, "50000");
    let mut changed = partial;
    changed.notes = "Changed successful request".into();
    assert!(db.create_payment(changed).is_err());
    let multiple = db
        .create_payment(payment_input(
            "multiple",
            &first.party_id,
            &[(&first.id, "20000"), (&second.id, "15000")],
            "35000",
        ))
        .unwrap();
    assert_eq!(multiple.allocations.len(), 2);
    assert_eq!(invoice(&db, "XL/2026-27/000001").balance_paise, "30000");
    assert_eq!(invoice(&db, "OLD-MANUAL-2").balance_paise, "25000");
    assert_eq!(
        db.bootstrap().unwrap().parties[0].outstanding_paise,
        "55000"
    );
    let reverse = ReversePaymentInput {
        payment_id: multiple.id.clone(),
        idempotency_key: "reverse-multiple".into(),
        reason: "Synthetic reversal".into(),
    };
    assert_eq!(
        db.reverse_payment(reverse.clone()).unwrap().status,
        "REVERSED"
    );
    assert_eq!(db.reverse_payment(reverse).unwrap().id, multiple.id);
    assert_eq!(invoice(&db, "XL/2026-27/000001").balance_paise, "50000");
    assert_eq!(invoice(&db, "OLD-MANUAL-2").balance_paise, "40000");
    assert_eq!(
        db.bootstrap().unwrap().parties[0].outstanding_paise,
        "90000"
    );
    let final_history = db.list_payments(list_filter()).unwrap();
    for original in history.rows {
        assert_eq!(
            final_history.rows.iter().find(|p| p.id == original.id),
            Some(&original)
        );
        assert!(db
            .reverse_payment(ReversePaymentInput {
                payment_id: original.id,
                idempotency_key: "forbidden-import-reversal".into(),
                reason: "Must use a reviewed source correction".into()
            })
            .is_err());
    }
    assert!(db
        .cancel_invoice(CancelInvoiceInput {
            invoice_id: first.id.clone(),
            expected_revision: first.revision,
            idempotency_key: "forbidden-import-cancel".into(),
            reason: "Synthetic safeguard".into()
        })
        .is_err());
    let before = db.list_payments(list_filter()).unwrap();
    assert!(db
        .create_payment(payment_input(
            "excess",
            &first.party_id,
            &[(&first.id, "50001")],
            "50001"
        ))
        .is_err());
    assert_eq!(db.list_payments(list_filter()).unwrap(), before);
}

#[test]
fn original_dates_cancellation_and_non_cash_adjustments_reconcile_regular_reports() {
    let root = tempfile::tempdir().unwrap();
    let (db, _, _) = imported(root.path());
    let sales = db.financial_report(report_filter("SALES")).unwrap();
    assert_eq!(sales.total_rows, 2);
    assert_eq!(sales.debit_paise, "140000");
    assert!(sales.rows.iter().all(|r| r.date.starts_with("2026-09")));
    assert!(sales
        .rows
        .iter()
        .all(|r| r.reference != "OLD-CANCELLED" && r.reference != "OLD-RECYCLED"));
    let receivables = db.financial_report(report_filter("RECEIVABLES")).unwrap();
    assert_eq!(receivables.balance_paise, "100000");
    let statement = db.financial_report(report_filter("STATEMENT")).unwrap();
    assert_eq!(statement.closing_balance_paise, "100000");
    assert_eq!(
        statement
            .rows
            .iter()
            .filter(|r| r.kind == "RECEIPT")
            .count(),
        2
    );
    assert_eq!(
        statement
            .rows
            .iter()
            .find(|r| r.kind == "NON_CASH_DISCOUNT")
            .unwrap()
            .credit_paise,
        "10000"
    );
    assert_eq!(
        statement
            .rows
            .iter()
            .filter(|r| r.kind == "SOURCE_CANCELLED_OR_DELETED")
            .count(),
        2
    );
    let mut dated = report_filter("SALES");
    dated.from_date = Some("2026-10-01".into());
    assert_eq!(db.financial_report(dated).unwrap().total_rows, 0);
    let cancelled = invoice(&db, "OLD-CANCELLED");
    assert_eq!(cancelled.status, "CANCELLED");
    assert_eq!(cancelled.received_paise, "5000");
    assert_eq!(cancelled.balance_paise, "0");
    let recycled = invoice(&db, "OLD-RECYCLED");
    assert_eq!(recycled.imported.unwrap().source_state, "deleted");
    assert_eq!(recycled.balance_paise, "0");
    // As-of before cancellation, its original sale and debt were still active.
    let mut before = report_filter("SALES");
    before.as_of_date = "2026-09-12".into();
    assert_eq!(db.financial_report(before).unwrap().debit_paise, "190000");
}

#[test]
fn old_and_new_invoices_share_history_with_unique_numbering_and_date_filters() {
    let root = tempfile::tempdir().unwrap();
    let (db, _, _) = imported(root.path());
    let boot = db.bootstrap().unwrap();
    let current = db
        .create_invoice(InvoiceInput {
            idempotency_key: "new-after-unified-import".into(),
            party_id: boot.parties[0].id.clone(),
            invoice_date: CUTOFF.into(),
            due_date: None,
            notes: "New synthetic invoice".into(),
            lines: vec![LineInput {
                item_id: boot.items[0].id.clone(),
                packs: "".into(),
                qty: "1".into(),
                rate_paise: "1000".into(),
            }],
            discount: DiscountInput {
                kind: "AMOUNT".into(),
                value: "0".into(),
            },
            received_paise: "0".into(),
            payment_method: "Cash".into(),
            editor_state: None,
        })
        .unwrap();
    assert_eq!(current.invoice_number, "XL/2026-27/000002");
    assert!(current.imported.is_none());
    let boot = db.bootstrap().unwrap();
    assert_eq!(boot.invoices.len(), 5);
    assert_eq!(boot.invoices.iter().filter(|i| i.imported).count(), 4);
    let mut september = report_filter("SALES");
    september.from_date = Some("2026-09-01".into());
    september.to_date = Some("2026-09-30".into());
    assert_eq!(
        db.financial_report(september).unwrap().debit_paise,
        "140000"
    );
    let mut october = report_filter("SALES");
    october.from_date = Some("2026-10-01".into());
    assert_eq!(db.financial_report(october).unwrap().debit_paise, "1000");
    let mut page = report_filter("SALES");
    page.limit = 1;
    page.offset = 1;
    let paged = db.financial_report(page).unwrap();
    assert_eq!(paged.total_rows, 3);
    assert_eq!(paged.rows.len(), 1);
    assert_eq!(paged.debit_paise, "141000");
}

#[test]
fn unresolved_party_requires_explicit_mapping_and_independent_opening_requires_approval() {
    let root = tempfile::tempdir().unwrap();
    let source = root.path().join("synthetic-mapping.json");
    let mut rows = records();
    rows["invoices"][0]["partyId"] = json!("removed-party");
    rows["parties"][0]["openingBal"] = json!(50);
    rows["parties"]
        .as_array_mut()
        .unwrap()
        .push(json!({"id":"p2","name":"Saved Synthetic Customer","openingBal":0}));
    fs::write(&source, encode(&rows)).unwrap();
    let original = Backend::open(":memory:").unwrap();
    let before = original.bootstrap().unwrap();
    let mut selection = preview_input(&source);
    let p = original.preview_legacy_import(selection.clone()).unwrap();
    assert!(!p.errors.is_empty());
    assert_eq!(p.party_resolutions[0].mapped_party_source_id, None);
    assert!(original
        .import_legacy(import_input(&source, root.path(), &p))
        .is_err());
    assert_eq!(fs::read_dir(root.path()).unwrap().count(), 1);
    selection.party_mappings.insert("sale1".into(), "p1".into());
    let blocked = original.preview_legacy_import(selection.clone()).unwrap();
    assert!(
        !blocked.errors.is_empty(),
        "Mapping must not approve independent debt"
    );
    selection.independent_openings_approved = true;
    let p = original.preview_legacy_import(selection).unwrap();
    assert!(p.errors.is_empty(), "{:?}", p.errors);
    assert_eq!(p.opening_total_paise, "5000");
    assert_eq!(p.invoice_outstanding_paise, "100000");
    let mut request = import_input(&source, root.path(), &p);
    request.independent_openings_approved = true;
    let result = original.import_legacy(request).unwrap();
    let db = Backend::open(Path::new(&result.directory).join(DATABASE)).unwrap();
    let boot = db.bootstrap().unwrap();
    assert_eq!(
        boot.parties
            .iter()
            .find(|p| p.name == "Synthetic Customer")
            .unwrap()
            .outstanding_paise,
        "105000"
    );
    assert_eq!(
        boot.parties
            .iter()
            .find(|p| p.name == "Saved Synthetic Customer")
            .unwrap()
            .outstanding_paise,
        "0"
    );
    assert_eq!(
        db.list_opening_receivables(None).unwrap()[0].amount_paise,
        "5000"
    );
    assert_eq!(original.bootstrap().unwrap(), before);
}

#[test]
fn unsafe_source_history_is_blocked_without_posting_partial_records() {
    let mutations: Vec<(&str, Value)> = vec![
        ("missing embedded evidence", {
            let mut r = records();
            r["invoices"][0]["payments"] = json!([]);
            r
        }),
        ("payment exceeds total", {
            let mut r = records();
            r["invoices"][0]["payments"][0]["amt"] = json!(1001);
            r["invoices"][0]["paid"] = json!(1101);
            r["invoices"][0]["balance"] = json!(0);
            r
        }),
        ("payment predates invoice", {
            let mut r = records();
            r["invoices"][0]["payments"][0]["date"] = json!("2026-08-01");
            r
        }),
        ("duplicate receipt identity", {
            let mut r = records();
            r["invoices"][2]["payments"][0]["id"] = json!("cash1");
            r
        }),
        ("material fractional paise", {
            let mut r = records();
            r["invoices"][0]["total"] = json!(1000.001);
            r
        }),
        ("active recycled source conflict", {
            let mut r = records();
            r["invoice_recycle"][0]["id"] = json!("sale1");
            r["invoice_recycle"][0]["invoice"] = r["invoices"][0].clone();
            r
        }),
    ];
    for (label, rows) in mutations {
        let root = tempfile::tempdir().unwrap();
        let source = root.path().join("synthetic-invalid.json");
        fs::write(&source, encode(&rows)).unwrap();
        let original = Backend::open(":memory:").unwrap();
        let before = original.bootstrap().unwrap();
        let preview = original.preview_legacy_import(preview_input(&source));
        if let Ok(p) = preview {
            assert!(!p.errors.is_empty(), "{label}");
            assert!(
                original
                    .import_legacy(import_input(&source, root.path(), &p))
                    .is_err(),
                "{label}"
            );
        }
        assert_eq!(original.bootstrap().unwrap(), before, "{label}");
        assert_eq!(
            fs::read_dir(root.path()).unwrap().count(),
            1,
            "{label}: no published or staging profile"
        );
    }
}

#[test]
fn reimport_restart_verified_backup_and_isolated_restore_preserve_authority() {
    let root = tempfile::tempdir().unwrap();
    let (db, result, source) = imported(root.path());
    let original = Backend::open(":memory:").unwrap();
    let p = original
        .preview_legacy_import(preview_input(&source))
        .unwrap();
    assert_eq!(
        original
            .import_legacy(import_input(&source, root.path(), &p))
            .unwrap()
            .batch_id,
        result.batch_id
    );
    let saved = invoice(&db, "XL/2026-27/000001");
    let boot = db.bootstrap().unwrap();
    let ledger = db.list_payments(list_filter()).unwrap();
    let initial = Path::new(&result.directory).join("initial-backup");
    db.create_backup(initial.to_str().unwrap().into()).unwrap();
    let restore = root.path().join("isolated-restored");
    let restored = db
        .restore_backup(
            initial.to_str().unwrap().into(),
            restore.to_str().unwrap().into(),
            "RESTORE TO NEW TEST PROFILE".into(),
        )
        .unwrap();
    assert_eq!(
        restored.profile_argument.as_deref(),
        Some("--imported-profile")
    );
    drop(db);
    for path in [
        Path::new(&result.directory).join(DATABASE),
        restore.join(DATABASE),
    ] {
        let reopened = Backend::open(&path).unwrap();
        assert_eq!(reopened.bootstrap().unwrap(), boot);
        assert_eq!(reopened.get_invoice(&saved.id).unwrap(), saved);
        assert_eq!(reopened.list_payments(list_filter()).unwrap(), ledger);
        assert_eq!(
            reopened
                .financial_report(report_filter("STATEMENT"))
                .unwrap()
                .closing_balance_paise,
            "100000"
        );
        assert_eq!(reopened.health().unwrap().integrity, "ok");
        let connection = Connection::open(path).unwrap();
        assert_eq!(
            connection
                .query_row("SELECT count(*) FROM import_batches", [], |r| r
                    .get::<_, i64>(0))
                .unwrap(),
            1
        );
        assert_eq!(
            connection
                .query_row("SELECT count(*) FROM invoices", [], |r| r.get::<_, i64>(0))
                .unwrap(),
            4
        );
        assert_eq!(
            connection
                .query_row("SELECT count(*) FROM payments", [], |r| r.get::<_, i64>(0))
                .unwrap(),
            2
        );
    }
}

#[test]
fn unsupported_source_gross_range_is_blocked_before_profile_creation() {
    let root = tempfile::tempdir().unwrap();
    let source = root.path().join("synthetic-overflow.json");
    let mut rows = records();
    // Net totals fit i64, but this source's gross-before-discount basis does not.
    // Both the supported range and failure are visible during preview.
    rows["invoice_recycle"] = json!([]);
    rows["invoices"] = json!([
        {"id":"first","invoiceNo":"SAFE-FIRST","date":"2026-09-01","partyId":"p1","subtotal":1,"total":1,"paid":0,"balance":1,"items":[],"payments":[],"isManual":true},
        {"id":"huge","invoiceNo":"OVERFLOW-SECOND","date":"2026-09-02","partyId":"p1","subtotal":"92233720368547757.07","discount":200,"taxAmt":200,"total":"92233720368547757.07","paid":0,"balance":"92233720368547757.07","items":[],"payments":[],"isManual":true}
    ]);
    fs::write(&source, encode(&rows)).unwrap();
    let original = Backend::open(":memory:").unwrap();
    let p = original
        .preview_legacy_import(preview_input(&source))
        .unwrap();
    assert!(
        p.errors.iter().any(|e| e.contains("gross")),
        "{:?}",
        p.errors
    );
    assert!(original
        .import_legacy(import_input(&source, root.path(), &p))
        .is_err());
    assert_eq!(
        fs::read_dir(root.path()).unwrap().count(),
        1,
        "No partial profile may be published for rejected source amounts"
    );
    assert!(original.bootstrap().unwrap().business.is_none());
}

#[test]
fn invoice_level_discount_and_saved_tax_do_not_become_cash_or_recompute_final_qty() {
    let root = tempfile::tempdir().unwrap();
    let source = root.path().join("synthetic-tax-snapshot.json");
    let mut rows = records();
    let mut sale = rows["invoices"][0].clone();
    sale["discount"] = json!(100);
    sale["taxPct"] = json!(5);
    sale["taxAmt"] = json!(45);
    sale["total"] = json!(945);
    sale["paid"] = json!(0);
    sale["balance"] = json!(945);
    sale["payments"] = json!([]);
    // Older saved rows already hold final Qty; the packing count is informative.
    sale["items"][0]
        .as_object_mut()
        .unwrap()
        .remove("quantityMode");
    sale["items"][0]
        .as_object_mut()
        .unwrap()
        .remove("qtyPerPack");
    rows["invoices"] = json!([sale]);
    rows["invoice_recycle"] = json!([]);
    fs::write(&source, encode(&rows)).unwrap();
    let original = Backend::open(":memory:").unwrap();
    let preview = original
        .preview_legacy_import(preview_input(&source))
        .unwrap();
    assert!(preview.errors.is_empty(), "{:?}", preview.errors);
    let result = original
        .import_legacy(import_input(&source, root.path(), &preview))
        .unwrap();
    let db = Backend::open(Path::new(&result.directory).join(DATABASE)).unwrap();
    let saved = invoice(&db, "XL/2026-27/000001");
    assert_eq!(saved.subtotal_paise, "100000");
    assert_eq!(saved.discount_paise, "10000");
    assert_eq!(saved.imported.unwrap().tax_paise, "4500");
    assert_eq!(saved.total_paise, "94500");
    assert_eq!(saved.balance_paise, "94500");
    assert_eq!(saved.lines[0].qty, "10");
    assert_eq!(saved.lines[0].final_qty, "10");
    assert_eq!(saved.lines[0].amount_paise, "100000");
    assert!(db.list_payments(list_filter()).unwrap().rows.is_empty());
    assert_eq!(
        db.bootstrap().unwrap().parties[0].outstanding_paise,
        "94500"
    );
}

fn opening_record_bytes(connection: &Connection) -> BTreeMap<String, Vec<String>> {
    let mut result = BTreeMap::new();
    for table in [
        "businesses",
        "parties",
        "import_batches",
        "legacy_archive",
        "legacy_source_links",
        "opening_receivables",
        "opening_versions",
        "opening_operations",
        "opening_allocations",
        "payments",
        "audit_events",
    ] {
        // Schema 6 adds an origin column; compare every original field byte for
        // byte, and assert the added origin separately below.
        // Schema 12 adds parties.party_type; it is asserted separately below.
        let projection = if table == "opening_receivables" {
            "id,business_id,party_id,batch_id,cutoff_date,source_references"
        } else if table == "parties" {
            "id,business_id,name,phone,address,opening_balance_paise,is_active,created_at,updated_at,city"
        } else {
            "*"
        };
        let mut statement = connection
            .prepare(&format!("SELECT {projection} FROM {table} ORDER BY rowid"))
            .unwrap();
        let columns = statement.column_count();
        let rows = statement
            .query_map([], |r| {
                (0..columns)
                    .map(|i| r.get_ref(i).map(|v| format!("{v:?}")))
                    .collect::<Result<Vec<_>, _>>()
                    .map(|fields| fields.join("|"))
            })
            .unwrap()
            .collect::<Result<Vec<_>, _>>()
            .unwrap();
        result.insert(table.to_string(), rows);
    }
    result
}

#[test]
fn schema_four_opening_history_upgrades_without_conversion_or_record_mutation() {
    let root = tempfile::tempdir().unwrap();
    let path = root.path().join(DATABASE);
    let connection = Connection::open(&path).unwrap();
    connection.execute_batch("PRAGMA foreign_keys=ON; CREATE TABLE schema_migrations(version INTEGER PRIMARY KEY,checksum TEXT NOT NULL,applied_at TEXT NOT NULL);").unwrap();
    for (version, sql) in [
        (1, include_str!("../migrations/0001_core.sql")),
        (2, include_str!("../migrations/0002_finance.sql")),
        (3, include_str!("../migrations/0003_party_city.sql")),
        (4, include_str!("../migrations/0004_legacy_openings.sql")),
    ] {
        connection.execute_batch(sql).unwrap();
        connection
            .execute(
                "INSERT INTO schema_migrations VALUES(?1,?2,'2026-10-10')",
                rusqlite::params![version, format!("{:x}", Sha256::digest(sql.as_bytes()))],
            )
            .unwrap();
    }
    connection.execute_batch("
        INSERT INTO businesses(id,name,created_at,updated_at) VALUES('b','Synthetic Schema Four Opening','2026-09-01','2026-09-01');
        INSERT INTO parties(id,business_id,name,created_at,updated_at) VALUES('p','b','Synthetic Existing Opening Party','2026-09-01','2026-09-01');
        INSERT INTO import_batches VALUES('batch','b','aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa','2026-10-10T12:00:00Z','2026-10-10',1,'{\"oldModel\":\"archive plus invoice debt opening\"}','2026-10-10T12:00:00Z');
        INSERT INTO legacy_archive VALUES('archive','batch','invoices','old-source','OLD-ARCHIVED','2026-09-01','Synthetic Existing Opening Party','active',100000,0,'{\"id\":\"old-source\",\"saved\":\"must remain byte identical\"}');
        INSERT INTO legacy_source_links VALUES('batch','parties','old-party','p');
        INSERT INTO opening_receivables VALUES('opening','b','p','batch','2026-10-10','[\"old-source\"]');
        INSERT INTO opening_versions VALUES('opening',1,100000,'2026-10-10','Original verified synthetic invoice debt','2026-10-10T12:00:00Z');
        INSERT INTO payments(id,business_id,party_id,payment_date,amount_paise,method,status,idempotency_key,created_at,reference,notes,request_hash) VALUES('receipt','b','p','2026-10-10',25000,'Cash','ACTIVE','old-opening-receipt','2026-10-10T12:00:00Z','Synthetic old receipt','Preserve allocation','old-hash');
        INSERT INTO opening_allocations VALUES('allocation','receipt','opening',25000);
        INSERT INTO opening_versions VALUES('opening',2,120000,'2026-10-10','Prior owner-verified correction','2026-10-10T13:00:00Z');
        INSERT INTO opening_operations VALUES('old-correction','old-request-hash','opening','{\"revision\":2,\"amountPaise\":\"120000\"}');
        INSERT INTO audit_events(id,business_id,entity_type,entity_id,action,after_json,created_at) VALUES('audit','b','opening_receivable','opening','CORRECTED','{\"revision\":2}','2026-10-10T13:00:00Z');
    ").unwrap();
    xl_billing_core::infrastructure::sqlite::validate_database_version(&connection, 4).unwrap();
    let before = opening_record_bytes(&connection);
    drop(connection);
    let db = Backend::open(&path).unwrap();
    assert_eq!(
        db.health().unwrap().schema_version,
        xl_billing_core::infrastructure::sqlite::SCHEMA_VERSION
    );
    assert_eq!(
        db.bootstrap().unwrap().parties[0].outstanding_paise,
        "95000"
    );
    assert!(
        db.bootstrap().unwrap().invoices.is_empty(),
        "Schema upgrade must not silently convert archived invoice debt"
    );
    let opening = db.list_opening_receivables(None).unwrap().remove(0);
    assert_eq!(opening.source, "LEGACY");
    assert_eq!(opening.batch_id.as_deref(), Some("batch"));
    assert_eq!(opening.revision, 2);
    assert_eq!(opening.amount_paise, "120000");
    assert_eq!(opening.paid_paise, "25000");
    let connection = Connection::open(&path).unwrap();
    assert_eq!(opening_record_bytes(&connection), before);
    assert_eq!(
        connection
            .query_row("SELECT party_type FROM parties WHERE id='p'", [], |r| {
                r.get::<_, String>(0)
            })
            .unwrap(),
        "CUSTOMER"
    );
    assert_eq!(
        connection
            .query_row("SELECT count(*) FROM imported_invoice_snapshots", [], |r| r
                .get::<_, i64>(0))
            .unwrap(),
        0
    );
    assert_eq!(
        connection
            .query_row("SELECT count(*) FROM imported_payment_sources", [], |r| r
                .get::<_, i64>(
                0
            ))
            .unwrap(),
        0
    );
}

#[test]
fn source_number_reservation_uses_reference_year_and_case_without_renaming() {
    let root = tempfile::tempdir().unwrap();
    let source = root.path().join("synthetic-reference-year.json");
    let mut rows = records();
    rows["invoices"][0]["invoiceNo"] = json!("xl/2027-28/000007");
    fs::write(&source, encode(&rows)).unwrap();
    let original = Backend::open(":memory:").unwrap();
    let checked = original
        .preview_legacy_import(preview_input(&source))
        .unwrap();
    assert!(checked.errors.is_empty(), "{:?}", checked.errors);
    let result = original
        .import_legacy(import_input(&source, root.path(), &checked))
        .unwrap();
    let db = Backend::open(Path::new(&result.directory).join(DATABASE)).unwrap();
    let before = invoice(&db, "xl/2027-28/000007");
    assert_eq!(before.invoice_date, "2026-09-01");
    let boot = db.bootstrap().unwrap();
    let native = db
        .create_invoice(InvoiceInput {
            idempotency_key: "new-reference-year".into(),
            party_id: boot.parties[0].id.clone(),
            invoice_date: "2027-05-01".into(),
            due_date: None,
            notes: String::new(),
            lines: vec![LineInput {
                item_id: boot.items[0].id.clone(),
                packs: String::new(),
                qty: "1".into(),
                rate_paise: "1000".into(),
            }],
            discount: DiscountInput {
                kind: "AMOUNT".into(),
                value: "0".into(),
            },
            received_paise: "0".into(),
            payment_method: "Cash".into(),
            editor_state: None,
        })
        .unwrap();
    assert_eq!(native.invoice_number, "XL/2027-28/000008");
    assert_eq!(db.get_invoice(&before.id).unwrap(), before);
}

#[test]
fn verified_item_identity_contributes_historical_last_rate_without_inventing_masters() {
    let root = tempfile::tempdir().unwrap();
    let source = root.path().join("synthetic-last-rate.json");
    let mut rows = records();
    rows["invoices"][0]["items"][0]["itemId"] = json!("master1");
    fs::write(&source, encode(&rows)).unwrap();
    let original = Backend::open(":memory:").unwrap();
    let checked = original
        .preview_legacy_import(preview_input(&source))
        .unwrap();
    let result = original
        .import_legacy(import_input(&source, root.path(), &checked))
        .unwrap();
    let db = Backend::open(Path::new(&result.directory).join(DATABASE)).unwrap();
    let boot = db.bootstrap().unwrap();
    assert_eq!(
        db.last_rate(&boot.parties[0].id, &boot.items[0].id)
            .unwrap()
            .as_deref(),
        Some("10000")
    );
    assert_eq!(
        db.last_rate(&boot.parties[0].id, "removed-item").unwrap(),
        None
    );
}

#[test]
fn entry_history_uses_verified_import_links_preserves_snapshots_and_current_balances() {
    let root = tempfile::tempdir().unwrap();
    let source = root.path().join("synthetic-entry-history.json");
    let mut rows = records();
    // A verified ID with a deliberately different saved name still matches.
    rows["invoices"][0]["items"][0]["itemId"] = json!("master1");
    // Same name without a verified source ID must never become a recommendation.
    rows["invoices"][0]["items"][0]["name"] = json!("Saved historical name");
    fs::write(&source, encode(&rows)).unwrap();
    let original = Backend::open(":memory:").unwrap();
    let preview = original
        .preview_legacy_import(preview_input(&source))
        .unwrap();
    let result = original
        .import_legacy(import_input(&source, root.path(), &preview))
        .unwrap();
    let db = Backend::open(Path::new(&result.directory).join(DATABASE)).unwrap();
    let boot = db.bootstrap().unwrap();
    let party = &boot.parties[0].id;
    let item = &boot.items[0].id;
    let history = db.party_invoice_history(party).unwrap();
    assert_eq!(history.invoices.len(), 4);
    assert!(history.invoices.iter().all(|row| row.imported));
    let sale = history
        .invoices
        .iter()
        .find(|row| row.invoice_number == "XL/2026-27/000001")
        .unwrap();
    assert_eq!(sale.balance_paise, "60000");
    let rates = db.item_rate_history(party, item).unwrap();
    assert_eq!(rates.len(), 1);
    assert!(rates[0].imported);
    assert_eq!(rates[0].quantity, "10");
    assert_eq!(rates[0].rate_paise, "10000");
    assert!(db
        .item_rate_history(party, "removed-item")
        .unwrap()
        .is_empty());
    let saved = db.get_invoice(&sale.id).unwrap();
    assert_eq!(saved.lines[0].item_name, "Saved historical name");
    // New active history joins imports; cancelled invoices never recommend rates.
    let native = db
        .create_invoice(InvoiceInput {
            idempotency_key: "history-native".into(),
            party_id: party.clone(),
            invoice_date: "2026-10-15".into(),
            due_date: None,
            notes: String::new(),
            lines: vec![LineInput {
                item_id: item.clone(),
                packs: String::new(),
                qty: "1".into(),
                rate_paise: "12345".into(),
            }],
            discount: DiscountInput {
                kind: "AMOUNT".into(),
                value: "0".into(),
            },
            received_paise: "0".into(),
            payment_method: "Cash".into(),
            editor_state: None,
        })
        .unwrap();
    assert_eq!(
        db.item_rate_history(party, item).unwrap()[0].invoice_id,
        native.id
    );
    assert_eq!(
        db.party_invoice_history(party)
            .unwrap()
            .latest_eligible_invoice_id,
        Some(native.id)
    );
    // The original fixture has unresolved lines despite a present Item master.
    let separate = root.path().join("unresolved");
    fs::create_dir(&separate).unwrap();
    let unresolved_source = separate.join("synthetic-name-collision.json");
    let mut unresolved_rows = records();
    unresolved_rows["invoices"][0]["items"][0]["name"] = json!("Current synthetic master");
    fs::write(&unresolved_source, encode(&unresolved_rows)).unwrap();
    let preview = original
        .preview_legacy_import(preview_input(&unresolved_source))
        .unwrap();
    let result = original
        .import_legacy(import_input(&unresolved_source, &separate, &preview))
        .unwrap();
    let unresolved = Backend::open(Path::new(&result.directory).join(DATABASE)).unwrap();
    let boot = unresolved.bootstrap().unwrap();
    assert!(unresolved
        .item_rate_history(&boot.parties[0].id, &boot.items[0].id)
        .unwrap()
        .is_empty());
}

#[test]
fn entry_history_import_timestamp_ties_have_stable_five_record_boundaries() {
    let root = tempfile::tempdir().unwrap();
    let source = root.path().join("synthetic-history-ties.json");
    let mut rows = records();
    let mut invoices = Vec::new();
    for index in 0..8 {
        let mut row = rows["invoices"][0].clone();
        row["id"] = json!(format!("history-tie-{index}"));
        row["invoiceNo"] = json!(format!("SYNTHETIC-TIE-{index}"));
        row["paid"] = json!(0);
        row["balance"] = json!(1000);
        row["payments"] = json!([]);
        row["items"][0]["itemId"] = json!("master1");
        invoices.push(row);
    }
    rows["invoices"] = json!(invoices);
    rows["invoice_recycle"] = json!([]);
    fs::write(&source, encode(&rows)).unwrap();
    let original = Backend::open(":memory:").unwrap();
    let preview = original
        .preview_legacy_import(preview_input(&source))
        .unwrap();
    assert!(preview.errors.is_empty(), "{:?}", preview.errors);
    let result = original
        .import_legacy(import_input(&source, root.path(), &preview))
        .unwrap();
    let path = Path::new(&result.directory).join(DATABASE);
    let db = Backend::open(&path).unwrap();
    let boot = db.bootstrap().unwrap();
    // A batch uses one insertion timestamp; these business dates are also equal.
    assert_eq!(
        Connection::open(&path)
            .unwrap()
            .query_row(
                "SELECT count(DISTINCT created_at) FROM invoices",
                [],
                |row| row.get::<_, i64>(0)
            )
            .unwrap(),
        1
    );
    let mut ids: Vec<_> = boot.invoices.iter().map(|row| row.id.clone()).collect();
    ids.sort_by(|a, b| b.cmp(a));
    let history = db.party_invoice_history(&boot.parties[0].id).unwrap();
    let rates = db
        .item_rate_history(&boot.parties[0].id, &boot.items[0].id)
        .unwrap();
    assert_eq!(
        history
            .invoices
            .iter()
            .map(|row| row.id.clone())
            .collect::<Vec<_>>(),
        ids[..5]
    );
    assert_eq!(
        rates
            .iter()
            .map(|row| row.invoice_id.clone())
            .collect::<Vec<_>>(),
        ids[..5]
    );
    drop(db);
    let reopened = Backend::open(&path).unwrap();
    assert_eq!(
        reopened.party_invoice_history(&boot.parties[0].id).unwrap(),
        history
    );
    assert_eq!(
        reopened
            .item_rate_history(&boot.parties[0].id, &boot.items[0].id)
            .unwrap(),
        rates
    );
}

#[test]
fn missing_cancellation_timestamp_never_fabricates_earlier_active_history() {
    let root = tempfile::tempdir().unwrap();
    let source = root.path().join("synthetic-unknown-cancellation.json");
    let mut rows = records();
    rows["invoices"][2]
        .as_object_mut()
        .unwrap()
        .remove("cancelledAt");
    fs::write(&source, encode(&rows)).unwrap();
    let original = Backend::open(":memory:").unwrap();
    let checked = original
        .preview_legacy_import(preview_input(&source))
        .unwrap();
    assert!(checked.errors.is_empty(), "{:?}", checked.errors);
    assert!(checked
        .warnings
        .iter()
        .any(|w| w.contains("cancellation day is unknown")));
    let result = original
        .import_legacy(import_input(&source, root.path(), &checked))
        .unwrap();
    let db = Backend::open(Path::new(&result.directory).join(DATABASE)).unwrap();
    assert_eq!(
        db.financial_report(report_filter("STATEMENT"))
            .unwrap()
            .closing_balance_paise,
        "100000"
    );
    assert_eq!(
        db.financial_report(report_filter("SALES"))
            .unwrap()
            .debit_paise,
        "140000"
    );
    let mut historical = report_filter("SALES");
    historical.as_of_date = "2026-09-12".into();
    assert!(db
        .financial_report(historical)
        .unwrap_err()
        .contains("cancellation date is unknown"));
}

#[test]
fn combined_independent_and_invoice_debt_overflow_blocks_before_publication() {
    let root = tempfile::tempdir().unwrap();
    let source = root.path().join("synthetic-combined-overflow.json");
    let mut rows = records();
    rows["parties"][0]["openingBal"] = json!("92233720368547758.07");
    fs::write(&source, encode(&rows)).unwrap();
    let original = Backend::open(":memory:").unwrap();
    let mut selection = preview_input(&source);
    selection.independent_openings_approved = true;
    let checked = original.preview_legacy_import(selection).unwrap();
    assert!(checked
        .errors
        .iter()
        .any(|e| e.contains("combined invoice and independent debt")));
    let mut request = import_input(&source, root.path(), &checked);
    request.independent_openings_approved = true;
    assert!(original.import_legacy(request).is_err());
    assert_eq!(fs::read_dir(root.path()).unwrap().count(), 1);
}

#[test]
fn dashboard_imported_cash_discount_and_dated_cancellations_match_reports() {
    let root = tempfile::tempdir().unwrap();
    let (db, _, _) = imported_records(root.path(), &records());
    let before = db
        .dashboard(
            DashboardPeriod {
                from_date: "2026-09-01".into(),
                to_date: "2026-09-10".into(),
            },
            None,
        )
        .unwrap()
        .current;
    assert_eq!(before.sales_paise, "190000");
    assert_eq!(before.receipts_paise, "35000");
    assert_eq!(before.non_cash_discounts_paise, "0");
    assert_eq!(before.outstanding_paise, "155000");
    let after = db
        .dashboard(
            DashboardPeriod {
                from_date: "2026-09-01".into(),
                to_date: "2026-09-30".into(),
            },
            None,
        )
        .unwrap()
        .current;
    assert_eq!(after.sales_paise, "140000");
    assert_eq!(after.payments_received_paise, "35000");
    assert_eq!(after.non_cash_discounts_paise, "10000");
    assert_eq!(after.outstanding_paise, "100000");
    assert_eq!(after.invoice_count, 2);
    assert_eq!(
        after
            .series
            .iter()
            .map(|p| p.sales_paise.parse::<i64>().unwrap())
            .sum::<i64>(),
        140000
    );
}

#[test]
fn dashboard_comparison_includes_imported_cash_and_non_cash_at_each_own_end_date() {
    let root = tempfile::tempdir().unwrap();
    let (db, _, _) = imported_records(root.path(), &records());
    let result = db
        .dashboard(
            DashboardPeriod {
                from_date: "2026-09-11".into(),
                to_date: "2026-09-30".into(),
            },
            Some(DashboardPeriod {
                from_date: "2026-09-01".into(),
                to_date: "2026-09-10".into(),
            }),
        )
        .unwrap();
    let baseline = result.comparison.unwrap();
    assert_eq!(result.current.sales_paise, "0");
    assert_eq!(baseline.baseline.sales_paise, "190000");
    assert_eq!(result.current.payments_received_paise, "0");
    assert_eq!(baseline.baseline.payments_received_paise, "35000");
    assert_eq!(result.current.non_cash_discounts_paise, "10000");
    assert_eq!(baseline.baseline.non_cash_discounts_paise, "0");
    assert_eq!(result.current.outstanding_paise, "100000");
    assert_eq!(baseline.baseline.outstanding_paise, "155000");
    assert_eq!(baseline.outstanding_delta_paise, "-55000");
}
