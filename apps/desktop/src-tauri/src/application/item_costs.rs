//! Known cost of a sale line that stock cannot give (#242, FIN-19): saved with the bill as an
//! estimate, or filled later by the owner. A `SALE` ledger row with a cost always comes first
//! and never changes. Typed costs and fills are replay-safe by request key, kept in the audit
//! event of the request.
use super::{
    dto::*,
    support::{audit, json, required_business, text},
    Backend,
};
use crate::{
    domain::{money, numbering, purchase, stock::lot_cost},
    infrastructure::{item_costs as store, sqlite},
};
use rusqlite::{Connection, Transaction, TransactionBehavior};
use serde::{de::DeserializeOwned, Serialize};
use std::collections::{BTreeMap, BTreeSet};

const MAX_ITEMS: usize = 5000;
/// One whole unit in thousandths.
const UNIT: i64 = 1000;

/// What `qty_milli` of an item cost, and where that is known from.
#[derive(Clone, Copy)]
struct KnownCost {
    cost_paise: i64,
    qty_milli: i64,
    source: &'static str,
}

/// The item's cost on its newest active purchase bill where it is more than 0: total cost and
/// total qty, so nothing is rounded to a unit rate. An old bill uses the same share formula.
fn last_buy(
    c: &Connection,
    business_id: &str,
    item_id: &str,
) -> Result<Option<(KnownCost, String)>, String> {
    for bill in store::item_purchases(c, business_id, item_id)? {
        let lines = store::purchase_costs(c, &bill.id)?;
        let amounts: Vec<i64> = lines.iter().map(|l| l.amount_paise).collect();
        // Never stops a sale: a bill that cannot be shared is passed over.
        let Ok(shares) = purchase::line_costs(&amounts, bill.discount_paise, bill.charges_paise)
        else {
            continue;
        };
        let (mut cost, mut qty) = (0_i64, 0_i64);
        for (line, share) in lines.iter().zip(shares) {
            if line.item_id == item_id {
                cost = cost.saturating_add(line.cost_paise.unwrap_or(share));
                qty = qty.saturating_add(line.qty_milli);
            }
        }
        if cost > 0 {
            let known = KnownCost {
                cost_paise: cost,
                qty_milli: qty,
                source: "LAST_BUY",
            };
            return Ok(Some((known, bill.saved_at)));
        }
    }
    Ok(None)
}

/// The newer of the last real buy cost and the typed cost, by the time they were saved.
fn known_cost(
    c: &Connection,
    business_id: &str,
    item_id: &str,
) -> Result<Option<KnownCost>, String> {
    let typed = store::typed_cost(c, business_id, item_id)?.map(|(cost_paise, at)| {
        let known = KnownCost {
            cost_paise,
            qty_milli: UNIT,
            source: "TYPED",
        };
        (known, at)
    });
    Ok(match (last_buy(c, business_id, item_id)?, typed) {
        (Some((buy, bought)), Some((_, typed))) if bought > typed => Some(buy),
        (_, Some((typed, _))) => Some(typed),
        (buy, None) => buy.map(|(known, _)| known),
    })
}

/// Freeze the known cost of the lines that stock left without one. Runs in the transaction of
/// the bill. A line with nothing known gets no row: its cost is missing, never ₹0.
pub(super) fn freeze_sale(
    tx: &Transaction<'_>,
    business_id: &str,
    invoice: &Invoice,
    positions: &[usize],
) -> Result<(), String> {
    let mut known = BTreeMap::new();
    for position in positions {
        let line = &invoice.lines[*position];
        let item_id = line.item_id.as_str();
        if !known.contains_key(item_id) {
            known.insert(item_id, known_cost(tx, business_id, item_id)?);
        }
        let qty = money::decimal(&line.final_qty, 3, "Final Qty")?;
        let Some(cost) = known[item_id] else { continue };
        // A cost beyond the money limit stays missing; it never stops the bill.
        let Ok(cost_paise) = lot_cost(cost.cost_paise, cost.qty_milli, qty) else {
            continue;
        };
        store::insert(
            tx,
            store::NewCost {
                business_id,
                invoice_id: &invoice.id,
                revision: invoice.revision,
                position: *position as i64,
                version: 1,
                item_id,
                qty_milli: qty,
                cost_paise,
                source: cost.source,
            },
        )?;
    }
    Ok(())
}

/// Checked costs per item: each item once, more than ₹0 per unit.
fn item_costs(lines: &[ItemCostInput]) -> Result<Vec<(String, i64)>, String> {
    if lines.is_empty() || lines.len() > MAX_ITEMS {
        return Err(format!("Choose between 1 and {MAX_ITEMS} items"));
    }
    let mut seen = BTreeSet::new();
    lines
        .iter()
        .map(|line| {
            let item = text(&line.item_id, "Item", 128, true)?;
            let cost = money::paise(line.cost_paise.trim(), "Cost")?;
            if cost == 0 {
                return Err("Cost must be more than 0".into());
            }
            if !seen.insert(item.clone()) {
                return Err("An item is listed twice".into());
            }
            Ok((item, cost))
        })
        .collect()
}

struct Fill {
    from_date: String,
    costs: Vec<(String, i64)>,
    replace: bool,
}

fn checked_fill(input: &CostFillInput) -> Result<Fill, String> {
    let from_date = input.from_date.trim().to_string();
    numbering::date(&from_date, "Bills from")?;
    Ok(Fill {
        from_date,
        costs: item_costs(&input.lines)?,
        replace: input.replace_estimates,
    })
}

/// Every line this fill changes, with its new cost. Lines with a known stock cost or a last
/// buy cost are never listed; a typed or filled cost only on request, and only if it differs.
fn fill_lines<'a>(
    c: &Connection,
    business_id: &str,
    fill: &'a Fill,
) -> Result<Vec<(&'a str, store::OpenLine, i64)>, String> {
    let mut result = Vec::new();
    for (item_id, unit_cost) in &fill.costs {
        store::check_item(c, business_id, item_id)?;
        for line in store::open_lines(c, business_id, item_id, &fill.from_date)? {
            let cost = lot_cost(*unit_cost, UNIT, line.qty_milli)?;
            if line.version == 0 || (fill.replace && line.cost_paise != Some(cost)) {
                result.push((item_id.as_str(), line, cost));
            }
        }
    }
    Ok(result)
}

fn counts(lines: &[(&str, store::OpenLine, i64)]) -> CostFillResult {
    let bills: BTreeSet<_> = lines.iter().map(|(_, l, _)| &l.invoice_id).collect();
    CostFillResult {
        bills: bills.len() as i64,
        lines: lines.len() as i64,
    }
}

impl Backend {
    /// Runs one cost request in one IMMEDIATE transaction. The same key and data returns the
    /// first answer and writes nothing.
    fn cost_request<T: Serialize + DeserializeOwned>(
        &self,
        key: &str,
        action: &str,
        input: &impl Serialize,
        run: impl FnOnce(&Transaction<'_>, &str) -> Result<T, String>,
    ) -> Result<T, String> {
        let key = text(key, "Request key", 128, true)?;
        let hash = sqlite::checksum(json(&(action, input))?.as_bytes());
        let mut c = self.connection()?;
        let tx = c
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(sqlite::error)?;
        let business = required_business(&tx)?;
        if let Some((previous, result)) = store::request(&tx, &business.id, &key)? {
            if previous != hash {
                return Err("This request key already saved different costs".into());
            }
            return serde_json::from_str(&result).map_err(|_| "Saved costs are unreadable".into());
        }
        let result = run(&tx, &business.id)?;
        audit(
            &tx,
            &business.id,
            store::REQUEST,
            &key,
            action,
            None,
            &serde_json::json!({"requestHash":hash,"input":input,"result":result,"actor":"local-owner"}),
        )?;
        tx.commit().map_err(sqlite::error)?;
        Ok(result)
    }

    /// Save the cost per unit of items without a known stock cost. Used for the next bills;
    /// saved bills change only through a fill.
    pub fn save_typed_costs(&self, input: TypedCostsInput) -> Result<Vec<TypedCost>, String> {
        let costs = item_costs(&input.lines)?;
        self.cost_request(
            &input.idempotency_key,
            "TYPED_COSTS_SAVED",
            &costs,
            |tx, business| {
                let now = sqlite::timestamp();
                costs
                    .iter()
                    .map(|(item_id, cost)| {
                        store::check_item(tx, business, item_id)?;
                        let before = store::typed_cost(tx, business, item_id)?;
                        store::save_typed_cost(tx, business, item_id, *cost, &now)?;
                        let saved = |cost: i64, at: String| TypedCost {
                            item_id: item_id.clone(),
                            cost_paise: cost.to_string(),
                            saved_at: at,
                        };
                        let before = before.map(|(cost, at)| json(&saved(cost, at)));
                        let after = saved(*cost, now.clone());
                        let action = "TYPED_COST_SAVED";
                        let before = before.transpose()?;
                        audit(tx, business, "item", item_id, action, before, &after)?;
                        Ok(after)
                    })
                    .collect()
            },
        )
    }

    /// How many bills and lines a fill would change; writes nothing.
    pub fn preview_cost_fill(&self, input: CostFillInput) -> Result<CostFillResult, String> {
        let fill = checked_fill(&input)?;
        let c = self.connection()?;
        let business = required_business(&c)?;
        Ok(counts(&fill_lines(&c, &business.id, &fill)?))
    }

    /// Give these costs to saved bills from a date (owner answer 1A), all or nothing. The old
    /// row stays; the new version counts.
    pub fn fill_costs(&self, input: SaveCostFillInput) -> Result<CostFillResult, String> {
        let fill = checked_fill(&input.fill)?;
        let intent = (&fill.from_date, &fill.costs, fill.replace);
        self.cost_request(
            &input.idempotency_key,
            "SALE_COSTS_FILLED",
            &intent,
            |tx, business_id| {
                let lines = fill_lines(tx, business_id, &fill)?;
                for (item_id, line, cost_paise) in &lines {
                    store::insert(
                        tx,
                        store::NewCost {
                            business_id,
                            invoice_id: &line.invoice_id,
                            revision: line.revision,
                            position: line.position,
                            version: line.version + 1,
                            item_id,
                            qty_milli: line.qty_milli,
                            cost_paise: *cost_paise,
                            source: "FILLED",
                        },
                    )?;
                }
                Ok(counts(&lines))
            },
        )
    }
}
