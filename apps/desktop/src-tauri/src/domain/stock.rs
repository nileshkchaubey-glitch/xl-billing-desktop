//! Pure stock and weighted-average cost math (issue #91, approved #48 spec section 4).
//!
//! No I/O. Quantity is in thousandths of a unit (`qty_milli`), money in paise,
//! unit cost in millipaise per whole unit. Middle steps use i128; every result is a
//! checked i64. Rounding is half-up on the absolute value, keeping the sign.

use super::money;

/// Millipaise per unit = value_paise × 1000 (milli) × 1000 (qty is in thousandths) / qty_milli.
const UNIT_COST_SCALE: i128 = 1_000_000;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum CostStatus {
    /// Cost comes fully from known stock value.
    Exact,
    /// Part of the cost uses the last average because stock was short (owner answer 7a).
    Estimated,
    /// No cost is known for this item yet (owner answer 6b); left out of profit totals.
    Missing,
}

/// Running stock of one item after a movement.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Balance {
    pub qty_milli: i64,
    pub value_paise: i64,
    /// Average cost per unit; kept as the last known average when qty is 0 or negative.
    pub unit_cost_millipaise: Option<i64>,
    /// True while units with an unknown cost are in stock (until Fix Cost).
    pub cost_missing: bool,
}

/// A sale line's frozen cost and the balance after it.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct SaleCost {
    pub cost_paise: i64,
    pub status: CostStatus,
    pub after: Balance,
}

/// Balance after an inbound or reversal, plus any value correction posted with it.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Posting {
    pub after: Balance,
    /// Value change not explained by the document itself (shown in Profit). 0 if none.
    pub adjustment_paise: i64,
}

/// Result of Adjust Stock / Stock Count / Fix Cost.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Correction {
    pub qty_change_milli: i64,
    pub value_change_paise: i64,
    pub after: Balance,
}

impl Balance {
    pub const EMPTY: Balance = Balance {
        qty_milli: 0,
        value_paise: 0,
        unit_cost_millipaise: None,
        cost_missing: false,
    };

    /// Opening stock. A blank cost rate leaves the item "Cost missing" (owner answer 6b).
    pub fn opening(qty_milli: i64, cost_rate_paise: Option<i64>) -> Result<Balance, String> {
        if qty_milli < 0 {
            return Err("Opening qty cannot be negative".into());
        }
        match cost_rate_paise {
            Some(rate) if rate < 0 => Err("Cost rate cannot be negative".into()),
            Some(rate) => {
                let value = money::rounded_product(qty_milli, rate)?;
                Ok(Balance {
                    qty_milli,
                    value_paise: value,
                    unit_cost_millipaise: Some(to_i64(i128::from(rate) * 1000, "Unit cost")?),
                    cost_missing: false,
                })
            }
            None => Ok(Balance {
                qty_milli,
                value_paise: 0,
                unit_cost_millipaise: None,
                cost_missing: qty_milli > 0,
            }),
        }
    }
}

fn to_i64(value: i128, what: &str) -> Result<i64, String> {
    i64::try_from(value).map_err(|_| format!("{what} exceeds the supported limit"))
}

/// num / den rounded half-up on the absolute value; den must be positive.
pub(super) fn div_round(num: i128, den: i128) -> Result<i128, String> {
    if den <= 0 {
        return Err("Internal stock math error: divisor must be positive".into());
    }
    let twice = num
        .unsigned_abs()
        .checked_mul(2)
        .and_then(|v| v.checked_add(den.unsigned_abs()))
        .ok_or_else(|| "Stock math overflow".to_string())?;
    let magnitude = i128::try_from(twice / (2 * den.unsigned_abs()))
        .map_err(|_| "Stock math overflow".to_string())?;
    Ok(if num < 0 { -magnitude } else { magnitude })
}

fn mul(a: i64, b: i64) -> Result<i128, String> {
    i128::from(a)
        .checked_mul(i128::from(b))
        .ok_or_else(|| "Stock math overflow".into())
}

fn add(a: i64, b: i64, what: &str) -> Result<i64, String> {
    a.checked_add(b)
        .ok_or_else(|| format!("{what} exceeds the supported limit"))
}

fn sub(a: i64, b: i64, what: &str) -> Result<i64, String> {
    a.checked_sub(b)
        .ok_or_else(|| format!("{what} exceeds the supported limit"))
}

/// Average unit cost of a positive stock; `None` when qty is 0 or negative.
pub fn unit_cost(value_paise: i64, qty_milli: i64) -> Result<Option<i64>, String> {
    if qty_milli <= 0 {
        return Ok(None);
    }
    let scaled = i128::from(value_paise)
        .checked_mul(UNIT_COST_SCALE)
        .ok_or_else(|| "Stock math overflow".to_string())?;
    Ok(Some(to_i64(
        div_round(scaled, i128::from(qty_milli))?,
        "Unit cost",
    )?))
}

/// Value of a (possibly negative) qty at a unit cost, rounded half-up.
pub fn value_at(unit_cost_millipaise: i64, qty_milli: i64) -> Result<i64, String> {
    to_i64(
        div_round(mul(unit_cost_millipaise, qty_milli)?, UNIT_COST_SCALE)?,
        "Stock value",
    )
}

/// Cost of `qty_milli` units when `lot_qty_milli` of them cost `lot_cost_paise`, rounded
/// half-up (#242). For a cost per unit the lot is one unit.
pub fn lot_cost(lot_cost_paise: i64, lot_qty_milli: i64, qty_milli: i64) -> Result<i64, String> {
    to_i64(
        div_round(mul(lot_cost_paise, qty_milli)?, i128::from(lot_qty_milli))?,
        "Cost",
    )
}

/// Line amount when the supplier bills per pack (owner answer 1b): Packs × pack rate.
pub fn pack_rate_amount(packs: i64, pack_rate_paise: i64) -> Result<i64, String> {
    if packs <= 0 || pack_rate_paise < 0 {
        return Err("Packs must be positive and the pack rate cannot be negative".into());
    }
    packs
        .checked_mul(pack_rate_paise)
        .ok_or_else(|| "Line amount exceeds the supported money limit".into())
}

/// Average after a change: recomputed for positive stock, otherwise the last known one.
fn next_unit(previous: Option<i64>, value: i64, qty: i64) -> Result<Option<i64>, String> {
    Ok(unit_cost(value, qty)?.or(previous))
}

fn positive(qty_milli: i64, what: &str) -> Result<(), String> {
    if qty_milli <= 0 {
        return Err(format!("{what} must be greater than zero"));
    }
    Ok(())
}

/// Cost of selling `qty_milli`, frozen on the sale line.
pub fn sell(balance: Balance, qty_milli: i64) -> Result<SaleCost, String> {
    positive(qty_milli, "Sale qty")?;
    let (cost, mut status) = if balance.qty_milli >= qty_milli {
        // Proportional share: selling the last unit takes exactly the remaining value.
        let share = div_round(
            mul(balance.value_paise, qty_milli)?,
            i128::from(balance.qty_milli),
        )?;
        (to_i64(share, "Sale cost")?, CostStatus::Exact)
    } else {
        let available = balance.qty_milli.max(0);
        let known = if available > 0 {
            balance.value_paise
        } else {
            0
        };
        let short = sub(qty_milli, available, "Sale qty")?;
        match balance.unit_cost_millipaise {
            Some(unit) => (
                add(known, value_at(unit, short)?, "Sale cost")?,
                CostStatus::Estimated,
            ),
            None => (known, CostStatus::Missing),
        }
    };
    if balance.cost_missing {
        status = CostStatus::Missing;
    }
    let qty = sub(balance.qty_milli, qty_milli, "Stock qty")?;
    let value = sub(balance.value_paise, cost, "Stock value")?;
    Ok(SaleCost {
        cost_paise: cost,
        status,
        after: Balance {
            qty_milli: qty,
            value_paise: value,
            unit_cost_millipaise: next_unit(balance.unit_cost_millipaise, value, qty)?,
            cost_missing: balance.cost_missing && qty > 0,
        },
    })
}

/// Put a cancelled or edited sale line back at its frozen cost.
pub fn reverse_sale(balance: Balance, qty_milli: i64, cost_paise: i64) -> Result<Balance, String> {
    positive(qty_milli, "Returned qty")?;
    let qty = add(balance.qty_milli, qty_milli, "Stock qty")?;
    let value = add(balance.value_paise, cost_paise, "Stock value")?;
    Ok(Balance {
        qty_milli: qty,
        value_paise: value,
        unit_cost_millipaise: next_unit(balance.unit_cost_millipaise, value, qty)?,
        cost_missing: balance.cost_missing,
    })
}

/// Purchase (or other inbound) of `qty_milli` worth `value_paise`.
/// `value_paise` is the line cost: bill discount and freight are in it (`purchase::line_costs`).
/// Into negative stock, short units are filled at the new rate and the difference to the
/// earlier estimate is returned as `adjustment_paise`.
pub fn receive(balance: Balance, qty_milli: i64, value_paise: i64) -> Result<Posting, String> {
    positive(qty_milli, "Purchase qty")?;
    if value_paise < 0 {
        return Err("Purchase value cannot be negative".into());
    }
    let qty = add(balance.qty_milli, qty_milli, "Stock qty")?;
    let plain = add(balance.value_paise, value_paise, "Stock value")?;
    let (value, adjustment, cost_missing) = if balance.qty_milli >= 0 {
        // Old unknown-cost units stay unknown until Fix Cost (owner answer 6b).
        (plain, 0, balance.cost_missing && balance.qty_milli > 0)
    } else {
        let filled = to_i64(
            div_round(mul(value_paise, qty)?, i128::from(qty_milli))?,
            "Stock value",
        )?;
        (filled, sub(filled, plain, "Cost adjustment")?, false)
    };
    let new_rate = unit_cost(value_paise, qty_milli)?;
    Ok(Posting {
        after: Balance {
            qty_milli: qty,
            value_paise: value,
            unit_cost_millipaise: unit_cost(value, qty)?.or(new_rate),
            cost_missing,
        },
        adjustment_paise: adjustment,
    })
}

/// Remove a cancelled or edited purchase. If the result is not a sane positive stock,
/// value is reset to qty × last average and the difference is returned as an adjustment.
pub fn reverse_receive(
    balance: Balance,
    qty_milli: i64,
    value_paise: i64,
) -> Result<Posting, String> {
    positive(qty_milli, "Purchase qty")?;
    let qty = sub(balance.qty_milli, qty_milli, "Stock qty")?;
    let raw = sub(balance.value_paise, value_paise, "Stock value")?;
    let (value, adjustment) = match balance.unit_cost_millipaise {
        Some(unit) if qty <= 0 || raw < 0 => {
            let normal = value_at(unit, qty)?;
            (normal, sub(normal, raw, "Cost adjustment")?)
        }
        _ => (raw, 0),
    };
    Ok(Posting {
        after: Balance {
            qty_milli: qty,
            value_paise: value,
            unit_cost_millipaise: next_unit(balance.unit_cost_millipaise, value, qty)?,
            cost_missing: balance.cost_missing && qty > 0,
        },
        adjustment_paise: adjustment,
    })
}

/// Adjust Stock / Stock Count: set stock to the counted qty.
/// Removed units leave at the current average. Added units use `cost_rate_millipaise`
/// when given, otherwise the current average; with neither, they are "Cost missing".
pub fn adjust_to_count(
    balance: Balance,
    counted_milli: i64,
    cost_rate_millipaise: Option<i64>,
) -> Result<Correction, String> {
    if counted_milli < 0 {
        return Err("Counted qty cannot be negative".into());
    }
    if matches!(cost_rate_millipaise, Some(rate) if rate < 0) {
        return Err("Cost rate cannot be negative".into());
    }
    let diff = sub(counted_milli, balance.qty_milli, "Qty change")?;
    if diff == 0 {
        return Ok(Correction {
            qty_change_milli: 0,
            value_change_paise: 0,
            after: balance,
        });
    }
    let rate = cost_rate_millipaise.or(balance.unit_cost_millipaise);
    let (value_change, cost_missing) = if diff < 0 {
        // Only possible with positive stock: proportional share, so count 0 ⇒ value 0.
        let share = div_round(
            mul(balance.value_paise, -diff)?,
            i128::from(balance.qty_milli),
        )?;
        (
            -to_i64(share, "Value change")?,
            balance.cost_missing && counted_milli > 0,
        )
    } else if balance.qty_milli <= 0 {
        match rate {
            Some(unit) => (
                sub(
                    value_at(unit, counted_milli)?,
                    balance.value_paise,
                    "Value change",
                )?,
                false,
            ),
            None => (-balance.value_paise, counted_milli > 0),
        }
    } else {
        match rate {
            Some(unit) => (value_at(unit, diff)?, balance.cost_missing),
            None => (0, true),
        }
    };
    let value = add(balance.value_paise, value_change, "Stock value")?;
    Ok(Correction {
        qty_change_milli: diff,
        value_change_paise: value_change,
        after: Balance {
            qty_milli: counted_milli,
            value_paise: value,
            unit_cost_millipaise: next_unit(rate, value, counted_milli)?,
            cost_missing,
        },
    })
}

/// Fix Cost: set the item's average. Positive stock is revalued (difference returned);
/// with 0 or negative stock only the rate for future estimates changes. Old bills keep
/// their frozen cost (owner answer 9a).
pub fn fix_cost(balance: Balance, unit_cost_millipaise: i64) -> Result<Correction, String> {
    if unit_cost_millipaise < 0 {
        return Err("Cost rate cannot be negative".into());
    }
    let (value, change) = if balance.qty_milli > 0 {
        let value = value_at(unit_cost_millipaise, balance.qty_milli)?;
        (value, sub(value, balance.value_paise, "Value change")?)
    } else {
        (balance.value_paise, 0)
    };
    Ok(Correction {
        qty_change_milli: 0,
        value_change_paise: change,
        after: Balance {
            qty_milli: balance.qty_milli,
            value_paise: value,
            unit_cost_millipaise: Some(unit_cost_millipaise),
            cost_missing: false,
        },
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    const U: i64 = 1000; // one whole unit in qty_milli

    fn stock(units: i64, value: i64) -> Balance {
        Balance {
            qty_milli: units * U,
            value_paise: value,
            unit_cost_millipaise: unit_cost(value, units * U).unwrap(),
            cost_missing: false,
        }
    }

    #[test]
    fn example_1_purchase_lines_and_stock_value() {
        // Container 10 packs × 50 = 500 pcs @ ₹1.37; Foil Open Box 12 @ ₹48.75.
        let container = money::rounded_product(10 * 50 * U, 137).unwrap();
        let foil = money::rounded_product(12 * U, 4875).unwrap();
        assert_eq!((container, foil), (68_500, 58_500));
        let subtotal = container + foil;
        let discount = money::percentage_discount(subtotal, "2").unwrap();
        assert_eq!(subtotal - discount + 15_000, 139_460); // + 40 round-off = 139,500 to pay
        let after = receive(Balance::EMPTY, 500 * U, container).unwrap();
        assert_eq!(after.after.value_paise, 68_500);
        assert_eq!(after.adjustment_paise, 0);
        // Same total if billed per pack: 10 packs × ₹68.50.
        assert_eq!(pack_rate_amount(10, 6_850).unwrap(), 68_500);
    }

    #[test]
    fn lot_cost_uses_the_whole_lot_and_rounds_half_up() {
        // 11 pcs for 1,00,000: 5 pcs are 45,454.5…, not 5 times a rounded rate.
        assert_eq!(lot_cost(100_000, 11 * U, 5 * U).unwrap(), 45_455);
        assert_eq!(lot_cost(108_000, 1_000 * U, 3 * U).unwrap(), 324);
        assert_eq!(lot_cost(5, 2 * U, U).unwrap(), 3);
        assert_eq!(lot_cost(108, U, 2_500).unwrap(), 270);
        assert!(lot_cost(i64::MAX, 1, 2).is_err());
        assert!(lot_cost(1, 0, 1).is_err());
    }

    #[test]
    fn example_2_average_cost_and_profit() {
        let opening = Balance::opening(200 * U, Some(130)).unwrap();
        assert_eq!(opening.value_paise, 26_000);
        let bought = receive(opening, 500 * U, 68_500).unwrap().after;
        assert_eq!((bought.qty_milli, bought.value_paise), (700 * U, 94_500));
        assert_eq!(bought.unit_cost_millipaise, Some(135_000));
        let sale = sell(bought, 200 * U).unwrap();
        assert_eq!(sale.cost_paise, 27_000);
        assert_eq!(sale.status, CostStatus::Exact);
        assert_eq!(36_000 - 1_000 - sale.cost_paise, 8_000); // profit 8,000 (22.9%)
        assert_eq!(
            (sale.after.qty_milli, sale.after.value_paise),
            (500 * U, 67_500)
        );
    }

    #[test]
    fn example_3_negative_stock_then_fill_then_count() {
        let start = stock(30, 3_600);
        let sale = sell(start, 50 * U).unwrap();
        assert_eq!(sale.cost_paise, 6_000);
        assert_eq!(sale.status, CostStatus::Estimated);
        assert_eq!(
            (sale.after.qty_milli, sale.after.value_paise),
            (-20 * U, -2_400)
        );
        let fill = receive(sale.after, 100 * U, 13_000).unwrap();
        assert_eq!(
            (fill.after.qty_milli, fill.after.value_paise),
            (80 * U, 10_400)
        );
        assert_eq!(fill.adjustment_paise, -200);
        let count = adjust_to_count(fill.after, 78 * U, None).unwrap();
        assert_eq!(count.value_change_paise, -260);
        assert_eq!(count.after.value_paise, 10_140);
    }

    #[test]
    fn selling_everything_leaves_zero_value() {
        let mut balance = stock(3, 100); // unit cost has a repeating fraction
        for _ in 0..3 {
            balance = sell(balance, U).unwrap().after;
        }
        assert_eq!((balance.qty_milli, balance.value_paise), (0, 0));
        assert_eq!(balance.unit_cost_millipaise, Some(33_000)); // last average kept for estimates
    }

    #[test]
    fn fractional_qty_and_cheap_items_keep_precision() {
        let balance = stock(3, 100);
        let half = sell(balance, 500).unwrap(); // 0.5 unit of a ₹0.33 item
        assert_eq!(half.cost_paise, 17);
        assert_eq!(value_at(33_333, -1_500).unwrap(), -50);
    }

    #[test]
    fn missing_cost_stays_missing_until_fix_cost() {
        let opening = Balance::opening(3_000 * U, None).unwrap();
        assert!(opening.cost_missing);
        let sale = sell(opening, 10 * U).unwrap();
        assert_eq!(sale.status, CostStatus::Missing);
        let bought = receive(sale.after, 100 * U, 2_000).unwrap().after;
        assert!(bought.cost_missing);
        let fixed = fix_cost(bought, 18_000).unwrap(); // ₹0.18 per pc, as in the mockup
        assert!(!fixed.after.cost_missing);
        assert_eq!(fixed.after.value_paise, 3_090 * 18);
        assert_eq!(fixed.value_change_paise, 3_090 * 18 - 2_000);
        assert_eq!(sell(fixed.after, U).unwrap().status, CostStatus::Exact);
    }

    #[test]
    fn short_sale_without_any_cost_is_missing() {
        let sale = sell(Balance::EMPTY, 5 * U).unwrap();
        assert_eq!((sale.cost_paise, sale.status), (0, CostStatus::Missing));
        assert_eq!(sale.after.qty_milli, -5 * U);
    }

    #[test]
    fn sale_reversal_restores_the_frozen_cost() {
        let start = stock(10, 1_000);
        let sale = sell(start, 4 * U).unwrap();
        let back = reverse_sale(sale.after, 4 * U, sale.cost_paise).unwrap();
        assert_eq!(back, start);
    }

    #[test]
    fn purchase_reversal_after_sales_normalises_value() {
        // A typo rate is cancelled after the goods were sold.
        let start = stock(10, 1_000);
        let typo = receive(start, 10 * U, 100_000).unwrap().after; // ₹100 instead of ₹1
        let sold = sell(typo, 15 * U).unwrap().after;
        let undone = reverse_receive(sold, 10 * U, 100_000).unwrap();
        // 20 units, 15 sold, 10 removed: −5 units valued at the last average (₹50.50).
        assert_eq!(undone.after.qty_milli, -5 * U);
        assert_eq!(undone.after.value_paise, -25_250);
        assert_eq!(undone.adjustment_paise, 49_500); // shown in Profit, old bills unchanged
    }

    #[test]
    fn plain_purchase_reversal_needs_no_adjustment() {
        let start = stock(10, 1_000);
        let bought = receive(start, 5 * U, 750).unwrap().after;
        let undone = reverse_receive(bought, 5 * U, 750).unwrap();
        assert_eq!(undone.adjustment_paise, 0);
        assert_eq!(undone.after, start);
    }

    #[test]
    fn count_from_negative_stock_uses_the_last_rate() {
        // Foil roll −4 counted as 0 at last average ₹48 (mockup: +192.00).
        let negative = Balance {
            qty_milli: -4 * U,
            value_paise: -19_200,
            unit_cost_millipaise: Some(48_000),
            cost_missing: false,
        };
        let count = adjust_to_count(negative, 0, None).unwrap();
        assert_eq!(count.value_change_paise, 19_200);
        assert_eq!(count.after.value_paise, 0);
    }

    #[test]
    fn count_adds_units_at_given_rate_or_marks_missing() {
        let start = stock(120, 11_400); // ₹0.95 each
        let up = adjust_to_count(start, 140 * U, None).unwrap();
        assert_eq!(up.value_change_paise, 1_900);
        let none = adjust_to_count(Balance::EMPTY, 5 * U, None).unwrap();
        assert!(none.after.cost_missing);
        let given = adjust_to_count(Balance::EMPTY, 5 * U, Some(2_000)).unwrap();
        assert_eq!(
            (given.value_change_paise, given.after.cost_missing),
            (10, false)
        );
        let same = adjust_to_count(start, 120 * U, None).unwrap();
        assert_eq!((same.qty_change_milli, same.after), (0, start));
        let zero = adjust_to_count(start, 0, None).unwrap();
        assert_eq!(zero.after.value_paise, 0);
    }

    #[test]
    fn fix_cost_on_negative_stock_only_sets_the_rate() {
        let negative = sell(stock(1, 100), 3 * U).unwrap().after;
        let fixed = fix_cost(negative, 150_000).unwrap();
        assert_eq!(fixed.value_change_paise, 0);
        assert_eq!(fixed.after.value_paise, negative.value_paise);
        assert_eq!(fixed.after.unit_cost_millipaise, Some(150_000));
    }

    #[test]
    fn invalid_input_is_rejected() {
        assert!(sell(Balance::EMPTY, 0).is_err());
        assert!(receive(Balance::EMPTY, U, -1).is_err());
        assert!(adjust_to_count(Balance::EMPTY, -1, None).is_err());
        assert!(fix_cost(Balance::EMPTY, -1).is_err());
        assert!(Balance::opening(-U, Some(1)).is_err());
        assert!(pack_rate_amount(0, 100).is_err());
    }

    #[test]
    fn overflow_is_rejected() {
        let huge = Balance {
            qty_milli: i64::MAX,
            value_paise: i64::MAX,
            unit_cost_millipaise: Some(1_000),
            cost_missing: false,
        };
        assert!(receive(huge, U, 1).is_err());
        assert!(value_at(i64::MAX, i64::MAX).is_err());
        assert!(pack_rate_amount(i64::MAX, 2).is_err());
        assert!(unit_cost(i64::MAX, 1).is_err());
    }
}
