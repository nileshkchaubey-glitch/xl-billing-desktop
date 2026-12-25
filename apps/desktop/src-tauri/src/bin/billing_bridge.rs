//! Test driver only: JSON lines on stdio, no network server, no production UI fallback.
use serde_json::{json, Value};
use std::io::{self, BufRead, Write};
use xl_billing_core::{home_order, Backend};
fn ser(value: impl serde::Serialize) -> Result<Value, String> {
    serde_json::to_value(value).map_err(|e| e.to_string())
}

/// The folder of the synthetic database.
fn this_pc() -> std::path::PathBuf {
    let database = std::path::PathBuf::from(std::env::args().nth(1).unwrap_or_default());
    database.parent().map(Into::into).unwrap_or_default()
}

fn dispatch(db: &Backend, command: &str, args: Value) -> Result<Value, String> {
    let input = args.get("input").cloned().unwrap_or(Value::Null);
    let parse = |v: &Value, key: &str| -> Result<String, String> {
        v.get(key)
            .and_then(Value::as_str)
            .map(str::to_owned)
            .ok_or_else(|| format!("Missing {key}"))
    };
    match command {
        "get_invoice_numbering" => ser(db.get_invoice_numbering()?),
        "set_invoice_numbering" => {
            ser(db
                .set_invoice_numbering(serde_json::from_value(input).map_err(|e| e.to_string())?)?)
        }
        "preview_invoice_number" => ser(db.preview_invoice_number(
            &parse(&args, "invoiceDate")?,
            serde_json::from_value(args.get("mode").cloned().unwrap_or(Value::Null))
                .map_err(|e| e.to_string())?,
        )?),
        "select_legacy_backup" => Ok(Value::Null),
        "preview_legacy_import" => {
            ser(db
                .preview_legacy_import(serde_json::from_value(input).map_err(|e| e.to_string())?)?)
        }
        "import_legacy" => {
            ser(db.import_legacy(serde_json::from_value(input).map_err(|e| e.to_string())?)?)
        }
        "legacy_archive" => ser(db.legacy_archive(
            serde_json::from_value(args["filter"].clone()).map_err(|e| e.to_string())?,
        )?),
        "list_opening_receivables" => ser(db.list_opening_receivables(
            serde_json::from_value(args["partyId"].clone()).map_err(|e| e.to_string())?,
        )?),
        "correct_opening_receivable" => ser(db.correct_opening_receivable(
            serde_json::from_value(input).map_err(|e| e.to_string())?,
        )?),
        "bootstrap" => ser(db.bootstrap()?),
        "save_business" => serde_json::to_value(
            db.save_business(serde_json::from_value(input).map_err(|e| e.to_string())?)?,
        )
        .map_err(|e| e.to_string()),
        "create_party" => serde_json::to_value(
            db.create_party(serde_json::from_value(input).map_err(|e| e.to_string())?)?,
        )
        .map_err(|e| e.to_string()),
        "update_party_city" => serde_json::to_value(
            db.update_party_city(serde_json::from_value(input).map_err(|e| e.to_string())?)?,
        )
        .map_err(|e| e.to_string()),
        "update_party" => serde_json::to_value(
            db.update_party(serde_json::from_value(input).map_err(|e| e.to_string())?)?,
        )
        .map_err(|e| e.to_string()),
        "update_item" => serde_json::to_value(
            db.update_item(serde_json::from_value(input).map_err(|e| e.to_string())?)?,
        )
        .map_err(|e| e.to_string()),
        "prepare_master_batch" => {
            ser(db.prepare_master_batch(serde_json::from_value(input).map_err(|e| e.to_string())?)?)
        }
        "apply_master_batch" => ser(db.apply_master_batch(
            serde_json::from_value(args["plan"].clone()).map_err(|e| e.to_string())?,
            args.get("confirmed")
                .and_then(Value::as_bool)
                .unwrap_or(false),
        )?),
        "top_selling_items" => ser(db.top_selling_items(parse(&args, "through")?)?),
        "party_item_sales_details" => ser(db.party_item_sales_details(
            serde_json::from_value(args["filter"].clone()).map_err(|e| e.to_string())?,
        )?),
        "party_item_sales" => ser(db.party_item_sales(
            serde_json::from_value(args["filter"].clone()).map_err(|e| e.to_string())?,
        )?),
        "create_item" => serde_json::to_value(
            db.create_item(serde_json::from_value(input).map_err(|e| e.to_string())?)?,
        )
        .map_err(|e| e.to_string()),
        "party_invoice_history" => ser(db.party_invoice_history(&parse(&args, "partyId")?)?),
        "item_rate_history" => {
            ser(db.item_rate_history(&parse(&args, "partyId")?, &parse(&args, "itemId")?)?)
        }
        "item_sales_trace" => ser(db.item_sales_trace(
            serde_json::from_value(args.get("filter").cloned().unwrap_or(Value::Null))
                .map_err(|e| e.to_string())?,
        )?),
        "save_opening_stock" => {
            ser(db.save_opening_stock(serde_json::from_value(input).map_err(|e| e.to_string())?)?)
        }
        "adjust_stock" => {
            ser(db.adjust_stock(serde_json::from_value(input).map_err(|e| e.to_string())?)?)
        }
        "save_stock_count" => {
            ser(db.save_stock_count(serde_json::from_value(input).map_err(|e| e.to_string())?)?)
        }
        "fix_cost" => ser(db.fix_cost(serde_json::from_value(input).map_err(|e| e.to_string())?)?),
        "item_costs" => ser(db.item_costs()?),
        "save_item_costs" => {
            ser(db.save_item_costs(serde_json::from_value(input).map_err(|e| e.to_string())?)?)
        }
        "preview_cost_fill" => {
            ser(db.preview_cost_fill(serde_json::from_value(input).map_err(|e| e.to_string())?)?)
        }
        "fill_costs" => {
            ser(db.fill_costs(serde_json::from_value(input).map_err(|e| e.to_string())?)?)
        }
        "list_stock_corrections" => ser(db.list_stock_corrections(
            serde_json::from_value(args.get("filter").cloned().unwrap_or(Value::Null))
                .map_err(|e| e.to_string())?,
        )?),
        "item_stock" => ser(db.item_stock()?),
        "item_stock_movements" => ser(db.item_stock_movements(
            serde_json::from_value(args.get("filter").cloned().unwrap_or(Value::Null))
                .map_err(|e| e.to_string())?,
        )?),
        "invoice_stock_warnings" => ser(db.invoice_stock_warnings(&parse(&args, "invoiceId")?)?),
        "preview_purchase" => {
            ser(db.preview_purchase(serde_json::from_value(input).map_err(|e| e.to_string())?)?)
        }
        "preview_purchase_number" => ser(db.preview_purchase_number(&parse(&args, "billDate")?)?),
        "create_purchase" => {
            ser(db.create_purchase(serde_json::from_value(input).map_err(|e| e.to_string())?)?)
        }
        "amend_purchase" => {
            ser(db.amend_purchase(serde_json::from_value(input).map_err(|e| e.to_string())?)?)
        }
        "cancel_purchase" => {
            ser(db.cancel_purchase(serde_json::from_value(input).map_err(|e| e.to_string())?)?)
        }
        "move_purchase_to_bin" => {
            ser(db.move_purchase_to_bin(serde_json::from_value(input).map_err(|e| e.to_string())?)?)
        }
        "get_purchase" => ser(db.get_purchase(&parse(&args, "id")?)?),
        "list_purchases" => ser(db.list_purchases(
            serde_json::from_value(args.get("filter").cloned().unwrap_or(Value::Null))
                .map_err(|e| e.to_string())?,
        )?),
        "item_purchase_rates" => ser(db.item_purchase_rates(&parse(&args, "itemId")?)?),
        "save_purchase_draft" => {
            db.save_purchase_draft(serde_json::from_value(input).map_err(|e| e.to_string())?)?;
            Ok(Value::Null)
        }
        "purchase_draft" => ser(db.purchase_draft()?),
        "clear_purchase_draft" => {
            db.clear_purchase_draft()?;
            Ok(Value::Null)
        }
        "create_opening_payable" => ser(
            db.create_opening_payable(serde_json::from_value(input).map_err(|e| e.to_string())?)?
        ),
        "correct_opening_payable" => ser(
            db.correct_opening_payable(serde_json::from_value(input).map_err(|e| e.to_string())?)?
        ),
        "list_opening_payables" => ser(db.list_opening_payables(
            serde_json::from_value(args.get("supplierId").cloned().unwrap_or(Value::Null))
                .map_err(|e| e.to_string())?,
        )?),
        "create_payment_out" => {
            ser(db.create_payment_out(serde_json::from_value(input).map_err(|e| e.to_string())?)?)
        }
        "reverse_payment_out" => {
            ser(db.reverse_payment_out(serde_json::from_value(input).map_err(|e| e.to_string())?)?)
        }
        "get_payment_out" => ser(db.get_payment_out(&parse(&args, "id")?)?),
        "list_payments_out" => ser(db.list_payments_out(
            serde_json::from_value(args.get("filter").cloned().unwrap_or(Value::Null))
                .map_err(|e| e.to_string())?,
        )?),
        "supplier_to_pay" => ser(db.supplier_to_pay(&parse(&args, "supplierId")?)?),
        "party_due_total" => ser(db.party_due_total(
            &serde_json::from_value::<Vec<String>>(
                args.get("partyIds").cloned().unwrap_or(Value::Null),
            )
            .map_err(|e| e.to_string())?,
        )?),
        "supplier_open_bills" => ser(db.supplier_open_bills(&parse(&args, "supplierId")?)?),
        "supplier_statement" => ser(db.supplier_statement(
            serde_json::from_value(args.get("filter").cloned().unwrap_or(Value::Null))
                .map_err(|e| e.to_string())?,
        )?),
        "stock_summary" => ser(db.stock_summary(
            serde_json::from_value(args.get("filter").cloned().unwrap_or(Value::Null))
                .map_err(|e| e.to_string())?,
        )?),
        "item_stock_ledger" => ser(db.item_stock_ledger(
            serde_json::from_value(args.get("filter").cloned().unwrap_or(Value::Null))
                .map_err(|e| e.to_string())?,
        )?),
        "purchase_report" => ser(db.purchase_report(
            serde_json::from_value(args.get("filter").cloned().unwrap_or(Value::Null))
                .map_err(|e| e.to_string())?,
        )?),
        "payment_out_report" => ser(db.payment_out_report(
            serde_json::from_value(args.get("filter").cloned().unwrap_or(Value::Null))
                .map_err(|e| e.to_string())?,
        )?),
        "payables_report" => ser(db.payables_report(
            serde_json::from_value(args.get("filter").cloned().unwrap_or(Value::Null))
                .map_err(|e| e.to_string())?,
        )?),
        "stock_purchase_overview" => ser(db.stock_purchase_overview()?),
        "profit_report" => ser(db.profit_report(
            serde_json::from_value(args.get("filter").cloned().unwrap_or(Value::Null))
                .map_err(|e| e.to_string())?,
        )?),
        "invoice_profit" => ser(db.invoice_profit(&parse(&args, "invoiceId")?)?),
        "list_planner_lines" => ser(db.list_planner_lines(&parse(&args, "today")?)?),
        "add_planner_line" => {
            ser(db.add_planner_line(serde_json::from_value(input).map_err(|e| e.to_string())?)?)
        }
        "change_planner_line" => {
            ser(db.change_planner_line(&parse(&args, "id")?, &parse(&args, "text")?)?)
        }
        "tick_planner_line" => ser(db.tick_planner_line(
            &parse(&args, "id")?,
            serde_json::from_value(args["doneOn"].clone()).map_err(|e| e.to_string())?,
        )?),
        "delete_planner_line" => {
            db.delete_planner_line(&parse(&args, "id")?)?;
            Ok(Value::Null)
        }
        "last_rate" => {
            serde_json::to_value(db.last_rate(&parse(&args, "partyId")?, &parse(&args, "itemId")?)?)
                .map_err(|e| e.to_string())
        }
        "preview_invoice" => serde_json::to_value(
            db.preview_invoice(serde_json::from_value(input).map_err(|e| e.to_string())?)?,
        )
        .map_err(|e| e.to_string()),
        "create_invoice" => serde_json::to_value(
            db.create_invoice(serde_json::from_value(input).map_err(|e| e.to_string())?)?,
        )
        .map_err(|e| e.to_string()),
        "get_invoice" => {
            serde_json::to_value(db.get_invoice(&parse(&args, "id")?)?).map_err(|e| e.to_string())
        }
        "save_draft" => {
            db.save_draft(serde_json::from_value(input).map_err(|e| e.to_string())?)?;
            Ok(Value::Null)
        }
        "clear_draft" => {
            db.clear_draft()?;
            Ok(Value::Null)
        }
        "create_payment" => serde_json::to_value(
            db.create_payment(serde_json::from_value(input).map_err(|e| e.to_string())?)?,
        )
        .map_err(|e| e.to_string()),
        "list_payments" => serde_json::to_value(db.list_payments(
            serde_json::from_value(args["filter"].clone()).map_err(|e| e.to_string())?,
        )?)
        .map_err(|e| e.to_string()),
        "move_invoice_to_bin" => serde_json::to_value(
            db.move_invoice_to_bin(serde_json::from_value(input).map_err(|e| e.to_string())?)?,
        )
        .map_err(|e| e.to_string()),
        "move_payment_to_bin" => serde_json::to_value(
            db.move_payment_to_bin(serde_json::from_value(input).map_err(|e| e.to_string())?)?,
        )
        .map_err(|e| e.to_string()),
        "list_recycle_bin_entries" => serde_json::to_value(
            db.list_recycle_bin_entries(
                serde_json::from_value::<xl_billing_core::RecycleBinFilter>(args["filter"].clone())
                    .map_err(|e| e.to_string())?,
            )?,
        )
        .map_err(|e| e.to_string()),
        "reverse_payment" => serde_json::to_value(
            db.reverse_payment(serde_json::from_value(input).map_err(|e| e.to_string())?)?,
        )
        .map_err(|e| e.to_string()),
        "amend_invoice" => serde_json::to_value(
            db.amend_invoice(serde_json::from_value(input).map_err(|e| e.to_string())?)?,
        )
        .map_err(|e| e.to_string()),
        "cancel_invoice" => serde_json::to_value(
            db.cancel_invoice(serde_json::from_value(input).map_err(|e| e.to_string())?)?,
        )
        .map_err(|e| e.to_string()),
        "invoice_history" => serde_json::to_value(db.invoice_history(&parse(&args, "id")?)?)
            .map_err(|e| e.to_string()),
        "dashboard" => serde_json::to_value(
            db.dashboard(
                serde_json::from_value(args["period"].clone()).map_err(|e| e.to_string())?,
                serde_json::from_value(
                    args.get("comparison")
                        .cloned()
                        .unwrap_or(serde_json::Value::Null),
                )
                .map_err(|e| e.to_string())?,
            )?,
        )
        .map_err(|e| e.to_string()),
        "reorder_opportunities" => ser(db.reorder_opportunities(
            serde_json::from_value(args["filter"].clone()).map_err(|e| e.to_string())?,
        )?),
        "period_sales" => ser(db.period_sales(
            serde_json::from_value(args["filter"].clone()).map_err(|e| e.to_string())?,
        )?),
        "cross_sell" => ser(db.cross_sell(
            serde_json::from_value(args["filter"].clone()).map_err(|e| e.to_string())?,
        )?),
        "demand_trends" => ser(db.demand_trends(
            serde_json::from_value(args["filter"].clone()).map_err(|e| e.to_string())?,
        )?),
        "customer_value" => ser(db.customer_value(
            serde_json::from_value(args["filter"].clone()).map_err(|e| e.to_string())?,
        )?),
        "financial_report" => serde_json::to_value(db.financial_report(
            serde_json::from_value(args["filter"].clone()).map_err(|e| e.to_string())?,
        )?)
        .map_err(|e| e.to_string()),
        "get_preferences" => serde_json::to_value(db.get_preferences()?).map_err(|e| e.to_string()),
        "save_preferences" => serde_json::to_value(
            db.save_preferences(serde_json::from_value(input).map_err(|e| e.to_string())?)?,
        )
        .map_err(|e| e.to_string()),
        // Beside the synthetic database, as in a synthetic session of the app.
        "get_home_order" => ser(home_order::read(&this_pc())),
        "save_home_order" => ser(home_order::write(
            &this_pc(),
            &serde_json::from_value::<Vec<String>>(args["order"].clone())
                .map_err(|e| e.to_string())?,
        )?),
        "backup_status" => ser(db.backup_status()?),
        "cloud_backup_status" | "cloud_backup_recheck" => Ok(json!({
            "state": "notSetUp", "provider": "onedrive", "folder": null,
            "accountLabel": null, "lastSafeAt": null, "lastAttemptAt": null,
            "newest": null, "problem": null, "schedule": "daily", "nextDueAt": null,
            "syncSignal": "unavailable", "history": [], "totalBytes": 0,
            "attention": false, "progress": null, "userConfirmedAt": null
        })),
        "cloud_backup_detect" => Ok(json!([])),
        "cloud_restore_list" => Ok(json!({"signedIn": false, "candidates": []})),
        "cloud_backup_on_close" | "cloud_restore_cancel" => Ok(Value::Null),
        "create_manual_backup" => {
            ser(db.create_manual_backup(args["destination"].as_str().map(str::to_owned))?)
        }
        "preview_backup" => ser(db.preview_backup(parse(&args, "backupDirectory")?)?),
        "restore_backup_copy" => ser(db.restore_backup_copy(
            parse(&args, "backupDirectory")?,
            parse(&args, "expectedSha256")?,
            args["confirmed"].as_bool().unwrap_or(false),
        )?),
        "create_backup_in" => {
            serde_json::to_value(db.create_backup_in(parse(&args, "parentDirectory")?)?)
                .map_err(|e| e.to_string())
        }
        "restore_backup_in" => serde_json::to_value(db.restore_backup_in(
            parse(&args, "backupDirectory")?,
            parse(&args, "parentDirectory")?,
            parse(&args, "confirmation")?,
        )?)
        .map_err(|e| e.to_string()),
        "create_backup" => {
            serde_json::to_value(db.create_backup(parse(&args, "destinationDirectory")?)?)
                .map_err(|e| e.to_string())
        }
        "validate_backup" => {
            serde_json::to_value(db.validate_backup(parse(&args, "backupDirectory")?)?)
                .map_err(|e| e.to_string())
        }
        "restore_backup" => serde_json::to_value(db.restore_backup(
            parse(&args, "backupDirectory")?,
            parse(&args, "destinationDirectory")?,
            parse(&args, "confirmation")?,
        )?)
        .map_err(|e| e.to_string()),
        "health" => serde_json::to_value(db.health()?).map_err(|e| e.to_string()),
        _ => Err("Unknown test command".into()),
    }
}
fn main() -> Result<(), Box<dyn std::error::Error>> {
    let path = std::env::args()
        .nth(1)
        .ok_or("Supply synthetic SQLite database path")?;
    let db = Backend::open(path).map_err(io::Error::other)?;
    for line in io::stdin().lock().lines() {
        let line = line?;
        let response = match serde_json::from_str::<Value>(&line) {
            Ok(req) => {
                let id = req.get("id").cloned().unwrap_or(Value::Null);
                match dispatch(
                    &db,
                    req["command"].as_str().unwrap_or(""),
                    req.get("args").cloned().unwrap_or(json!({})),
                ) {
                    Ok(result) => json!({"id":id,"result":result}),
                    Err(error) => json!({"id":id,"error":error}),
                }
            }
            Err(e) => json!({"id":null,"error":e.to_string()}),
        };
        println!("{response}");
        io::stdout().flush()?;
    }
    Ok(())
}

#[cfg(test)]
mod item_trace_tests {
    use super::*;

    #[test]
    fn item_sales_trace_bridge_accepts_object_filter_and_returns_typed_page() {
        let db = Backend::open(":memory:").unwrap();
        db.save_business(xl_billing_core::BusinessInput {
            name: "Synthetic trace bridge".into(),
            address: "".into(),
            phone: "".into(),
        })
        .unwrap();
        let page = dispatch(
            &db,
            "item_sales_trace",
            json!({"filter":{"itemId":"unknown","offset":0,"limit":25}}),
        )
        .unwrap();
        assert_eq!(page, json!({"rows":[],"hasMore":false}));
        let search = dispatch(
            &db,
            "item_sales_trace",
            json!({"filter":{"search":{"partyName":"Synthetic","sort":"rate","descending":false},"offset":0,"limit":25}}),
        ).unwrap();
        assert_eq!(search, page);

        assert!(dispatch(
            &db,
            "item_sales_trace",
            json!({"filter":{"itemId":"unknown","offset":0,"limit":0}})
        )
        .is_err());
        assert!(dispatch(&db, "item_sales_trace", json!({"filter":"invalid"})).is_err());
    }
}

#[cfg(test)]
mod party_item_sales_tests {
    use super::*;

    #[test]
    fn party_item_sales_bridge_validates_filter_and_serializes_exact_summary() {
        let db = Backend::open(":memory:").unwrap();
        db.save_business(xl_billing_core::BusinessInput {
            name: "Synthetic analytics bridge".into(),
            address: String::new(),
            phone: String::new(),
        })
        .unwrap();
        let party = db
            .create_party(xl_billing_core::PartyInput {
                party_type: Default::default(),
                name: "Synthetic party".into(),
                phone: String::new(),
                address: String::new(),
                city: String::new(),
                creation: None,
            })
            .unwrap();
        let item = db
            .create_item(xl_billing_core::ItemInput {
                name: "Synthetic item".into(),
                brand: String::new(),
                packing: String::new(),
                unit: "pcs".into(),
                qty_precision: 3,
                sale_rate_paise: "200".into(),
            })
            .unwrap();
        let invoice = db
            .create_invoice(xl_billing_core::InvoiceInput {
                idempotency_key: "synthetic-analytics-bridge".into(),
                party_id: party.id.clone(),
                invoice_date: "2026-12-01".into(),
                due_date: None,
                notes: String::new(),
                lines: vec![xl_billing_core::LineInput {
                    item_id: item.id.clone(),
                    packs: String::new(),
                    qty: "1.125".into(),
                    rate_paise: "200".into(),
                }],
                discount: xl_billing_core::DiscountInput {
                    kind: "AMOUNT".into(),
                    value: "25".into(),
                },
                received_paise: "0".into(),
                payment_method: "Cash".into(),
                editor_state: None,
            })
            .unwrap();
        let mut args = json!({"filter": {
            "fromDate": "2026-12-01", "toDate": "2026-12-06",
            "partyId": party.id, "itemId": item.id,
            "offset": 0, "limit": 50, "expectedDatasetToken": null
        }});
        let page = dispatch(&db, "party_item_sales", args.clone()).unwrap();
        assert_eq!(page["totalRows"], 1);
        assert_eq!(page["excludedUnresolvedLinesInWindow"], 0);
        assert_eq!(page["rows"][0]["quantityMicroUnits"], "1125000");
        assert_eq!(page["rows"][0]["lineValuePaise"], "225");
        assert_eq!(invoice.total_paise, "200");
        let mut customer_args = json!({"filter": {
            "through": "2026-12-06", "periodDays": 30, "partyId": party.id,
            "signal": "NEW_OBSERVED", "offset": 0, "limit": 50, "expectedDatasetToken": null
        }});
        let customer = dispatch(&db, "customer_value", customer_args.clone()).unwrap();
        assert_eq!(customer["totalRows"], 1);
        assert_eq!(customer["rows"][0]["current"]["netPaise"], "200");
        assert_eq!(customer["rows"][0]["lastInvoiceId"], invoice.id);
        assert!(customer["rows"][0]["changePercent"].is_null());
        customer_args["filter"]["expectedDatasetToken"] = json!("stale");
        assert!(dispatch(&db, "customer_value", customer_args.clone())
            .unwrap_err()
            .contains("changed"));
        customer_args["filter"]["signal"] = json!("unsupported");
        assert!(dispatch(&db, "customer_value", customer_args).is_err());
        let mut cross_sell_args = json!({"filter": {
            "through": "2026-12-06", "historyDays": 30, "partyId": party.id,
            "offset": 0, "limit": 50, "expectedDatasetToken": null
        }});
        let pairs = dispatch(&db, "cross_sell", cross_sell_args.clone()).unwrap();
        assert_eq!(pairs["partyId"], party.id);
        assert_eq!(pairs["fromDate"], "2026-11-07");
        assert_eq!(pairs["coverage"]["targetBaskets"], 1);
        assert_eq!(pairs["rows"], json!([]));
        cross_sell_args["filter"]["expectedDatasetToken"] = json!("stale");
        assert!(dispatch(&db, "cross_sell", cross_sell_args.clone())
            .unwrap_err()
            .contains("changed"));
        cross_sell_args["filter"]["extra"] = json!(true);
        assert!(dispatch(&db, "cross_sell", cross_sell_args).is_err());
        let mut demand_args = json!({"filter": {
            "through": "2026-12-06", "periodDays": 6, "itemId": item.id, "partyId": party.id,
            "offset": 0, "limit": 50, "expectedDatasetToken": null
        }});
        let demand = dispatch(&db, "demand_trends", demand_args.clone()).unwrap();
        assert_eq!(demand["current"]["fromDate"], "2026-12-01");
        assert_eq!(demand["prior"]["toDate"], "2026-11-30");
        assert_eq!(
            demand["rows"][0]["current"]["quantityMicroUnits"],
            "1125000"
        );
        assert_eq!(demand["rows"][0]["current"]["lineValuePaise"], "225");
        assert_eq!(
            demand["rows"][0]["current"]["latestInvoice"]["id"],
            invoice.id
        );
        assert_eq!(demand["rows"][0]["quantityTrend"], "NO_PRIOR_PURCHASES");
        assert!(demand["rows"][0]["valueChange"]["percent"].is_null());
        demand_args["filter"]["expectedDatasetToken"] = json!("stale");
        assert!(dispatch(&db, "demand_trends", demand_args.clone())
            .unwrap_err()
            .contains("changed"));
        demand_args["filter"]["extra"] = json!(true);
        assert!(dispatch(&db, "demand_trends", demand_args)
            .unwrap_err()
            .contains("unknown field"));
        assert_eq!(page["rows"][0]["lastPurchaseInvoiceId"], invoice.id);
        assert_eq!(page["rows"][0]["invoiceCount"], 1);
        let token = page["datasetToken"].as_str().unwrap();
        assert_eq!(token.len(), 64);
        args["filter"]["expectedDatasetToken"] = json!(token);
        args["filter"]["exportAll"] = json!(true);
        let details = dispatch(&db, "party_item_sales_details", args.clone()).unwrap();
        assert_eq!(details["datasetToken"], token);
        assert_eq!(details["rows"][0]["ratePaise"], "200");
        assert_eq!(details["rows"][0]["lineValuePaise"], "225");
        assert_eq!(details["rows"][0]["quantityMicroUnits"], "1125000");
        assert_eq!(details["rows"][0]["invoiceId"], invoice.id);
        args["filter"]["expectedDatasetToken"] = json!("stale");
        assert!(dispatch(&db, "party_item_sales", args.clone())
            .unwrap_err()
            .contains("changed"));
        args["filter"]["unexpectedField"] = json!(true);
        assert!(dispatch(&db, "party_item_sales", args).is_err());
    }
}

#[cfg(test)]
mod reorder_bridge_tests {
    use super::*;
    #[test]
    fn grouped_reorder_dispatch_returns_typed_empty_report_and_rejects_invalid_scope() {
        let db = Backend::open(":memory:").unwrap();
        db.save_business(xl_billing_core::BusinessInput {
            name: "Synthetic reorder bridge".into(),
            address: "".into(),
            phone: "".into(),
        })
        .unwrap();
        let mut args = json!({"filter":{"through":"2026-12-06","historyDays":365,"partyId":null,"offset":0,"limit":50,"expectedDatasetToken":null,"followUpOnly":true}});
        let result = dispatch(&db, "reorder_opportunities", args.clone()).unwrap();
        assert_eq!(result["followUps"], json!([]));
        assert_eq!(result["rows"], json!([]));
        assert_eq!(result["followUpParties"], 0);
        assert_eq!(result["scopedUnresolvedLines"], 0);
        assert_eq!(result["datasetToken"].as_str().unwrap().len(), 64);
        args["filter"]["expectedDatasetToken"] = json!("stale");
        assert!(dispatch(&db, "reorder_opportunities", args)
            .unwrap_err()
            .contains("changed"));
    }
}
