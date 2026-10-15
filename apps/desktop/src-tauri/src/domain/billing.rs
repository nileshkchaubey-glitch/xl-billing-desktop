use super::{money, numbering};
use crate::application::dto::*;

pub fn validate_header(input: &InvoiceInput) -> Result<(), String> {
    if input.idempotency_key.trim().is_empty() || input.idempotency_key.len() > 128 {
        return Err("A request idempotency key of 1–128 bytes is required".into());
    }
    if input.party_id.is_empty() {
        return Err("Select a Party".into());
    }
    if input.lines.is_empty() || input.lines.len() > 500 {
        return Err("Invoice needs between 1 and 500 item lines".into());
    }
    if input.notes.len() > 4000 {
        return Err("Notes must be at most 4000 bytes".into());
    }
    let date = numbering::date(&input.invoice_date, "Invoice date")?;
    if let Some(due) = &input.due_date {
        if numbering::date(due, "Due date")? < date {
            return Err("Due date cannot be before invoice date".into());
        }
    }
    if !["Cash", "Bank", "UPI", "Other"].contains(&input.payment_method.as_str()) {
        return Err("Choose a valid payment method".into());
    }
    Ok(())
}

pub fn line(input: &LineInput, item: &Item) -> Result<InvoiceLine, String> {
    let packs = money::packs(&input.packs)?;
    let qty = money::quantity(&input.qty, item.qty_precision)?;
    let final_qty = qty
        .checked_mul(packs.unwrap_or(1))
        .ok_or_else(|| "Final Qty exceeds the supported limit".to_string())?;
    let rate = money::paise(&input.rate_paise, "Rate")?;
    let amount = money::rounded_product(final_qty, rate)?;
    Ok(InvoiceLine {
        item_id: item.id.clone(),
        item_name: item.name.clone(),
        unit: item.unit.clone(),
        brand: item.brand.clone(),
        packing: item.packing.clone(),
        packs: packs.map(|v| v.to_string()).unwrap_or_default(),
        qty: money::display_decimal(qty, 3),
        final_qty: money::display_decimal(final_qty, 3),
        rate_paise: rate.to_string(),
        amount_paise: amount.to_string(),
    })
}

pub fn totals(input: &InvoiceInput, lines: Vec<InvoiceLine>) -> Result<Totals, String> {
    let subtotal = lines.iter().try_fold(0_i64, |sum, line| {
        sum.checked_add(money::paise(&line.amount_paise, "Amount")?)
            .ok_or_else(|| "Invoice subtotal exceeds the supported money limit".to_string())
    })?;
    let discount = match input.discount.kind.as_str() {
        "AMOUNT" => money::paise(&input.discount.value, "Discount")?,
        "PERCENT" => money::percentage_discount(subtotal, &input.discount.value)?,
        _ => return Err("Discount must be AMOUNT or PERCENT".into()),
    };
    if discount > subtotal {
        return Err("Discount cannot exceed subtotal".into());
    }
    let total = subtotal - discount;
    let received = money::paise(&input.received_paise, "Received")?;
    if received > total {
        return Err(
            "Received cannot exceed invoice total; customer advances are not supported".into(),
        );
    }
    Ok(Totals {
        lines,
        subtotal_paise: subtotal.to_string(),
        discount_paise: discount.to_string(),
        total_paise: total.to_string(),
        received_paise: received.to_string(),
        balance_paise: (total - received).to_string(),
    })
}

/// Fingerprint only canonical submitted intent, independent of changing master records.
pub fn canonical(input: &InvoiceInput) -> Result<InvoiceInput, String> {
    validate_header(input)?;
    let mut normalized = input.clone();
    normalized.editor_state = None;
    normalized.received_paise = money::paise(&input.received_paise, "Received")?.to_string();
    normalized.discount.value = match input.discount.kind.as_str() {
        "AMOUNT" => money::paise(&input.discount.value, "Discount")?.to_string(),
        "PERCENT" => {
            let amount = money::decimal(&input.discount.value, 2, "Discount percent")?;
            if amount > 10000 {
                return Err("Discount percent cannot exceed 100".into());
            }
            money::display_decimal(amount, 2)
        }
        _ => return Err("Discount must be AMOUNT or PERCENT".into()),
    };
    for line in &mut normalized.lines {
        line.packs = money::packs(&line.packs)?
            .map(|p| p.to_string())
            .unwrap_or_default();
        line.qty = money::display_decimal(money::quantity(&line.qty, 3)?, 3);
        line.rate_paise = money::paise(&line.rate_paise, "Rate")?.to_string();
    }
    Ok(normalized)
}
