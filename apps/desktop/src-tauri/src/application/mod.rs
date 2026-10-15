pub mod dto;

use crate::{
    domain::{billing, money, numbering},
    infrastructure::sqlite,
};
use dto::*;
use rusqlite::{params, Connection, OptionalExtension, TransactionBehavior};
use serde::Serialize;
use std::{
    path::Path,
    sync::{Mutex, MutexGuard},
};

/// A single owner serializes commands within a process; BEGIN IMMEDIATE also
/// serializes independent connections before reading or advancing numbering.
pub struct Backend {
    connection: Mutex<Connection>,
    database_path: String,
}

impl Backend {
    pub fn open(path: impl AsRef<Path>) -> Result<Self, String> {
        let path = path.as_ref();
        Ok(Self {
            connection: Mutex::new(sqlite::open(path)?),
            database_path: path.to_string_lossy().into_owned(),
        })
    }

    fn connection(&self) -> Result<MutexGuard<'_, Connection>, String> {
        self.connection.lock().map_err(|_| {
            "Database service was interrupted. Restart the application before retrying.".into()
        })
    }

    pub fn bootstrap(&self) -> Result<Bootstrap, String> {
        let mut guard = self.connection()?;
        let transaction = guard
            .transaction_with_behavior(TransactionBehavior::Deferred)
            .map_err(sqlite::error)?;
        let connection = &transaction;
        let business = business(connection)?;
        let parties = {
            let mut statement = connection.prepare("SELECT id, name, phone, address FROM parties WHERE is_active = 1 ORDER BY name COLLATE NOCASE, id").map_err(sqlite::error)?;
            let rows = statement
                .query_map([], |row| {
                    Ok(Party {
                        id: row.get(0)?,
                        name: row.get(1)?,
                        phone: row.get(2)?,
                        address: row.get(3)?,
                        outstanding_paise: "0".into(),
                    })
                })
                .map_err(sqlite::error)?;
            let mut parties = rows.collect::<Result<Vec<_>, _>>().map_err(sqlite::error)?;
            for party in &mut parties {
                party.outstanding_paise = party_outstanding(connection, &party.id)?.to_string();
            }
            parties
        };
        let items = {
            let mut statement = connection.prepare("SELECT id, name, unit, sale_rate_paise, qty_precision, brand, packing_description FROM items WHERE is_active = 1 ORDER BY name COLLATE NOCASE, id").map_err(sqlite::error)?;
            let rows = statement.query_map([], map_item).map_err(sqlite::error)?;
            rows.collect::<Result<Vec<_>, _>>().map_err(sqlite::error)?
        };
        let invoices = {
            let mut statement = connection.prepare("SELECT i.id, i.invoice_number, i.invoice_date, i.party_name_snapshot, i.total_paise, COALESCE((SELECT sum(a.amount_paise) FROM payment_allocations a JOIN payments p ON p.id = a.payment_id WHERE a.invoice_id = i.id AND p.status = 'ACTIVE'), 0) FROM invoices i ORDER BY i.invoice_date DESC, i.created_at DESC, i.id DESC").map_err(sqlite::error)?;
            let rows = statement
                .query_map([], |row| {
                    let total: i64 = row.get(4)?;
                    let received: i64 = row.get(5)?;
                    Ok(InvoiceSummary {
                        id: row.get(0)?,
                        invoice_number: row.get(1)?,
                        invoice_date: row.get(2)?,
                        party_name: row.get(3)?,
                        total_paise: total.to_string(),
                        received_paise: received.to_string(),
                        balance_paise: total.checked_sub(received).unwrap_or(-1).to_string(),
                    })
                })
                .map_err(sqlite::error)?;
            let invoices = rows.collect::<Result<Vec<_>, _>>().map_err(sqlite::error)?;
            if invoices
                .iter()
                .any(|invoice| invoice.balance_paise.starts_with('-'))
            {
                return Err(
                    "Stored invoice payment invariant failed. Stop and use the recovery guide."
                        .into(),
                );
            }
            invoices
        };
        let draft_json: Option<String> = connection.query_row("SELECT draft_json FROM invoice_drafts WHERE id = 'working' AND NOT EXISTS (SELECT 1 FROM invoices WHERE invoices.idempotency_key = invoice_drafts.idempotency_key)", [], |row| row.get(0)).optional().map_err(sqlite::error)?;
        let draft = draft_json
            .map(|json| {
                serde_json::from_str(&json).map_err(|_| {
                    "Saved draft is unreadable; saved invoices are unaffected".to_string()
                })
            })
            .transpose()?;
        let result = Bootstrap {
            business,
            parties,
            items,
            invoices,
            draft,
        };
        transaction.commit().map_err(sqlite::error)?;
        Ok(result)
    }

    pub fn save_business(&self, input: BusinessInput) -> Result<Business, String> {
        let name = text(&input.name, "Business name", 160, true)?;
        let address = text(&input.address, "Business address", 2000, false)?;
        let phone = text(&input.phone, "Business phone", 60, false)?;
        let mut connection = self.connection()?;
        let transaction = connection
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(sqlite::error)?;
        let previous = business(&transaction)?;
        let business = Business {
            id: previous
                .as_ref()
                .map(|value| value.id.clone())
                .unwrap_or_else(sqlite::id),
            name,
            address,
            phone,
        };
        let now = sqlite::timestamp();
        transaction.execute("INSERT INTO businesses(id, name, address, phone, created_at, updated_at) VALUES(?1, ?2, ?3, ?4, ?5, ?5) ON CONFLICT(id) DO UPDATE SET name = excluded.name, address = excluded.address, phone = excluded.phone, updated_at = excluded.updated_at", params![business.id, business.name, business.address, business.phone, now]).map_err(sqlite::error)?;
        audit(
            &transaction,
            &business.id,
            "business",
            &business.id,
            if previous.is_some() {
                "UPDATED"
            } else {
                "CREATED"
            },
            previous.as_ref().map(json).transpose()?,
            &business,
        )?;
        transaction.commit().map_err(sqlite::error)?;
        Ok(business)
    }

    pub fn create_party(&self, input: PartyInput) -> Result<Party, String> {
        let party = Party {
            id: sqlite::id(),
            name: text(&input.name, "Party name", 160, true)?,
            phone: text(&input.phone, "Party phone", 60, false)?,
            address: text(&input.address, "Party address", 2000, false)?,
            outstanding_paise: "0".into(),
        };
        let mut connection = self.connection()?;
        let transaction = connection
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(sqlite::error)?;
        let business = required_business(&transaction)?;
        let now = sqlite::timestamp();
        transaction.execute("INSERT INTO parties(id, business_id, name, phone, address, created_at, updated_at) VALUES(?1, ?2, ?3, ?4, ?5, ?6, ?6)", params![party.id, business.id, party.name, party.phone, party.address, now]).map_err(sqlite::error)?;
        audit(
            &transaction,
            &business.id,
            "party",
            &party.id,
            "CREATED",
            None,
            &party,
        )?;
        transaction.commit().map_err(sqlite::error)?;
        Ok(party)
    }

    pub fn create_item(&self, input: ItemInput) -> Result<Item, String> {
        if input.qty_precision > 3 {
            return Err("Item Qty precision must be between 0 and 3".into());
        }
        let rate = money::paise(&input.sale_rate_paise, "Sale rate")?;
        let item = Item {
            id: sqlite::id(),
            name: text(&input.name, "Item name", 160, true)?,
            unit: text(&input.unit, "Unit", 30, true)?,
            sale_rate_paise: rate.to_string(),
            qty_precision: input.qty_precision,
            brand: text(&input.brand, "Brand", 160, false)?,
            packing: text(&input.packing, "Packing", 160, false)?,
        };
        let mut connection = self.connection()?;
        let transaction = connection
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(sqlite::error)?;
        let business = required_business(&transaction)?;
        let now = sqlite::timestamp();
        transaction.execute("INSERT INTO items(id, business_id, name, unit, sale_rate_paise, qty_precision, brand, packing_description, created_at, updated_at) VALUES(?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?9)", params![item.id, business.id, item.name, item.unit, rate, item.qty_precision, item.brand, item.packing, now]).map_err(sqlite::error)?;
        audit(
            &transaction,
            &business.id,
            "item",
            &item.id,
            "CREATED",
            None,
            &item,
        )?;
        transaction.commit().map_err(sqlite::error)?;
        Ok(item)
    }

    pub fn last_rate(&self, party_id: &str, item_id: &str) -> Result<Option<String>, String> {
        let connection = self.connection()?;
        let rate: Option<i64> = connection.query_row("SELECT l.rate_paise FROM invoice_lines l JOIN invoices i ON i.id = l.invoice_id WHERE i.party_id = ?1 AND l.item_id = ?2 AND i.status = 'ISSUED' ORDER BY i.invoice_date DESC, i.created_at DESC, i.id DESC, l.position DESC LIMIT 1", params![party_id, item_id], |row| row.get(0)).optional().map_err(sqlite::error)?;
        Ok(rate.map(|rate| rate.to_string()))
    }

    pub fn preview_invoice(&self, input: InvoiceInput) -> Result<Totals, String> {
        let connection = self.connection()?;
        calculate(&connection, &input)
    }

    pub fn create_invoice(&self, input: InvoiceInput) -> Result<Invoice, String> {
        let canonical = billing::canonical(&input)?;
        let request_hash = sqlite::checksum(json(&canonical)?.as_bytes());
        let mut connection = self.connection()?;
        let transaction = connection
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(sqlite::error)?;
        let previous: Option<(String, String)> = transaction
            .query_row(
                "SELECT id, request_hash FROM invoices WHERE idempotency_key = ?1",
                [&input.idempotency_key],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )
            .optional()
            .map_err(sqlite::error)?;
        if let Some((id, existing_hash)) = previous {
            if request_hash != existing_hash {
                return Err("This idempotency key already saved a different invoice. Reload the saved invoice or start a new sale.".into());
            }
            return load_invoice(&transaction, &id);
        }
        let totals = calculate(&transaction, &input)?;
        let business = required_business(&transaction)?;
        let party = party(&transaction, &input.party_id, &business.id)?;
        party_outstanding(&transaction, &party.id)?
            .checked_add(money::paise(&totals.balance_paise, "Balance")?)
            .ok_or_else(|| "Party outstanding would exceed the supported 64-bit money limit. This invoice was not saved.".to_string())?;
        let financial_year =
            numbering::financial_year(numbering::date(&input.invoice_date, "Invoice date")?);
        transaction.execute("INSERT INTO invoice_series(id, business_id, financial_year, prefix, next_sequence) VALUES(?1, ?2, ?3, 'XL', 1) ON CONFLICT(business_id, financial_year, prefix) DO NOTHING", params![sqlite::id(), business.id, financial_year]).map_err(sqlite::error)?;
        let (series_id, sequence): (String, i64) = transaction.query_row("SELECT id, next_sequence FROM invoice_series WHERE business_id = ?1 AND financial_year = ?2 AND prefix = 'XL'", params![business.id, financial_year], |row| Ok((row.get(0)?, row.get(1)?))).map_err(sqlite::error)?;
        let next = sequence
            .checked_add(1)
            .ok_or_else(|| "Invoice sequence limit reached".to_string())?;
        transaction
            .execute(
                "UPDATE invoice_series SET next_sequence = ?1 WHERE id = ?2",
                params![next, series_id],
            )
            .map_err(sqlite::error)?;
        let id = sqlite::id();
        let number = format!("XL/{financial_year}/{sequence:06}");
        let now = sqlite::timestamp();
        transaction.execute("INSERT INTO invoices(id, business_id, party_id, series_id, invoice_number, idempotency_key, request_hash, invoice_date, due_date, notes, subtotal_paise, discount_paise, discount_kind, discount_value, total_paise, party_name_snapshot, party_phone_snapshot, party_address_snapshot, business_name_snapshot, business_phone_snapshot, business_address_snapshot, created_at, updated_at) VALUES(?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19, ?20, ?21, ?22, ?22)", params![id, business.id, party.id, series_id, number, input.idempotency_key, request_hash, input.invoice_date, input.due_date, input.notes, money::paise(&totals.subtotal_paise, "Subtotal")?, money::paise(&totals.discount_paise, "Discount")?, canonical.discount.kind, canonical.discount.value, money::paise(&totals.total_paise, "Total")?, party.name, party.phone, party.address, business.name, business.phone, business.address, now]).map_err(sqlite::error)?;
        for (position, line) in totals.lines.iter().enumerate() {
            let item = item(&transaction, &line.item_id, &business.id)?;
            transaction.execute("INSERT INTO invoice_lines(id, invoice_id, position, item_id, item_name_snapshot, unit_snapshot, brand_snapshot, packing_snapshot, qty_precision_snapshot, packs_count, qty_per_pack_decimal, final_qty_decimal, rate_paise, line_amount_paise) VALUES(?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14)", params![sqlite::id(), id, position as i64, line.item_id, line.item_name, line.unit, line.brand, line.packing, item.qty_precision, money::packs(&line.packs)?, line.qty, line.final_qty, money::paise(&line.rate_paise, "Rate")?, money::paise(&line.amount_paise, "Amount")?]).map_err(sqlite::error)?;
        }
        let received = money::paise(&totals.received_paise, "Received")?;
        if received > 0 {
            let payment_id = sqlite::id();
            transaction.execute("INSERT INTO payments(id, business_id, party_id, payment_date, amount_paise, method, idempotency_key, created_at) VALUES(?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)", params![payment_id, business.id, party.id, input.invoice_date, received, input.payment_method, format!("invoice:{id}"), now]).map_err(sqlite::error)?;
            transaction.execute("INSERT INTO payment_allocations(id, payment_id, invoice_id, amount_paise) VALUES(?1, ?2, ?3, ?4)", params![sqlite::id(), payment_id, id, received]).map_err(sqlite::error)?;
            audit(
                &transaction,
                &business.id,
                "payment",
                &payment_id,
                "INITIAL_RECEIPT",
                None,
                &serde_json::json!({ "invoiceId": id, "amountPaise": received.to_string(), "method": input.payment_method }),
            )?;
        }
        let invoice = load_invoice(&transaction, &id)?;
        audit(
            &transaction,
            &business.id,
            "invoice",
            &id,
            "ISSUED",
            None,
            &invoice,
        )?;
        transaction
            .execute(
                "DELETE FROM invoice_drafts WHERE id = 'working' AND idempotency_key = ?1",
                [&input.idempotency_key],
            )
            .map_err(sqlite::error)?;
        transaction.commit().map_err(sqlite::error)?;
        Ok(invoice)
    }

    pub fn get_invoice(&self, id: &str) -> Result<Invoice, String> {
        let connection = self.connection()?;
        load_invoice(&connection, id)
    }

    pub fn save_draft(&self, input: InvoiceInput) -> Result<(), String> {
        if input.idempotency_key.is_empty() || input.idempotency_key.len() > 128 {
            return Err("Draft requires a request key of 1–128 bytes".into());
        }
        let draft = json(&input)?;
        if draft.len() > 1_000_000 {
            return Err("Draft is too large".into());
        }
        let mut connection = self.connection()?;
        let transaction = connection
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(sqlite::error)?;
        let business = required_business(&transaction)?;
        let already_saved: bool = transaction
            .query_row(
                "SELECT EXISTS(SELECT 1 FROM invoices WHERE idempotency_key = ?1)",
                [&input.idempotency_key],
                |row| row.get(0),
            )
            .map_err(sqlite::error)?;
        if !already_saved {
            transaction.execute("INSERT INTO invoice_drafts(id, business_id, idempotency_key, draft_json, updated_at) VALUES('working', ?1, ?2, ?3, ?4) ON CONFLICT(id) DO UPDATE SET business_id = excluded.business_id, idempotency_key = excluded.idempotency_key, draft_json = excluded.draft_json, updated_at = excluded.updated_at", params![business.id, input.idempotency_key, draft, sqlite::timestamp()]).map_err(sqlite::error)?;
        }
        transaction.commit().map_err(sqlite::error)?;
        Ok(())
    }

    pub fn clear_draft(&self) -> Result<(), String> {
        self.connection()?
            .execute("DELETE FROM invoice_drafts WHERE id = 'working'", [])
            .map_err(sqlite::error)?;
        Ok(())
    }

    pub fn health(&self) -> Result<Health, String> {
        let connection = self.connection()?;
        let integrity: String = connection
            .query_row("PRAGMA integrity_check", [], |row| row.get(0))
            .map_err(sqlite::error)?;
        let foreign_key_violations: i64 = connection
            .query_row("SELECT count(*) FROM pragma_foreign_key_check", [], |row| {
                row.get(0)
            })
            .map_err(sqlite::error)?;
        let schema_version: i64 = connection
            .query_row("SELECT max(version) FROM schema_migrations", [], |row| {
                row.get(0)
            })
            .map_err(sqlite::error)?;
        let invalid_payments: i64 = connection.query_row("SELECT count(*) FROM payments p WHERE p.amount_paise != COALESCE((SELECT sum(a.amount_paise) FROM payment_allocations a WHERE a.payment_id = p.id), 0)", [], |row| row.get(0)).map_err(sqlite::error)?;
        if integrity != "ok" || foreign_key_violations != 0 || invalid_payments != 0 {
            return Err(
                "Database health checks failed; stop billing and use the recovery guide".into(),
            );
        }
        Ok(Health {
            integrity,
            foreign_key_violations,
            schema_version,
            database_path: self.database_path.clone(),
        })
    }
}

fn text(value: &str, field: &str, max: usize, required: bool) -> Result<String, String> {
    let value = value.trim();
    if (required && value.is_empty()) || value.chars().count() > max || value.contains('\0') {
        return Err(format!(
            "{field} must be {}–{max} characters and contain no null characters",
            if required { 1 } else { 0 }
        ));
    }
    Ok(value.into())
}

fn json(value: &impl Serialize) -> Result<String, String> {
    serde_json::to_string(value).map_err(|_| "Unable to serialize billing data".into())
}

fn audit(
    connection: &Connection,
    business_id: &str,
    entity: &str,
    entity_id: &str,
    action: &str,
    before: Option<String>,
    after: &impl Serialize,
) -> Result<(), String> {
    connection.execute("INSERT INTO audit_events(id, business_id, entity_type, entity_id, action, before_json, after_json, created_at) VALUES(?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)", params![sqlite::id(), business_id, entity, entity_id, action, before, json(after)?, sqlite::timestamp()]).map_err(sqlite::error)?;
    Ok(())
}

fn business(connection: &Connection) -> Result<Option<Business>, String> {
    connection
        .query_row(
            "SELECT id, name, address, phone FROM businesses WHERE singleton = 1",
            [],
            |row| {
                Ok(Business {
                    id: row.get(0)?,
                    name: row.get(1)?,
                    address: row.get(2)?,
                    phone: row.get(3)?,
                })
            },
        )
        .optional()
        .map_err(sqlite::error)
}

fn required_business(connection: &Connection) -> Result<Business, String> {
    business(connection)?.ok_or_else(|| "Complete Business setup before billing".into())
}

/// Add balances, rather than gross totals: paid invoices may have an arbitrarily
/// large combined turnover while each amount and the receivable remain i64.
fn party_outstanding(connection: &Connection, party_id: &str) -> Result<i64, String> {
    let mut statement = connection.prepare("SELECT i.total_paise, COALESCE((SELECT sum(a.amount_paise) FROM payment_allocations a JOIN payments p ON p.id = a.payment_id WHERE a.invoice_id = i.id AND p.status = 'ACTIVE'), 0) FROM invoices i WHERE i.party_id = ?1 AND i.status = 'ISSUED'").map_err(sqlite::error)?;
    let rows = statement
        .query_map([party_id], |row| {
            Ok((row.get::<_, i64>(0)?, row.get::<_, i64>(1)?))
        })
        .map_err(sqlite::error)?;
    let mut outstanding = 0_i128;
    for row in rows {
        let (total, paid) = row.map_err(sqlite::error)?;
        if total < 0 || paid < 0 || paid > total {
            return Err(
                "Stored invoice payment invariant failed. Stop and use the recovery guide.".into(),
            );
        }
        outstanding = outstanding
            .checked_add(i128::from(total) - i128::from(paid))
            .ok_or_else(|| "Party outstanding exceeds the supported money limit".to_string())?;
    }
    i64::try_from(outstanding)
        .map_err(|_| "Party outstanding exceeds the supported 64-bit money limit".into())
}

fn party(connection: &Connection, id: &str, business_id: &str) -> Result<Party, String> {
    connection.query_row("SELECT id, name, phone, address FROM parties WHERE id = ?1 AND business_id = ?2 AND is_active = 1", params![id, business_id], |row| Ok(Party { id: row.get(0)?, name: row.get(1)?, phone: row.get(2)?, address: row.get(3)?, outstanding_paise: "0".into() })).optional().map_err(sqlite::error)?.ok_or_else(|| "Party is missing or inactive; select an active Party".into())
}

fn map_item(row: &rusqlite::Row<'_>) -> rusqlite::Result<Item> {
    Ok(Item {
        id: row.get(0)?,
        name: row.get(1)?,
        unit: row.get(2)?,
        sale_rate_paise: row.get::<_, i64>(3)?.to_string(),
        qty_precision: row.get(4)?,
        brand: row.get(5)?,
        packing: row.get(6)?,
    })
}

fn item(connection: &Connection, id: &str, business_id: &str) -> Result<Item, String> {
    connection.query_row("SELECT id, name, unit, sale_rate_paise, qty_precision, brand, packing_description FROM items WHERE id = ?1 AND business_id = ?2 AND is_active = 1", params![id, business_id], map_item).optional().map_err(sqlite::error)?.ok_or_else(|| "Item is missing or inactive; select an active Item".into())
}

fn calculate(connection: &Connection, input: &InvoiceInput) -> Result<Totals, String> {
    billing::validate_header(input)?;
    let business = required_business(connection)?;
    party(connection, &input.party_id, &business.id)?;
    let lines = input
        .lines
        .iter()
        .map(|line| billing::line(line, &item(connection, &line.item_id, &business.id)?))
        .collect::<Result<Vec<_>, _>>()?;
    billing::totals(input, lines)
}

fn load_invoice(connection: &Connection, id: &str) -> Result<Invoice, String> {
    let result = connection.query_row("SELECT id, invoice_number, invoice_date, due_date, notes, party_id, party_name_snapshot, party_address_snapshot, party_phone_snapshot, business_id, business_name_snapshot, business_address_snapshot, business_phone_snapshot, revision, status, subtotal_paise, discount_paise, total_paise, discount_kind, discount_value FROM invoices WHERE id = ?1", [id], |row| {
        Ok((Invoice { id: row.get(0)?, invoice_number: row.get(1)?, invoice_date: row.get(2)?, due_date: row.get(3)?, notes: row.get(4)?, party_id: row.get(5)?, party_name: row.get(6)?, party_address: row.get(7)?, party_phone: row.get(8)?, business: Business { id: row.get(9)?, name: row.get(10)?, address: row.get(11)?, phone: row.get(12)? }, revision: row.get(13)?, status: row.get(14)?, lines: vec![], subtotal_paise: row.get::<_, i64>(15)?.to_string(), discount_paise: row.get::<_, i64>(16)?.to_string(), total_paise: row.get::<_, i64>(17)?.to_string(), received_paise: "0".into(), balance_paise: "0".into() }, DiscountInput { kind: row.get(18)?, value: row.get(19)? }))
    }).optional().map_err(sqlite::error)?.ok_or_else(|| "Invoice was not found".to_string())?;
    let (mut invoice, discount) = result;
    let rows = {
        let mut statement = connection.prepare("SELECT item_id, item_name_snapshot, unit_snapshot, brand_snapshot, packing_snapshot, packs_count, qty_per_pack_decimal, final_qty_decimal, rate_paise, line_amount_paise, qty_precision_snapshot FROM invoice_lines WHERE invoice_id = ?1 ORDER BY position").map_err(sqlite::error)?;
        let rows = statement
            .query_map([id], |row| {
                Ok((
                    InvoiceLine {
                        item_id: row.get(0)?,
                        item_name: row.get(1)?,
                        unit: row.get(2)?,
                        brand: row.get(3)?,
                        packing: row.get(4)?,
                        packs: row
                            .get::<_, Option<i64>>(5)?
                            .map(|packs| packs.to_string())
                            .unwrap_or_default(),
                        qty: row.get(6)?,
                        final_qty: row.get(7)?,
                        rate_paise: row.get::<_, i64>(8)?.to_string(),
                        amount_paise: row.get::<_, i64>(9)?.to_string(),
                    },
                    row.get::<_, u8>(10)?,
                ))
            })
            .map_err(sqlite::error)?;
        rows.collect::<Result<Vec<_>, _>>().map_err(sqlite::error)?
    };
    if rows.is_empty() {
        return Err("Stored invoice has no lines; use the recovery guide".into());
    }
    for (line, precision) in rows {
        let snapshot = Item {
            id: line.item_id.clone(),
            name: line.item_name.clone(),
            unit: line.unit.clone(),
            brand: line.brand.clone(),
            packing: line.packing.clone(),
            qty_precision: precision,
            sale_rate_paise: line.rate_paise.clone(),
        };
        let calculated = billing::line(
            &LineInput {
                item_id: line.item_id.clone(),
                packs: line.packs.clone(),
                qty: line.qty.clone(),
                rate_paise: line.rate_paise.clone(),
            },
            &snapshot,
        )?;
        if calculated != line {
            return Err("Stored invoice line invariant failed; use the recovery guide".into());
        }
        invoice.lines.push(line);
    }
    let received: i64 = connection.query_row("SELECT COALESCE(sum(a.amount_paise), 0) FROM payment_allocations a JOIN payments p ON p.id = a.payment_id WHERE a.invoice_id = ?1 AND p.status = 'ACTIVE'", [id], |row| row.get(0)).map_err(sqlite::error)?;
    let verification = InvoiceInput {
        idempotency_key: "load-verification".into(),
        party_id: invoice.party_id.clone(),
        invoice_date: invoice.invoice_date.clone(),
        due_date: invoice.due_date.clone(),
        notes: invoice.notes.clone(),
        lines: vec![],
        discount,
        received_paise: received.to_string(),
        payment_method: "Cash".into(),
        editor_state: None,
    };
    let checked = billing::totals(&verification, invoice.lines.clone())?;
    if checked.subtotal_paise != invoice.subtotal_paise
        || checked.discount_paise != invoice.discount_paise
        || checked.total_paise != invoice.total_paise
    {
        return Err("Stored invoice totals invariant failed; use the recovery guide".into());
    }
    invoice.received_paise = checked.received_paise;
    invoice.balance_paise = checked.balance_paise;
    Ok(invoice)
}
