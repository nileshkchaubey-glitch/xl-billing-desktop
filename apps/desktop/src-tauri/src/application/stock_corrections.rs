//! Manual stock corrections (#93, spec #48 section 4, FIN-13): Adjust Stock, Stock Count
//! and Fix Cost. Each save is one audited, immutable `stock_corrections` record with a
//! reason, dated today (India), replay-safe by idempotency key, and posted with
//! `domain::stock` math only. Old bills keep their frozen cost (owner answer 9a).
use super::{
    dto::*,
    stock::{stock_qty, today, CORRECTION},
    support::{audit, json, required_business, text},
    Backend,
};
use crate::{
    domain::{
        money, numbering,
        stock::{self as math, Balance},
    },
    infrastructure::{queries, sqlite, stock},
};
use rusqlite::{Transaction, TransactionBehavior};
use std::collections::BTreeSet;

const MAX_COUNT_LINES: usize = 500;
const MAX_CORRECTION_PAGE: i64 = 100;
const MAX_NOTE: usize = 200;
const KINDS: [&str; 4] = ["OPENING", "ADJUST", "COUNT", "FIX_COST"];

/// Fixed reason list (owner, 15 Dec). Stored text is the label, plus ": note" if given.
fn reason_text(code: &str, note: &str) -> Result<String, String> {
    let label = match code {
        "DAMAGED" => "Damaged",
        "LOST_MISSING" => "Lost/Missing",
        "COUNT_DIFFERENCE" => "Count difference",
        "OPENING_MISTAKE" => "Opening mistake",
        "OTHER" => "Other",
        _ => return Err(
            "Choose a reason: Damaged, Lost/Missing, Count difference, Opening mistake or Other"
                .into(),
        ),
    };
    let other = code == "OTHER";
    let note = text(note, "Reason note", MAX_NOTE, other).map_err(|_| {
        if other {
            format!("Reason Other needs a short text (1–{MAX_NOTE} characters)")
        } else {
            format!("Reason note must be at most {MAX_NOTE} characters")
        }
    })?;
    Ok(if note.is_empty() {
        label.into()
    } else {
        format!("{label}: {note}")
    })
}

/// Paise per unit with up to 3 decimals → millipaise per unit.
fn cost_rate(value: &str) -> Result<i64, String> {
    money::decimal(value.trim(), 3, "Cost rate")
}

/// Blank optional rates mean "no rate".
fn optional_rate(value: &Option<String>) -> Option<String> {
    value
        .as_deref()
        .map(str::trim)
        .filter(|v| !v.is_empty())
        .map(str::to_string)
}

fn balance_json(item: &Item, b: &Balance) -> Result<serde_json::Value, String> {
    Ok(serde_json::json!({
        "itemId": item.id,
        "itemName": item.name,
        "qty": stock::qty_text(b.qty_milli)?,
        "valuePaise": b.value_paise.to_string(),
        "unitCostMillipaise": b.unit_cost_millipaise.map(|v| v.to_string()),
        "costMissing": b.cost_missing,
    }))
}

/// One changed item: before and after balance, for the audit event.
struct Change {
    item: Item,
    before: Balance,
    after: Balance,
}

struct Saved {
    id: String,
    action: &'static str,
    changes: Vec<Change>,
}

/// Business and business date (today) of a correction; stock must have started.
pub(super) struct Context {
    business_id: String,
    date: String,
}

pub(super) fn context(tx: &Transaction<'_>) -> Result<Context, String> {
    let business = required_business(tx)?;
    let settings = stock::settings(tx, &business.id)?
        .ok_or("Stock has not started yet. Save opening stock first.")?;
    let date = today()?;
    if date < settings.start_date {
        return Err(format!(
            "Stock starts on {}. Corrections can be saved from that date.",
            settings.start_date
        ));
    }
    Ok(Context {
        business_id: business.id,
        date,
    })
}

struct Line<'a> {
    correction_id: &'a str,
    position: i64,
    entered_qty: Option<i64>,
    rate: Option<i64>,
    reason: &'a str,
}

/// Store the line, and post one ledger row when the correction changes the item.
fn post_line(
    tx: &Transaction<'_>,
    ctx: &Context,
    item: Item,
    before: Balance,
    change: math::Correction,
    line: Line<'_>,
    changes: &mut Vec<Change>,
) -> Result<(), String> {
    stock::insert_correction_line(
        tx,
        line.correction_id,
        line.position,
        &item.id,
        line.entered_qty,
        line.rate,
    )?;
    let (kind, status) = if change.qty_change_milli == 0 {
        ("COST_ADJUSTMENT", "EXACT")
    } else if before.cost_missing || change.after.cost_missing {
        ("ADJUSTMENT", "MISSING")
    } else {
        ("ADJUSTMENT", "EXACT")
    };
    stock::post(
        tx,
        stock::NewMovement {
            business_id: &ctx.business_id,
            item_id: &item.id,
            business_date: &ctx.date,
            kind,
            source_type: CORRECTION,
            source_id: line.correction_id,
            source_revision: 1,
            source_position: line.position,
            qty_milli: change.qty_change_milli,
            value_paise: change.value_change_paise,
            cost_status: status,
            after: change.after,
            reverses_id: None,
            reason: line.reason,
        },
    )?;
    changes.push(Change {
        item,
        before,
        after: change.after,
    });
    Ok(())
}

/// Counted qty → correction. A cost rate is only for added units.
fn count_change(
    item: &Item,
    before: Balance,
    counted: i64,
    rate: Option<i64>,
) -> Result<math::Correction, String> {
    let change = math::adjust_to_count(before, counted, rate)?;
    if rate.is_some() && change.qty_change_milli <= 0 {
        return Err(format!(
            "{}: a cost rate is used only when the count adds units",
            item.name
        ));
    }
    Ok(change)
}

/// Fix Cost of one Item inside the caller's transaction; a rate that changes nothing is refused.
fn fix_cost_in(
    tx: &Transaction<'_>,
    ctx: &Context,
    item_id: &str,
    rate: i64,
    reason: &str,
) -> Result<Saved, String> {
    let item = queries::item(tx, item_id, &ctx.business_id)?;
    let before = stock::balance(tx, &ctx.business_id, &item.id)?;
    let change = math::fix_cost(before, rate)?;
    if change.after == before {
        return Err(format!(
            "{}: average cost is already this rate. Nothing to fix.",
            item.name
        ));
    }
    let id = sqlite::id();
    stock::insert_correction(
        tx,
        stock::NewCorrection {
            id: &id,
            business_id: &ctx.business_id,
            kind: "FIX_COST",
            number: None,
            business_date: &ctx.date,
            reason,
        },
    )?;
    let mut changes = Vec::new();
    post_line(
        tx,
        ctx,
        item,
        before,
        change,
        Line {
            correction_id: &id,
            position: 0,
            entered_qty: None,
            rate: Some(rate),
            reason,
        },
        &mut changes,
    )?;
    Ok(Saved {
        id,
        action: "STOCK_COST_FIXED",
        changes,
    })
}

/// Fix Cost from the Item costs page (#243), whole paise per unit. The caller owns the
/// transaction and the replay check.
pub(super) fn fix_missing_cost(
    tx: &Transaction<'_>,
    ctx: &Context,
    item_id: &str,
    cost_paise: i64,
) -> Result<(), String> {
    let rate = cost_paise
        .checked_mul(1000)
        .ok_or("Cost rate exceeds the supported limit")?;
    let reason = reason_text("OTHER", "Cost entered on Item costs")?;
    let saved = fix_cost_in(tx, ctx, item_id, rate, &reason)?;
    audited(tx, ctx, &saved).map(|_| ())
}

/// The saved correction, with its audit event (balances before and after).
fn audited(tx: &Transaction<'_>, ctx: &Context, saved: &Saved) -> Result<StockCorrection, String> {
    let correction = stock::correction(tx, &saved.id)?;
    let balances = |pick: fn(&Change) -> &Balance| {
        saved
            .changes
            .iter()
            .map(|c| balance_json(&c.item, pick(c)))
            .collect::<Result<Vec<_>, String>>()
    };
    let (before, after) = (balances(|c| &c.before)?, balances(|c| &c.after)?);
    audit(
        tx,
        &ctx.business_id,
        "stock_correction",
        &saved.id,
        saved.action,
        Some(json(&serde_json::json!({ "balances": before }))?),
        &serde_json::json!({"correction":correction,"balances":after,"actor":"local-owner"}),
    )?;
    Ok(correction)
}

impl Backend {
    /// Shared save path: replay check, stock-started check, audit and replay record,
    /// all in one IMMEDIATE transaction. A failure rolls everything back, numbers included.
    fn save_correction(
        &self,
        key: &str,
        hash: &str,
        build: impl FnOnce(&Transaction<'_>, &Context) -> Result<Saved, String>,
    ) -> Result<StockCorrection, String> {
        let mut c = self.connection()?;
        let tx = c
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(sqlite::error)?;
        if let Some((previous, snapshot)) = stock::replay(&tx, key)? {
            if previous != hash {
                return Err("This request key already saved different stock data".into());
            }
            return serde_json::from_str(&snapshot)
                .map_err(|_| "Stored stock correction is unreadable".into());
        }
        let ctx = context(&tx)?;
        let saved_build = build(&tx, &ctx)?;
        let saved = audited(&tx, &ctx, &saved_build)?;
        stock::record_operation(&tx, key, hash, &saved_build.id, &json(&saved)?)?;
        tx.commit().map_err(sqlite::error)?;
        Ok(saved)
    }

    /// Adjust Stock: set one Item to the counted qty. Removed units leave at the current
    /// average; added units use the given rate, else the current average, else Cost missing.
    pub fn adjust_stock(&self, input: StockAdjustInput) -> Result<StockCorrection, String> {
        let input = StockAdjustInput {
            idempotency_key: text(&input.idempotency_key, "Request key", 128, true)?,
            item_id: text(&input.item_id, "Item", 128, true)?,
            counted_qty: input.counted_qty.trim().to_string(),
            cost_rate_paise: optional_rate(&input.cost_rate_paise),
            reason: input.reason.trim().to_string(),
            note: input.note.trim().to_string(),
        };
        let reason = reason_text(&input.reason, &input.note)?;
        let rate = input
            .cost_rate_paise
            .as_deref()
            .map(cost_rate)
            .transpose()?;
        let hash = sqlite::checksum(json(&("ADJUST_STOCK", &input))?.as_bytes());
        self.save_correction(&input.idempotency_key, &hash, |tx, ctx| {
            let item = queries::item(tx, &input.item_id, &ctx.business_id)?;
            let counted = stock_qty(&input.counted_qty, item.qty_precision, "Counted qty")?;
            let before = stock::balance(tx, &ctx.business_id, &item.id)?;
            let change = count_change(&item, before, counted, rate)?;
            if change.qty_change_milli == 0 {
                return Err(format!(
                    "{}: stock is already {} {}. Nothing to adjust.",
                    item.name,
                    stock::qty_text(counted)?,
                    item.unit
                ));
            }
            let id = sqlite::id();
            stock::insert_correction(
                tx,
                stock::NewCorrection {
                    id: &id,
                    business_id: &ctx.business_id,
                    kind: "ADJUST",
                    number: None,
                    business_date: &ctx.date,
                    reason: &reason,
                },
            )?;
            let mut changes = Vec::new();
            post_line(
                tx,
                ctx,
                item,
                before,
                change,
                Line {
                    correction_id: &id,
                    position: 0,
                    entered_qty: Some(counted),
                    rate,
                    reason: &reason,
                },
                &mut changes,
            )?;
            Ok(Saved {
                id,
                action: "STOCK_ADJUSTED",
                changes,
            })
        })
    }

    /// Stock Count: one numbered record (`SC/<FY>/0001`) for 1–500 counted Items. Each
    /// changed Item gets one ADJUSTMENT; unchanged lines are stored but post nothing;
    /// Items not in the count stay as they are (owner answer 8a).
    pub fn save_stock_count(&self, input: StockCountInput) -> Result<StockCorrection, String> {
        if input.lines.is_empty() || input.lines.len() > MAX_COUNT_LINES {
            return Err(format!(
                "Stock Count needs between 1 and {MAX_COUNT_LINES} item lines"
            ));
        }
        let input = StockCountInput {
            idempotency_key: text(&input.idempotency_key, "Request key", 128, true)?,
            reason: input.reason.trim().to_string(),
            note: input.note.trim().to_string(),
            lines: input
                .lines
                .iter()
                .map(|line| {
                    Ok(StockCountLineInput {
                        item_id: text(&line.item_id, "Item", 128, true)?,
                        counted_qty: line.counted_qty.trim().to_string(),
                        cost_rate_paise: optional_rate(&line.cost_rate_paise),
                    })
                })
                .collect::<Result<Vec<_>, String>>()?,
        };
        let reason = reason_text(&input.reason, &input.note)?;
        let rates = input
            .lines
            .iter()
            .map(|line| line.cost_rate_paise.as_deref().map(cost_rate).transpose())
            .collect::<Result<Vec<_>, String>>()?;
        let hash = sqlite::checksum(json(&("STOCK_COUNT", &input))?.as_bytes());
        self.save_correction(&input.idempotency_key, &hash, |tx, ctx| {
            let date = numbering::date(&ctx.date, "Business date")?;
            let prefix = numbering::stock_count_prefix(&numbering::financial_year(date));
            let serial = stock::next_count_serial(tx, &ctx.business_id, &prefix)?;
            let number = numbering::stock_count_number(&prefix, serial);
            let id = sqlite::id();
            stock::insert_correction(
                tx,
                stock::NewCorrection {
                    id: &id,
                    business_id: &ctx.business_id,
                    kind: "COUNT",
                    number: Some(&number),
                    business_date: &ctx.date,
                    reason: &reason,
                },
            )?;
            let mut seen = BTreeSet::new();
            let mut changes = Vec::new();
            for (position, (line, rate)) in input.lines.iter().zip(rates.iter()).enumerate() {
                let item = queries::item(tx, &line.item_id, &ctx.business_id)?;
                if !seen.insert(item.id.clone()) {
                    return Err(format!("{} is listed twice", item.name));
                }
                let counted = stock_qty(&line.counted_qty, item.qty_precision, "Counted qty")
                    .map_err(|e| format!("{}: {e}", item.name))?;
                let before = stock::balance(tx, &ctx.business_id, &item.id)?;
                let change = count_change(&item, before, counted, *rate)?;
                let line = Line {
                    correction_id: &id,
                    position: position as i64,
                    entered_qty: Some(counted),
                    rate: *rate,
                    reason: &reason,
                };
                if change.qty_change_milli == 0 {
                    // Counted = stock: kept on the record, nothing posted.
                    stock::insert_correction_line(
                        tx,
                        line.correction_id,
                        line.position,
                        &item.id,
                        line.entered_qty,
                        None,
                    )?;
                } else {
                    post_line(tx, ctx, item, before, change, line, &mut changes)?;
                }
            }
            Ok(Saved {
                id,
                action: "STOCK_COUNT_SAVED",
                changes,
            })
        })
    }

    /// Fix Cost: set one Item's average cost. Positive stock is revalued (difference is a
    /// COST_ADJUSTMENT); with 0 or negative stock only the rate for future estimates changes.
    pub fn fix_cost(&self, input: FixCostInput) -> Result<StockCorrection, String> {
        let input = FixCostInput {
            idempotency_key: text(&input.idempotency_key, "Request key", 128, true)?,
            item_id: text(&input.item_id, "Item", 128, true)?,
            cost_rate_paise: input.cost_rate_paise.trim().to_string(),
            reason: input.reason.trim().to_string(),
            note: input.note.trim().to_string(),
        };
        let reason = reason_text(&input.reason, &input.note)?;
        let rate = cost_rate(&input.cost_rate_paise)?;
        let hash = sqlite::checksum(json(&("FIX_COST", &input))?.as_bytes());
        self.save_correction(&input.idempotency_key, &hash, |tx, ctx| {
            fix_cost_in(tx, ctx, &input.item_id, rate, &reason)
        })
    }

    /// Stock corrections (opening included), newest first, each with lines and value change.
    pub fn list_stock_corrections(
        &self,
        filter: StockCorrectionFilter,
    ) -> Result<StockCorrectionPage, String> {
        if filter.offset < 0 || filter.limit < 1 || filter.limit > MAX_CORRECTION_PAGE {
            return Err(format!(
                "Stock correction page must have offset 0 or more and limit 1–{MAX_CORRECTION_PAGE}"
            ));
        }
        if let Some(kind) = filter.kind.as_deref() {
            if !KINDS.contains(&kind) {
                return Err("Correction kind must be OPENING, ADJUST, COUNT or FIX_COST".into());
            }
        }
        for date in [&filter.from_date, &filter.to_date].into_iter().flatten() {
            numbering::date(date, "Correction date")?;
        }
        let c = self.connection()?;
        let business = required_business(&c)?;
        stock::corrections(&c, &business.id, &filter)
    }
}
