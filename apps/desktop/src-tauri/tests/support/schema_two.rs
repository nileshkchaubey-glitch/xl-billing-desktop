//! Genuine schema-2 databases are constructed from immutable migrations 1/2.
//! Financial rows are generated through Rust services, then projected into that
//! historical schema so stored snapshots/audits are realistic and valid.
use rusqlite::{params, Connection};
use std::{collections::BTreeMap, path::Path};
use xl_billing_core::*;

pub const TABLES: &[&str] = &[
    "businesses",
    "parties",
    "items",
    "invoice_series",
    "invoices",
    "invoice_lines",
    "payments",
    "payment_allocations",
    "invoice_drafts",
    "audit_events",
    "invoice_revisions",
    "invoice_operations",
    "invoice_edit_context",
    "workspace_preferences",
];

pub fn fixture(path: &Path) {
    let source = path.with_extension("seed.sqlite3");
    let backend = Backend::open(&source).unwrap();
    backend
        .save_business(BusinessInput {
            name: "Synthetic Schema Two".into(),
            address: "Fixture address".into(),
            phone: "".into(),
        })
        .unwrap();
    let party = backend
        .create_party(PartyInput {
            party_type: Default::default(),
            creation: None,
            name: "Synthetic Legacy Party".into(),
            city: "".into(),
            address: "Address is not a City".into(),
            phone: "".into(),
        })
        .unwrap();
    let item = backend
        .create_item(ItemInput {
            name: "Synthetic Legacy Item".into(),
            unit: "kg".into(),
            sale_rate_paise: "420".into(),
            qty_precision: 3,
            brand: "".into(),
            packing: "".into(),
        })
        .unwrap();
    let mut input = InvoiceInput {
        idempotency_key: "legacy-invoice-one".into(),
        party_id: party.id.clone(),
        invoice_date: "2026-10-15".into(),
        due_date: Some("2026-10-16".into()),
        notes: "Synthetic migration test".into(),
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
        received_paise: "2500".into(),
        payment_method: "Cash".into(),
        editor_state: None,
    };
    let first = backend.create_invoice(input.clone()).unwrap();
    input.idempotency_key = "legacy-invoice-two".into();
    input.lines[0].qty = "50".into();
    input.received_paise = "0".into();
    let second = backend.create_invoice(input.clone()).unwrap();
    let receipt = backend
        .create_payment(PaymentInput {
            opening_allocations: vec![],
            idempotency_key: "legacy-multi-receipt".into(),
            party_id: party.id,
            payment_date: "2026-10-16".into(),
            amount_paise: "11000".into(),
            method: "UPI".into(),
            reference: "Synthetic reference".into(),
            notes: "Preserve reversal history".into(),
            allocations: vec![
                PaymentAllocation {
                    invoice_id: first.id,
                    amount_paise: "8000".into(),
                },
                PaymentAllocation {
                    invoice_id: second.id,
                    amount_paise: "3000".into(),
                },
            ],
        })
        .unwrap();
    backend
        .reverse_payment(ReversePaymentInput {
            payment_id: receipt.id,
            idempotency_key: "legacy-reverse".into(),
            reason: "Synthetic reversal".into(),
        })
        .unwrap();
    input.idempotency_key = "legacy-invoice-three".into();
    input.lines[0].qty = "25".into();
    let third = backend.create_invoice(input.clone()).unwrap();
    input.idempotency_key = "legacy-amend".into();
    input.lines[0].qty = "30".into();
    backend
        .amend_invoice(AmendInvoiceInput {
            invoice_id: third.id.clone(),
            expected_revision: 1,
            input: input.clone(),
            reason: "Synthetic amendment".into(),
        })
        .unwrap();
    backend
        .cancel_invoice(CancelInvoiceInput {
            invoice_id: third.id,
            expected_revision: 2,
            idempotency_key: "legacy-cancel".into(),
            reason: "Synthetic cancellation".into(),
        })
        .unwrap();
    input.idempotency_key = "legacy-pending-draft".into();
    input.lines[0].qty = "7.125".into();
    input.editor_state = Some(DraftEditorState {
        invoice_date: "2026-10-15".into(),
        due_date: "2026-10-16".into(),
        lines: vec![DraftEditorLine {
            item_id: input.lines[0].item_id.clone(),
            packs: "".into(),
            qty: "7.125".into(),
            rate: "4.20".into(),
        }],
        discount: "0".into(),
        received: "0".into(),
    });
    backend.save_draft(input).unwrap();
    backend
        .save_preferences(WorkspacePreferences {
            sales_column_widths: None,
            print_options: None,
            density: "COMPACT".into(),
            sales_columns: "DETAILED".into(),
            entry_columns: "DETAILS".into(),
        })
        .unwrap();
    drop(backend);
    let historical = Connection::open(path).unwrap();
    historical.execute_batch("CREATE TABLE schema_migrations(version INTEGER PRIMARY KEY, checksum TEXT NOT NULL, applied_at TEXT NOT NULL);").unwrap();
    for (version, migration) in [
        (1, include_str!("../../migrations/0001_core.sql")),
        (2, include_str!("../../migrations/0002_finance.sql")),
    ] {
        historical.execute_batch(migration).unwrap();
        historical
            .execute(
                "INSERT INTO schema_migrations VALUES(?1,?2,'2026-10-16')",
                params![
                    version,
                    xl_billing_core::infrastructure::sqlite::checksum(migration.as_bytes())
                ],
            )
            .unwrap();
    }
    historical
        .execute(
            "ATTACH DATABASE ?1 AS generated",
            [source.to_str().unwrap()],
        )
        .unwrap();
    for table in TABLES {
        let columns = columns(&historical, table);
        // Replay the historical status transition after allocations exist;
        // their immutable insert guard correctly rejects a reversed receipt.
        let selection = if *table == "payments" {
            columns
                .split(',')
                .map(|column| {
                    if column == "status" {
                        "'ACTIVE'"
                    } else {
                        column
                    }
                })
                .collect::<Vec<_>>()
                .join(",")
        } else {
            columns.clone()
        };
        historical
            .execute_batch(&format!(
                "INSERT INTO main.{table} ({columns}) SELECT {selection} FROM generated.{table};"
            ))
            .unwrap();
        if *table == "payment_allocations" {
            historical.execute_batch("UPDATE main.payments SET status='REVERSED' WHERE id IN (SELECT id FROM generated.payments WHERE status='REVERSED');").unwrap();
        }
    }
    historical
        .execute_batch("DETACH DATABASE generated;")
        .unwrap();
    xl_billing_core::infrastructure::sqlite::validate_database_version(&historical, 2).unwrap();
    drop(historical);
    std::fs::remove_file(source).unwrap();
}

fn columns(connection: &Connection, table: &str) -> String {
    connection
        .prepare(&format!(
            // Columns added by later migrations (0003 city, 0012 party_type, 0013 item stock fields,
            // 0017 typed cost).
            "SELECT name FROM pragma_table_info('{table}') WHERE name NOT IN ('city','party_type','purchase_rate_paise','min_stock_milli','typed_cost_paise','typed_cost_at') ORDER BY cid"
        ))
        .unwrap()
        .query_map([], |r| r.get::<_, String>(0))
        .unwrap()
        .collect::<Result<Vec<_>, _>>()
        .unwrap()
        .join(",")
}

pub fn records(path: &Path) -> BTreeMap<String, Vec<Vec<String>>> {
    let connection =
        Connection::open_with_flags(path, rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY).unwrap();
    TABLES
        .iter()
        .map(|table| {
            let fields = columns(&connection, table)
                .split(',')
                .map(|column| format!("quote({column})"))
                .collect::<Vec<_>>()
                .join(",");
            let mut statement = connection
                .prepare(&format!("SELECT {fields} FROM {table} ORDER BY rowid"))
                .unwrap();
            let count = statement.column_count();
            let values = statement
                .query_map([], |row| {
                    (0..count)
                        .map(|index| row.get(index))
                        .collect::<rusqlite::Result<Vec<String>>>()
                })
                .unwrap()
                .collect::<Result<Vec<_>, _>>()
                .unwrap();
            (table.to_string(), values)
        })
        .collect()
}
