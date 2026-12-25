//! Known cost of a sale line that stock cannot give (#242, FIN-19): saved with the bill as an
//! estimate, or filled later by the owner. A `SALE` ledger row with a cost always comes first
//! and never changes. Typed costs and fills are replay-safe by request key, kept in the audit
//! event of the request. Also the Item costs page (#243).
use super::{
    dto::*,
    stock::today,
    stock_corrections,
    support::{audit, json, required_business, text},
    Backend,
};
use crate::{
    domain::{
        money, numbering, profit, purchase,
        stock::{lot_cost, unit_cost},
    },
    infrastructure::{item_costs as store, profit as sales, queries, sqlite, stock},
};
use rusqlite::{Connection, Transaction, TransactionBehavior};
use serde::{de::DeserializeOwned, Serialize};
use std::collections::{BTreeMap, BTreeSet, HashMap};

const MAX_ITEMS: usize = 5000;
/// Days of sale on the Item costs page, today included.
const SALE_DAYS: u64 = 30;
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

/// What stock knows about the cost of an item.
#[derive(Clone, Copy, PartialEq, Eq)]
enum StockCost {
    /// No stock row yet: a typed cost can be used.
    NoStock,
    /// Stock rows but no cost, until Fix Cost. `blocks`: units without a cost are in stock now
    /// (Cost missing in the stock reports), or were sold out and left an average of ₹0. Then
    /// a known cost is not enough: stock itself needs one.
    Missing { blocks: bool },
    /// Average cost per unit, in millipaise.
    Average(i64),
}

fn stock_cost(c: &Connection, business_id: &str, item_id: &str) -> Result<StockCost, String> {
    let balance = stock::balance(c, business_id, item_id)?;
    // Free goods in stock cost ₹0; without stock an average of ₹0 says nothing.
    let zero = balance.unit_cost_millipaise == Some(0) && balance.qty_milli <= 0;
    Ok(match balance.unit_cost_millipaise {
        Some(average) if !balance.cost_missing && !zero => StockCost::Average(average),
        _ if stock::item_history(c, business_id, item_id)?.0 => StockCost::Missing {
            blocks: balance.cost_missing || zero,
        },
        _ => StockCost::NoStock,
    })
}

/// The cost a new bill uses now: the stock average, else the known cost.
fn cost_now(
    c: &Connection,
    business_id: &str,
    item_id: &str,
) -> Result<(StockCost, Option<KnownCost>), String> {
    let stock = stock_cost(c, business_id, item_id)?;
    let known = match stock {
        // Millipaise of one unit = paise of 1,000 units, so nothing is rounded.
        StockCost::Average(average) => Some(KnownCost {
            cost_paise: average,
            qty_milli: UNIT * 1000,
            source: "STOCK",
        }),
        _ => known_cost(c, business_id, item_id)?,
    };
    Ok((stock, known))
}

/// Items whose typed cost is newer than their last real buy, for the prefill of Opening stock.
pub(super) fn newer_typed_costs(
    c: &Connection,
    business_id: &str,
) -> Result<HashMap<String, i64>, String> {
    let mut result = HashMap::new();
    for item_id in store::typed_items(c, business_id)? {
        if let Some(KnownCost {
            cost_paise,
            source: "TYPED",
            ..
        }) = known_cost(c, business_id, &item_id)?
        {
            result.insert(item_id, cost_paise);
        }
    }
    Ok(result)
}

/// The cost that was filled for this item on the bill before its edit. The saved line cost is
/// rounded, so when the cost of now gives the same line cost, that exact one is used.
fn filled_before(
    c: &Connection,
    business_id: &str,
    invoice: &Invoice,
    item_id: &str,
) -> Result<Option<KnownCost>, String> {
    let old = store::filled_before(c, &invoice.id, invoice.revision, item_id)?;
    let Some((cost_paise, qty_milli)) = old.filter(|(cost, _)| *cost > 0) else {
        return Ok(None);
    };
    let same = |now: &KnownCost| {
        lot_cost(now.cost_paise, now.qty_milli, qty_milli).is_ok_and(|cost| cost == cost_paise)
    };
    let (_, now) = cost_now(c, business_id, item_id)?;
    let exact = now.filter(same).map(|now| (now.cost_paise, now.qty_milli));
    let (cost_paise, qty_milli) = exact.unwrap_or((cost_paise, qty_milli));
    Ok(Some(KnownCost {
        cost_paise,
        qty_milli,
        source: "FILLED",
    }))
}

/// Freeze the known cost of the lines that stock left without one. Runs in the transaction of
/// the bill. An edit keeps the cost that the owner filled for the old revision. A line with
/// nothing known gets no row: its cost is missing, never ₹0.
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
            let cost = match filled_before(tx, business_id, invoice, item_id)? {
                Some(filled) => Some(filled),
                None => known_cost(tx, business_id, item_id)?,
            };
            known.insert(item_id, cost);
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

/// Costs for saved bills from a date. No costs: every item gives the cost it has now.
struct Fill {
    from_date: String,
    costs: Option<Vec<(String, i64)>>,
    replace: bool,
}

fn fill_date(value: &str) -> Result<String, String> {
    let from_date = value.trim().to_string();
    numbering::date(&from_date, "Bills from")?;
    Ok(from_date)
}

fn checked_fill(input: &CostFillInput) -> Result<Fill, String> {
    if input.known_costs && (!input.lines.is_empty() || input.replace_estimates) {
        return Err("Known costs fill only bills without a cost, with no typed costs".into());
    }
    Ok(Fill {
        from_date: fill_date(&input.from_date)?,
        costs: (!input.known_costs)
            .then(|| item_costs(&input.lines))
            .transpose()?,
        replace: input.replace_estimates,
    })
}

struct FillLine {
    item_id: String,
    line: store::OpenLine,
    cost_paise: i64,
}

/// What a fill changes, and its counts.
struct Planned {
    lines: Vec<FillLine>,
    counts: CostFillResult,
}

/// Every line this fill changes, with its new cost. Lines with a known stock cost or a last
/// buy cost are never listed; a typed or filled cost only on request, and only if it differs.
fn plan_fill(c: &Connection, business_id: &str, fill: &Fill) -> Result<Planned, String> {
    let costs = match &fill.costs {
        Some(costs) => costs
            .iter()
            .map(|(item_id, cost_paise)| {
                store::check_item(c, business_id, item_id)?;
                let typed = KnownCost {
                    cost_paise: *cost_paise,
                    qty_milli: UNIT,
                    source: "FILLED",
                };
                Ok((item_id.clone(), typed))
            })
            .collect::<Result<Vec<_>, String>>()?,
        None => {
            let mut costs = Vec::new();
            for item_id in store::open_items(c, business_id, &fill.from_date)? {
                // A cost of ₹0 is never given to an old bill.
                if let (_, Some(cost)) = cost_now(c, business_id, &item_id)? {
                    if cost.cost_paise > 0 {
                        costs.push((item_id, cost));
                    }
                }
            }
            costs
        }
    };
    let mut lines = Vec::new();
    let mut old_cost = BTreeSet::new();
    for (item_id, cost) in costs {
        for line in store::open_lines(c, business_id, &item_id, &fill.from_date)? {
            let cost_paise = lot_cost(cost.cost_paise, cost.qty_milli, line.qty_milli)?;
            let changed = line.version > 0 && line.cost_paise != Some(cost_paise);
            if changed {
                old_cost.insert(line.invoice_id.clone());
            }
            if line.version == 0 || (fill.replace && changed) {
                lines.push(FillLine {
                    item_id: item_id.clone(),
                    line,
                    cost_paise,
                });
            }
        }
    }
    let bills: BTreeSet<_> = lines.iter().map(|l| &l.line.invoice_id).collect();
    let counts = CostFillResult {
        bills: bills.len() as i64,
        lines: lines.len() as i64,
        old_cost_bills: old_cost.len() as i64,
    };
    Ok(Planned { lines, counts })
}

/// The old row of a line stays; the new version counts.
fn write_fill(
    tx: &Transaction<'_>,
    business_id: &str,
    fill: &Fill,
) -> Result<CostFillResult, String> {
    let planned = plan_fill(tx, business_id, fill)?;
    for l in &planned.lines {
        store::insert(
            tx,
            store::NewCost {
                business_id,
                invoice_id: &l.line.invoice_id,
                revision: l.line.revision,
                position: l.line.position,
                version: l.line.version + 1,
                item_id: &l.item_id,
                qty_milli: l.line.qty_milli,
                cost_paise: l.cost_paise,
                source: "FILLED",
            },
        )?;
    }
    Ok(planned.counts)
}

fn save_typed(
    tx: &Transaction<'_>,
    business_id: &str,
    item_id: &str,
    cost: i64,
    now: &str,
) -> Result<TypedCost, String> {
    let saved = |cost: i64, at: &str| TypedCost {
        item_id: item_id.into(),
        cost_paise: cost.to_string(),
        saved_at: at.into(),
    };
    let before = store::typed_cost(tx, business_id, item_id)?
        .map(|(cost, at)| json(&saved(cost, &at)))
        .transpose()?;
    store::save_typed_cost(tx, business_id, item_id, cost, now)?;
    let after = saved(cost, now);
    let action = "TYPED_COST_SAVED";
    audit(tx, business_id, "item", item_id, action, before, &after)?;
    Ok(after)
}

/// Sale of every item in a period after its share of the bill discount, the same as in Profit.
/// Cancelled and imported bills are left out.
fn item_sales(
    c: &Connection,
    business_id: &str,
    from: &str,
    to: &str,
) -> Result<HashMap<String, i64>, String> {
    let mut lines: HashMap<String, Vec<sales::Line>> = HashMap::new();
    for line in sales::lines(c, business_id, None, Some(from), Some(to))? {
        let bill = lines.entry(line.invoice_id.clone()).or_default();
        bill.push(line);
    }
    let mut result = HashMap::new();
    for bill in sales::bills(c, business_id, None, Some(from), Some(to))? {
        let Some(lines) = lines.get(&bill.id).filter(|_| !bill.imported) else {
            continue;
        };
        let amounts: Vec<i64> = lines.iter().map(|l| l.amount_paise).collect();
        let net = profit::net_sales(&amounts, bill.discount_paise)?;
        for (line, sale) in lines.iter().zip(net) {
            let sum: &mut i64 = result.entry(line.item_id.clone()).or_default();
            *sum = sum.checked_add(sale).ok_or(SALE_LIMIT)?;
        }
    }
    Ok(result)
}

const SALE_LIMIT: &str = "Sale exceeds the supported limit";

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

    /// Every active item with its sale of the last 30 days and the cost a new bill uses now.
    pub fn item_costs(&self) -> Result<ItemCostList, String> {
        let mut c = self.connection()?;
        let tx = c.transaction().map_err(sqlite::error)?;
        let business = required_business(&tx)?.id;
        let to_date = today()?;
        let from_date = numbering::date(&to_date, "Today")?
            .checked_sub_days(chrono::Days::new(SALE_DAYS - 1))
            .ok_or("Today's date is not supported")?
            .to_string();
        let sales = item_sales(&tx, &business, &from_date, &to_date)?;
        let (mut all_sale, mut known_sale) = (0_i64, 0_i64);
        let mut rows = Vec::new();
        for item in store::active_items(&tx, &business)? {
            let sale = sales.get(&item.id).copied().unwrap_or(0);
            let (stock, known) = cost_now(&tx, &business, &item.id)?;
            all_sale = all_sale.checked_add(sale).ok_or(SALE_LIMIT)?;
            if known.is_some() {
                known_sale = known_sale.checked_add(sale).ok_or(SALE_LIMIT)?;
            }
            let row = ItemCostRow {
                item_id: item.id,
                item_name: item.name,
                unit: item.unit,
                sale_paise: sale.to_string(),
                last_buy_rate_paise: item.last_buy_rate_paise.map(|r| r.to_string()),
                cost_millipaise: match (stock, known) {
                    (StockCost::Average(average), _) => Some(average.to_string()),
                    (_, Some(k)) => unit_cost(k.cost_paise, k.qty_milli)?.map(|v| v.to_string()),
                    (_, None) => None,
                },
                status: match (stock, known) {
                    (StockCost::Average(_), _) => ItemCostStatus::Average,
                    (_, Some(_)) => ItemCostStatus::Estimated,
                    (_, None) => ItemCostStatus::Missing,
                },
                stock_cost_missing: stock == StockCost::Missing { blocks: true },
            };
            rows.push((sale, row));
        }
        // Items come by name, so items with the same sale stay by name.
        rows.sort_by_key(|(sale, _)| std::cmp::Reverse(*sale));
        // Rounded down: 100% only when every sold item has a cost.
        let percent = |known: i64| i64::try_from(i128::from(known) * 100 / i128::from(all_sale));
        Ok(ItemCostList {
            from_date,
            to_date,
            sale_paise: all_sale.to_string(),
            known_percent: (all_sale > 0)
                .then(|| percent(known_sale).map_err(|_| SALE_LIMIT))
                .transpose()?,
            rows: rows.into_iter().map(|(_, row)| row).collect(),
        })
    }

    /// Save the cost per unit of items without a known stock cost, all or nothing. An item
    /// without stock rows keeps it as its typed cost; stock without a cost gets a Fix Cost.
    /// `old_bills` gives the same costs to saved bills; else those stay as they are.
    pub fn save_item_costs(&self, input: ItemCostsInput) -> Result<ItemCostsSaved, String> {
        let costs = item_costs(&input.lines)?;
        let fill = input
            .old_bills
            .map(|old| {
                Ok::<_, String>(Fill {
                    from_date: fill_date(&old.from_date)?,
                    costs: Some(costs.clone()),
                    replace: old.replace_estimates,
                })
            })
            .transpose()?;
        let intent = (&costs, fill.as_ref().map(|f| (&f.from_date, f.replace)));
        self.cost_request(
            &input.idempotency_key,
            "ITEM_COSTS_SAVED",
            &intent,
            |tx, business| {
                let now = sqlite::timestamp();
                let mut typed = Vec::new();
                let mut fixed = 0;
                for (item_id, cost) in &costs {
                    let item = queries::item(tx, item_id, business)?;
                    match stock_cost(tx, business, item_id)? {
                        StockCost::NoStock => {
                            typed.push(save_typed(tx, business, item_id, *cost, &now)?)
                        }
                        StockCost::Missing { .. } => {
                            let context = stock_corrections::context(tx)?;
                            stock_corrections::fix_missing_cost(tx, &context, item_id, *cost)?;
                            fixed += 1;
                        }
                        StockCost::Average(_) => {
                            return Err(format!(
                                "{} has an average cost from stock now. Use Fix cost to change it.",
                                item.name
                            ))
                        }
                    }
                }
                let old_bills = fill
                    .as_ref()
                    .map(|fill| write_fill(tx, business, fill))
                    .transpose()?;
                Ok(ItemCostsSaved {
                    typed,
                    fixed,
                    old_bills,
                })
            },
        )
    }

    /// How many bills and lines a fill would change; writes nothing.
    pub fn preview_cost_fill(&self, input: CostFillInput) -> Result<CostFillResult, String> {
        let fill = checked_fill(&input)?;
        let c = self.connection()?;
        let business = required_business(&c)?;
        Ok(plan_fill(&c, &business.id, &fill)?.counts)
    }

    /// Give costs to saved bills from a date (owner answer 1A), all or nothing.
    pub fn fill_costs(&self, input: SaveCostFillInput) -> Result<CostFillResult, String> {
        let fill = checked_fill(&input.fill)?;
        let intent = (&fill.from_date, &fill.costs, fill.replace);
        self.cost_request(
            &input.idempotency_key,
            "SALE_COSTS_FILLED",
            &intent,
            |tx, business_id| write_fill(tx, business_id, &fill),
        )
    }
}
