//! Version-two posting policy over checksummed, reconciled legacy evidence.
//! Saved final quantities are snapshots; they never enter modern billing maths.
use super::legacy_import::{
    fixed, optional_money, required_money, text, timestamp_date, LegacyImportPlan,
};
use crate::contracts::*;
use crate::domain::numbering;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::BTreeSet;

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LegacySettlement {
    pub source_id: String,
    pub date: String,
    pub amount_paise: String,
    pub source_mode: String,
    pub note: String,
    pub non_cash: bool,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LegacyInvoicePlan {
    pub collection: String,
    pub invoice: Invoice,
    pub settlements: Vec<LegacySettlement>,
    pub state_date: Option<String>,
}

pub fn prepare(plan: &mut LegacyImportPlan, independent_approved: bool) -> Result<(), String> {
    plan.independent_openings_approved = independent_approved;
    plan.warnings
        .retain(|w| !w.starts_with("History is archived only"));
    plan.warnings.push("Verified invoices and cash receipts join regular Sales and Payments. Source snapshots are immutable; invoice debt is never copied into openings. Contacts are the export-time profile, not proven issue-time addresses.".into());
    let mut independent = 0_i64;
    for party in &plan.parties {
        let amount =
            crate::domain::money::paise(&party.opening_paise, "Independent source opening")?;
        independent = independent
            .checked_add(amount)
            .ok_or("Independent opening total overflow")?;
    }
    plan.opening_total_paise = independent.to_string();
    if independent > 0 && !independent_approved {
        plan.errors.push("Independent Party opening debt requires source reconciliation and explicit approval below. Confirm it is not represented by any imported invoice, then validate again.".into());
    }
    plan.warnings.push("New Desktop invoices keep the existing XL financial-year series. Matching imported XL numbers are reserved; legacy prefixes and counters are not activated. Original historical invoice numbers remain unchanged.".into());
    let party_ids: BTreeSet<_> = plan.parties.iter().map(|p| p.source_id.clone()).collect();
    let mut seen = BTreeSet::new();
    let mut references = BTreeSet::new();
    let mut payment_ids = BTreeSet::new();
    let mut cash_total = 0_i64;
    let histories = plan.history.clone();
    for history in histories
        .iter()
        .filter(|h| ["invoices", "invoice_recycle"].contains(&h.collection.as_str()))
    {
        if !seen.insert(history.source_id.clone()) {
            plan.errors.push(format!("Source conflict: invoice {} appears in active and recycled collections; resolve it in the source before exporting",history.source_id));
            continue;
        }
        if !references.insert(history.reference.trim().to_lowercase()) {
            plan.errors.push(format!(
                "Duplicate invoice number across source collections: {}",
                history.reference
            ));
            continue;
        }
        if history.status != "active"
            && !history
                .body
                .get(if history.status == "deleted" {
                    "deletedAt"
                } else {
                    "cancelledAt"
                })
                .is_some_and(|v| v.is_string() && v != "")
        {
            plan.warnings.push(format!("Invoice {} has no cancellation timestamp; it remains inactive. The source-state statement entry uses the migration cutoff; reports as of earlier dates are blocked because the original cancellation day is unknown.",history.reference));
        }
        let mut party_id = history.party_source_id.clone().unwrap_or_default();
        if !party_ids.contains(&party_id) {
            if let Some(mapped) = plan
                .party_mappings
                .get(&history.source_id)
                .filter(|p| party_ids.contains(*p))
            {
                party_id = mapped.clone();
            } else if !plan
                .party_resolutions
                .iter()
                .any(|p| p.invoice_source_id == history.source_id)
            {
                plan.party_resolutions
                    .push(super::legacy_import::LegacyPartyResolution {
                        invoice_source_id: history.source_id.clone(),
                        reference: history.reference.clone(),
                        source_party_id: history.party_source_id.clone(),
                        party_name: history.party_name.clone(),
                        outstanding_paise: if history.status == "active" {
                            (history
                                .total_paise
                                .parse::<i64>()
                                .map_err(|_| "Invalid total")?
                                - history
                                    .paid_paise
                                    .parse::<i64>()
                                    .map_err(|_| "Invalid paid")?)
                            .to_string()
                        } else {
                            "0".into()
                        },
                        mapped_party_source_id: None,
                    });
                plan.errors.push(format!("Invoice {} requires an explicit verified Party mapping for integrated history; no identity will be guessed",history.reference));
            }
        }
        let parsed = parse_invoice(plan, history, &party_id, &mut payment_ids);
        match parsed {
            Ok(invoice) => {
                if history.status == "active" {
                    for p in invoice.settlements.iter().filter(|p| !p.non_cash) {
                        cash_total = cash_total
                            .checked_add(
                                p.amount_paise
                                    .parse::<i64>()
                                    .map_err(|_| "Invalid receipt")?,
                            )
                            .ok_or("Cash total overflow")?;
                    }
                }
                plan.unified_invoices.push(invoice);
            }
            Err(error) => plan
                .errors
                .push(format!("Invoice {}: {error}", history.reference)),
        }
    }
    for party in &plan.parties {
        let mut debt = i128::from(crate::domain::money::paise(
            &party.opening_paise,
            "Independent source debt",
        )?);
        for invoice in plan
            .unified_invoices
            .iter()
            .filter(|i| i.invoice.party_id == party.source_id)
        {
            debt += i128::from(crate::domain::money::paise(
                &invoice.invoice.balance_paise,
                "Imported invoice debt",
            )?);
        }
        if debt > i128::from(i64::MAX) {
            plan.errors.push(format!("Party {} combined invoice and independent debt exceeds supported signed 64-bit paise",party.source_id));
        }
    }
    plan.source_paid_paise = cash_total.to_string();
    Ok(())
}

fn decimal(value: &Value, precision: u32) -> Result<String, String> {
    let n = fixed(value, precision)?;
    if precision == 0 {
        return Ok(n.to_string());
    }
    let scale = 10_i64.pow(precision);
    let result = format!(
        "{}.{:0width$}",
        n / scale,
        n % scale,
        width = precision as usize
    );
    Ok(result
        .trim_end_matches('0')
        .trim_end_matches('.')
        .to_owned())
}
fn alias_text(row: &Value, canonical: &str, alias: &str, max: usize) -> Result<String, String> {
    let first = text(row, canonical, max, false)?;
    let second = text(row, alias, max, false)?;
    if !first.is_empty() && !second.is_empty() && first != second {
        return Err(format!("Conflicting saved {canonical}/{alias} snapshots"));
    }
    Ok(if first.is_empty() { second } else { first })
}
fn parse_invoice(
    plan: &LegacyImportPlan,
    history: &super::legacy_import::LegacyHistory,
    party_id: &str,
    payment_ids: &mut BTreeSet<String>,
) -> Result<LegacyInvoicePlan, String> {
    desktop_number_reservation(&history.reference)?;
    let row = &history.body;
    let date = history
        .date
        .clone()
        .ok_or("Saved invoice date is required")?;
    let mut settlements = Vec::new();
    let mut settled = 0_i64;
    let mut non_cash = 0_i64;
    if let Some(records) = row.get("payments").and_then(Value::as_array) {
        for (position, p) in records.iter().enumerate() {
            let amount = required_money(p, "amt")?;
            if amount == 0 {
                return Err("Zero payment entries require source review".into());
            }
            let payment_date = text(p, "date", 10, true)?;
            numbering::date(&payment_date, "Legacy payment date")?;
            if payment_date < date || payment_date > plan.cutoff {
                return Err("Payment date is outside invoice/cutoff dates".into());
            }
            let source_id = match p.get("id").and_then(Value::as_str) {
                Some(id) => {
                    if !payment_ids.insert(id.to_owned()) {
                        return Err("Duplicate payment identifier across invoices; resolve source association".into());
                    }
                    format!("id:{id}")
                }
                None => format!("entry:{position}"),
            };
            let mode = text(p, "mode", 80, false)?;
            let discount = mode == "Discount";
            if discount {
                non_cash = non_cash
                    .checked_add(amount)
                    .ok_or("Adjustment total overflow")?;
            }
            settled = settled
                .checked_add(amount)
                .ok_or("Settlement total overflow")?;
            settlements.push(LegacySettlement {
                source_id,
                date: payment_date,
                amount_paise: amount.to_string(),
                source_mode: mode,
                note: text(p, "note", 4000, false)?,
                non_cash: discount,
            });
        }
    }
    let total = required_money(row, "total")?;
    if settled != optional_money(row, "paid")? {
        return Err("Paid aggregate has no matching embedded transaction evidence. Resolve missing receipt dates/modes in the legacy application and export again; no receipts were invented.".into());
    }
    if settled > total {
        return Err("Settlements exceed saved total".into());
    }
    let mut subtotal = if row.get("subtotal").is_some() {
        required_money(row, "subtotal")?
    } else {
        total
    };
    let discount = optional_money(row, "discount")?;
    total
        .checked_add(discount)
        .ok_or("Source gross total exceeds supported money range")?;
    let tax = optional_money(row, "taxAmt")?;
    let mut lines = Vec::new();
    let mut unresolved = Vec::new();
    for (position, line) in row
        .get("items")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .enumerate()
    {
        let item_id = text(line, "itemId", 128, false)?;
        let master = plan.items.iter().find(|i| i.source_id == item_id);
        if master.is_none() {
            unresolved.push(position + 1);
        }
        let name = text(line, "name", 160, false)?;
        let description = text(line, "description", 160, false)?;
        let item_name = if !name.is_empty() {
            name
        } else if !description.is_empty() {
            description
        } else {
            master.map(|i|i.name.clone()).ok_or("Missing Item reference also lacks saved description; restore the source description")?
        };
        let mode = line
            .get("quantityMode")
            .and_then(Value::as_str)
            .unwrap_or("direct");
        let packs = if mode == "packs" {
            match line.get("packCount") {
                Some(Value::String(s)) if s.is_empty() => "1".into(),
                Some(v) if !v.is_null() => decimal(v, 0)?,
                _ => "1".into(),
            }
        } else {
            line.get("packCount")
                .filter(|v| !v.is_null())
                .map(|v| {
                    v.as_str()
                        .map(str::to_owned)
                        .unwrap_or_else(|| v.to_string())
                })
                .unwrap_or_default()
        };
        let qty = decimal(
            line.get(if mode == "packs" { "qtyPerPack" } else { "qty" })
                .ok_or("Missing saved quantity")?,
            3,
        )?;
        let amount = if line.get("amt").is_some() {
            required_money(line, "amt")?
        } else {
            required_money(line, "amount")?
        };
        let unit = text(line, "unit", 40, false)?;
        lines.push(InvoiceLine {
            item_id,
            item_name,
            unit: if unit.is_empty() {
                master.map(|i| i.unit.clone()).unwrap_or_default()
            } else {
                unit
            },
            brand: alias_text(line, "colour", "brand", 160)?,
            packing: alias_text(line, "packType", "packing", 160)?,
            packs,
            qty,
            final_qty: decimal(line.get("qty").ok_or("Missing saved final quantity")?, 3)?,
            rate_paise: required_money(line, "rate")?.to_string(),
            amount_paise: amount.to_string(),
        });
    }
    if row.get("subtotal").is_none() && !lines.is_empty() {
        subtotal = lines.iter().try_fold(0_i64, |sum, line| {
            sum.checked_add(
                line.amount_paise
                    .parse::<i64>()
                    .map_err(|_| "Invalid saved line amount")?,
            )
            .ok_or("Source subtotal overflow")
        })?;
    }
    let party = plan.parties.iter().find(|p| p.source_id == party_id);
    let source_party = plan
        .history
        .iter()
        .find(|h| h.collection == "parties" && h.source_id == party_id)
        .map(|h| &h.body);
    let due = alias_text(row, "due", "dueDate", 10)?;
    if !due.is_empty() {
        numbering::date(&due, "Legacy due date")?;
        if due < date {
            return Err("Due date precedes invoice".into());
        }
    }
    let state_date = if history.status == "active" {
        None
    } else {
        let at = text(
            row,
            if history.status == "deleted" {
                "deletedAt"
            } else {
                "cancelledAt"
            },
            80,
            false,
        )?;
        if at.is_empty() {
            None
        } else {
            let at = timestamp_date(&at)?.format("%Y-%m-%d").to_string();
            if at < date || at > plan.cutoff {
                return Err("Cancellation/deletion date conflicts with invoice/cutoff".into());
            }
            if settlements.iter().any(|p| p.date > at) {
                return Err(
                    "Payment follows cancellation/deletion; reconcile source history".into(),
                );
            }
            Some(at)
        }
    };
    let notes = [
        text(row, "notes", 4000, false)?,
        text(row, "note", 4000, false)?,
    ]
    .into_iter()
    .filter(|s| !s.is_empty())
    .collect::<Vec<_>>()
    .join("\n");
    Ok(LegacyInvoicePlan {
        collection: history.collection.clone(),
        state_date,
        settlements,
        invoice: Invoice {
            id: String::new(),
            invoice_number: history.reference.clone(),
            invoice_date: date,
            due_date: if due.is_empty() { None } else { Some(due) },
            notes,
            party_id: party_id.into(),
            party_name: if history.party_name.is_empty() {
                party.map(|p| p.name.clone()).unwrap_or_default()
            } else {
                history.party_name.clone()
            },
            party_address: source_party
                .map(|p| text(p, "address", 2000, false))
                .transpose()?
                .unwrap_or_default(),
            party_phone: source_party
                .map(|p| text(p, "phone", 80, false))
                .transpose()?
                .unwrap_or_default(),
            business: Business {
                id: String::new(),
                name: plan.business.name.clone(),
                address: plan.business.address.clone(),
                phone: plan.business.phone.clone(),
            },
            revision: 1,
            status: if history.status == "active" {
                "ISSUED"
            } else {
                "CANCELLED"
            }
            .into(),
            lines,
            subtotal_paise: subtotal.to_string(),
            discount_paise: discount.to_string(),
            total_paise: total.to_string(),
            received_paise: (settled - non_cash).to_string(),
            balance_paise: if history.status == "active" {
                (total - settled).to_string()
            } else {
                "0".into()
            },
            imported: Some(ImportedInvoiceInfo {
                source_id: history.source_id.clone(),
                batch_id: String::new(),
                source_version: "xl-billing-private/v1".into(),
                source_state: history.status.clone(),
                source_balance_paise: (total - settled).to_string(),
                source_paid_paise: settled.to_string(),
                tax_paise: tax.to_string(),
                settlement_discount_paise: non_cash.to_string(),
                payment_terms: text(row, "paymentType", 160, false)?,
                dispatch_status: text(row, "dispatchStatus", 80, false)?,
                unresolved_item_lines: unresolved,
            }),
        },
    })
}

/// Reserve only references that can collide with the existing Desktop formatter.
/// The reference's year can differ from the original business date; never rename it.
pub fn desktop_number_reservation(reference: &str) -> Result<Option<(String, i64)>, String> {
    let parts: Vec<_> = reference.split('/').collect();
    if parts.len() != 3
        || !parts[0].eq_ignore_ascii_case("XL")
        || parts[1].len() != 7
        || !parts[1].bytes().enumerate().all(|(i, b)| {
            if i == 4 {
                b == b'-'
            } else {
                b.is_ascii_digit()
            }
        })
        || parts[2].len() < 6
        || !parts[2].bytes().all(|b| b.is_ascii_digit())
    {
        return Ok(None);
    }
    let year = match parts[1][..4].parse::<u32>() {
        Ok(year) if (1899..=9998).contains(&year) => year,
        _ => return Ok(None),
    };
    if parts[1] != format!("{year}-{:02}", (year + 1) % 100) {
        return Ok(None);
    }
    let next=parts[2].parse::<i64>().ok().and_then(|n|n.checked_add(1)).ok_or("Matching source XL invoice number exhausts the supported series; resolve numbering before importing")?;
    Ok(Some((parts[1].into(), next)))
}
#[cfg(test)]
mod numbering_tests {
    use super::desktop_number_reservation;
    #[test]
    fn reserves_case_insensitive_reference_year_without_changing_legacy_identifiers() {
        assert_eq!(
            desktop_number_reservation("xl/2027-28/000007").unwrap(),
            Some(("2027-28".into(), 8))
        );
        assert_eq!(desktop_number_reservation("INV-000007").unwrap(), None);
        assert_eq!(
            desktop_number_reservation("XL/2027-99/000007").unwrap(),
            None
        );
        assert!(desktop_number_reservation("XL/2027-28/9223372036854775807").is_err());
    }
}
