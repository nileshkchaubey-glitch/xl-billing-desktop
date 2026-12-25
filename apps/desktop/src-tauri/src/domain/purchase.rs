//! Pure purchase bill math and input rules (#97, spec #48 sections 4 and 5, FIN-14).
//!
//! No I/O. Money is integer paise, quantity is thousandths. A line is billed per final
//! unit (FIN-02 rounding) or per pack (owner answer 1b). Total = Subtotal − Discount
//! (₹ or %) + Other charges + Round-off; round-off is automatic to the nearest rupee
//! unless typed, and always between −99 and 99 paise. Each line's stock value (its cost)
//! is its amount plus its share of Other charges − Discount (owner answer 3A, #242).
//! Round-off is never item cost.

use super::{money, numbering, stock};
use crate::contracts::*;

pub const MAX_LINES: usize = 500;
const MAX_NOTES: usize = 4000;
const MAX_BILL_NO: usize = 60;
const MAX_LABEL: usize = 60;
pub const ROUND_OFF_LIMIT: i64 = 99;

fn plain_text(value: &str, field: &str, max: usize) -> Result<(), String> {
    if value.chars().count() > max || value.contains('\0') {
        return Err(format!(
            "{field} must be at most {max} characters and contain no null characters"
        ));
    }
    Ok(())
}

/// Header checks shared by preview, save and edit. Returns nothing; dates are parsed again
/// by callers that need them.
pub fn validate_header(input: &PurchaseInput) -> Result<(), String> {
    if input.idempotency_key.trim().is_empty() || input.idempotency_key.len() > 128 {
        return Err("A request idempotency key of 1–128 bytes is required".into());
    }
    if input.supplier_id.trim().is_empty() {
        return Err("Select a Supplier".into());
    }
    if input.lines.is_empty() || input.lines.len() > MAX_LINES {
        return Err(format!(
            "Purchase needs between 1 and {MAX_LINES} item lines"
        ));
    }
    if input.notes.len() > MAX_NOTES {
        return Err(format!("Notes must be at most {MAX_NOTES} bytes"));
    }
    plain_text(&input.supplier_bill_no, "Supplier bill no.", MAX_BILL_NO)?;
    plain_text(&input.other_charges_label, "Other charges label", MAX_LABEL)?;
    let date = numbering::date(&input.bill_date, "Bill date")?;
    if let Some(due) = input.due_date.as_deref().filter(|d| !d.is_empty()) {
        if numbering::date(due, "Due date")? < date {
            return Err("Due date cannot be before bill date".into());
        }
    }
    Ok(())
}

/// Duplicate-check key of a supplier bill no.: lowercase, all spaces removed.
/// `None` when blank (blank bill numbers are never compared).
pub fn bill_no_key(value: &str) -> Option<String> {
    let key: String = value
        .chars()
        .filter(|c| !c.is_whitespace())
        .flat_map(char::to_lowercase)
        .collect();
    (!key.is_empty()).then_some(key)
}

/// Signed round-off paise ("-40", "+40", "40"); must be between −99 and 99.
pub fn round_off(value: &str) -> Result<i64, String> {
    let value = value.trim();
    let (negative, digits) = match value.as_bytes().first() {
        Some(b'-') => (true, &value[1..]),
        Some(b'+') => (false, &value[1..]),
        _ => (false, value),
    };
    if digits.is_empty() || digits.len() > 2 || !digits.bytes().all(|b| b.is_ascii_digit()) {
        return Err("Round-off must be whole paise between -99 and 99".into());
    }
    let magnitude: i64 = digits
        .parse()
        .map_err(|_| "Round-off must be whole paise between -99 and 99".to_string())?;
    Ok(if negative { -magnitude } else { magnitude })
}

/// Round-off that brings an amount to the nearest whole rupee (50 paise rounds up).
pub fn auto_round_off(amount_paise: i64) -> i64 {
    let rest = amount_paise.rem_euclid(100);
    if rest >= 50 {
        100 - rest
    } else {
        -rest
    }
}

/// Rate per final unit in paise, rounded half-up (the item's last buy rate).
pub fn unit_rate(amount_paise: i64, final_qty_milli: i64) -> Result<i64, String> {
    if final_qty_milli <= 0 || amount_paise < 0 {
        return Err("Final Qty must be greater than zero".into());
    }
    let scaled = i128::from(amount_paise) * 1000;
    let rate = (scaled * 2 + i128::from(final_qty_milli)) / (2 * i128::from(final_qty_milli));
    i64::try_from(rate).map_err(|_| "Unit rate exceeds the supported money limit".into())
}

/// One saved line from input and the Item (or its snapshot).
pub fn line(input: &PurchaseLineInput, item: &Item) -> Result<PurchaseLine, String> {
    let packs = money::packs(&input.packs)?;
    let qty = money::quantity(&input.qty, item.qty_precision)?;
    let final_qty = qty
        .checked_mul(packs.unwrap_or(1))
        .ok_or_else(|| "Final Qty exceeds the supported limit".to_string())?;
    let rate = money::paise(&input.rate_paise, "Rate")?;
    let (amount, unit) = match input.rate_kind.as_str() {
        "UNIT" => (money::rounded_product(final_qty, rate)?, rate),
        "PACK" => {
            let packs = packs.ok_or_else(|| {
                format!(
                    "{}: a pack rate needs Packs (blank Packs means Open Box)",
                    item.name
                )
            })?;
            let amount = stock::pack_rate_amount(packs, rate)?;
            (amount, unit_rate(amount, final_qty)?)
        }
        _ => return Err("Rate type must be UNIT or PACK".into()),
    };
    Ok(PurchaseLine {
        item_id: item.id.clone(),
        item_name: item.name.clone(),
        unit: item.unit.clone(),
        brand: item.brand.clone(),
        packing: item.packing.clone(),
        packs: packs.map(|v| v.to_string()).unwrap_or_default(),
        qty: money::display_decimal(qty, 3),
        final_qty: money::display_decimal(final_qty, 3),
        rate_kind: input.rate_kind.clone(),
        rate_paise: rate.to_string(),
        amount_paise: amount.to_string(),
        unit_rate_paise: unit.to_string(),
        cost_paise: None,
    })
}

fn add(a: i64, b: i64) -> Result<i64, String> {
    a.checked_add(b)
        .ok_or_else(|| "Purchase total exceeds the supported money limit".to_string())
}

/// Cost of every line: its amount plus its share of `charges - discount`, by line amount
/// (equal shares when every line is free). Floors first, then one paisa each to the largest
/// remainders (tie: lower line first), so the costs always add up to subtotal − discount +
/// charges and none is below 0.
pub fn line_costs(amounts: &[i64], discount: i64, charges: i64) -> Result<Vec<i64>, String> {
    let subtotal = amounts
        .iter()
        .try_fold(0_i64, |sum, amount| add(sum, *amount))?;
    if amounts.iter().any(|a| *a < 0) || discount < 0 || charges < 0 || discount > subtotal {
        return Err("Purchase amounts are outside the item cost rules".into());
    }
    if amounts.is_empty() {
        return Ok(vec![]);
    }
    let extra = i128::from(charges) - i128::from(discount);
    let size = extra.abs();
    let weight = |amount: i64| if subtotal == 0 { 1 } else { i128::from(amount) };
    let whole: i128 = amounts.iter().map(|a| weight(*a)).sum();
    // Below i64::MAX squared, so i128 never overflows.
    let mut shares: Vec<i128> = amounts.iter().map(|a| size * weight(*a) / whole).collect();
    let mut order: Vec<usize> = (0..amounts.len()).collect();
    // Stable sort: equal remainders keep the line order.
    order.sort_by_key(|i| std::cmp::Reverse(size * weight(amounts[*i]) % whole));
    let left = size - shares.iter().sum::<i128>();
    for line in order.into_iter().take(left as usize) {
        shares[line] += 1;
    }
    amounts
        .iter()
        .zip(shares)
        .map(|(amount, share)| {
            i64::try_from(i128::from(*amount) + share * extra.signum())
                .ok()
                .filter(|cost| *cost >= 0)
                .ok_or_else(|| "Item cost exceeds the supported money limit".into())
        })
        .collect()
}

/// Bill totals and the cost of every line. Discount and other charges change the supplier's
/// To pay and the item cost; round-off changes only To pay.
pub fn totals(
    input: &PurchaseInput,
    mut lines: Vec<PurchaseLine>,
) -> Result<PurchaseTotals, String> {
    let amounts = lines
        .iter()
        .map(|line| money::paise(&line.amount_paise, "Amount"))
        .collect::<Result<Vec<_>, _>>()?;
    let subtotal = amounts
        .iter()
        .try_fold(0_i64, |sum, amount| add(sum, *amount))?;
    let discount = match input.discount.kind.as_str() {
        "AMOUNT" => money::paise(&input.discount.value, "Discount")?,
        "PERCENT" => money::percentage_discount(subtotal, &input.discount.value)?,
        _ => return Err("Discount must be AMOUNT or PERCENT".into()),
    };
    if discount > subtotal {
        return Err("Discount cannot exceed subtotal".into());
    }
    let charges = if input.other_charges_paise.trim().is_empty() {
        0
    } else {
        money::paise(input.other_charges_paise.trim(), "Other charges")?
    };
    let before_round = add(subtotal - discount, charges)?;
    let round = match input.round_off_paise.as_deref().map(str::trim) {
        Some(value) if !value.is_empty() => round_off(value)?,
        _ => auto_round_off(before_round),
    };
    if !(-ROUND_OFF_LIMIT..=ROUND_OFF_LIMIT).contains(&round) {
        return Err("Round-off must be whole paise between -99 and 99".into());
    }
    let total = add(before_round, round)?;
    if total < 0 {
        return Err("Purchase total cannot be below zero".into());
    }
    for (line, cost) in lines
        .iter_mut()
        .zip(line_costs(&amounts, discount, charges)?)
    {
        line.cost_paise = Some(cost.to_string());
    }
    Ok(PurchaseTotals {
        lines,
        subtotal_paise: subtotal.to_string(),
        discount_paise: discount.to_string(),
        other_charges_paise: charges.to_string(),
        round_off_paise: round.to_string(),
        total_paise: total.to_string(),
    })
}

/// Canonical request intent for the replay hash, independent of master records and
/// screen-only draft data.
/// Payment-Out methods (#100, FIN-15).
pub const PAYMENT_METHODS: [&str; 4] = ["CASH", "BANK", "UPI", "OTHER"];
const MAX_REFERENCE: usize = 160;

pub fn payment_method(value: &str) -> Result<String, String> {
    let method = value.trim().to_ascii_uppercase();
    if !PAYMENT_METHODS.contains(&method.as_str()) {
        return Err("Choose a payment method: Cash, Bank, UPI or Other".into());
    }
    Ok(method)
}

pub fn payment_reference(value: &str) -> Result<String, String> {
    let reference = value.trim();
    plain_text(reference, "Payment reference", MAX_REFERENCE)?;
    Ok(reference.into())
}

/// "Paid now" on a new bill: amount more than 0 (the at-most-total check needs the total).
pub fn paid_now(input: &PaidNowInput) -> Result<PaidNowInput, String> {
    let amount = money::paise(input.amount_paise.trim(), "Paid now")?;
    if amount == 0 {
        return Err("Paid now must be more than 0; leave it out when nothing is paid".into());
    }
    Ok(PaidNowInput {
        amount_paise: amount.to_string(),
        method: payment_method(&input.method)?,
        reference: payment_reference(&input.reference)?,
    })
}

pub fn canonical(input: &PurchaseInput) -> Result<PurchaseInput, String> {
    validate_header(input)?;
    let mut normalized = input.clone();
    normalized.editor_state = None;
    normalized.paid_now = input.paid_now.as_ref().map(paid_now).transpose()?;
    normalized.supplier_id = input.supplier_id.trim().to_string();
    normalized.supplier_bill_no = input.supplier_bill_no.trim().to_string();
    normalized.due_date = input.due_date.clone().filter(|d| !d.is_empty());
    normalized.other_charges_label = input.other_charges_label.trim().to_string();
    normalized.other_charges_paise = if input.other_charges_paise.trim().is_empty() {
        "0".into()
    } else {
        money::paise(input.other_charges_paise.trim(), "Other charges")?.to_string()
    };
    normalized.round_off_paise = match input.round_off_paise.as_deref().map(str::trim) {
        Some(value) if !value.is_empty() => Some(round_off(value)?.to_string()),
        _ => None,
    };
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
        line.item_id = line.item_id.trim().to_string();
        line.packs = money::packs(line.packs.trim())?
            .map(|p| p.to_string())
            .unwrap_or_default();
        line.qty = money::display_decimal(money::quantity(line.qty.trim(), 3)?, 3);
        line.rate_kind = line.rate_kind.trim().to_ascii_uppercase();
        if line.rate_kind != "UNIT" && line.rate_kind != "PACK" {
            return Err("Rate type must be UNIT or PACK".into());
        }
        line.rate_paise = money::paise(line.rate_paise.trim(), "Rate")?.to_string();
    }
    Ok(normalized)
}

/// `PUR/2026-27/` for one financial year.
pub fn number_prefix(financial_year: &str) -> String {
    format!("PUR/{financial_year}/")
}

/// `PUR/2026-27/000001`: six digits, wider only after 999999.
pub fn number(financial_year: &str, serial: i64) -> String {
    format!("{}{serial:06}", number_prefix(financial_year))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn item(precision: u8) -> Item {
        Item {
            id: "i".into(),
            name: "Synthetic Container".into(),
            unit: "pcs".into(),
            sale_rate_paise: "0".into(),
            qty_precision: precision,
            brand: String::new(),
            packing: String::new(),
        }
    }

    fn line_input(packs: &str, qty: &str, kind: &str, rate: &str) -> PurchaseLineInput {
        PurchaseLineInput {
            item_id: "i".into(),
            packs: packs.into(),
            qty: qty.into(),
            rate_kind: kind.into(),
            rate_paise: rate.into(),
        }
    }

    fn bill(lines: Vec<PurchaseLineInput>) -> PurchaseInput {
        PurchaseInput {
            idempotency_key: "k".into(),
            supplier_id: "s".into(),
            supplier_bill_no: String::new(),
            bill_date: "2026-12-10".into(),
            due_date: None,
            notes: String::new(),
            lines,
            discount: DiscountInput {
                kind: "PERCENT".into(),
                value: "2".into(),
            },
            other_charges_label: "Freight".into(),
            other_charges_paise: "15000".into(),
            round_off_paise: None,
            editor_state: None,
            paid_now: None,
        }
    }

    #[test]
    fn example_1_lines_discount_freight_and_round_off() {
        let container = line(&line_input("10", "50", "UNIT", "137"), &item(0)).unwrap();
        let foil = line(&line_input("", "12", "UNIT", "4875"), &item(0)).unwrap();
        assert_eq!(container.amount_paise, "68500");
        assert_eq!(container.final_qty, "500");
        assert_eq!(foil.amount_paise, "58500");
        let input = bill(vec![]);
        let totals = totals(&input, vec![container, foil]).unwrap();
        assert_eq!(totals.subtotal_paise, "127000");
        assert_eq!(totals.discount_paise, "2540");
        assert_eq!(totals.round_off_paise, "40");
        assert_eq!(totals.total_paise, "139500");
        let costs: Vec<_> = totals
            .lines
            .iter()
            .map(|l| l.cost_paise.as_deref())
            .collect();
        assert_eq!(costs, [Some("75221"), Some("64239")]);
    }

    #[test]
    fn line_costs_share_charges_less_discount_exactly() {
        let costs = |amounts: &[i64], discount, charges| line_costs(amounts, discount, charges);
        assert_eq!(costs(&[100_000], 2_000, 10_000).unwrap(), [108_000]);
        assert_eq!(
            costs(&[68_500, 58_500], 2_540, 15_000).unwrap(),
            [75_221, 64_239]
        );
        // One paisa: the first of equal remainders gets it. A discount works the same way.
        assert_eq!(costs(&[1, 1, 1], 0, 1).unwrap(), [2, 1, 1]);
        assert_eq!(costs(&[1, 1, 1], 1, 0).unwrap(), [0, 1, 1]);
        // The largest remainder first, not the first line: 10 over 1 : 2 : 4.
        assert_eq!(costs(&[100, 200, 400], 0, 10).unwrap(), [101, 203, 406]);
        assert_eq!(costs(&[1, 7, 0], 8, 0).unwrap(), [0, 0, 0]);
        // A free line gets no share, unless every line is free.
        assert_eq!(costs(&[100_000, 0], 0, 7).unwrap(), [100_007, 0]);
        assert_eq!(costs(&[0, 0, 0], 0, 5).unwrap(), [2, 2, 1]);
        assert_eq!(costs(&[0], 0, 0).unwrap(), [0]);
        assert_eq!(costs(&[], 0, 0).unwrap(), Vec::<i64>::new());
        // Limits and refused input.
        assert_eq!(costs(&[i64::MAX - 1, 0], 0, 1).unwrap(), [i64::MAX, 0]);
        assert_eq!(costs(&[i64::MAX], i64::MAX, 0).unwrap(), [0]);
        assert!(costs(&[i64::MAX], 0, 1).is_err());
        assert!(costs(&[5], 6, 0).is_err());
        assert!(costs(&[-1], 0, 0).is_err());
    }

    #[test]
    fn line_costs_always_add_up_and_never_go_below_zero() {
        // Fixed pseudo-random amounts, so a failure can be repeated.
        let mut seed = 242_u64;
        let mut next = |limit: i64| {
            seed = seed.wrapping_mul(6_364_136_223_846_793_005).wrapping_add(1);
            ((seed >> 33) as i64) % (limit + 1)
        };
        for round in 0..2_000 {
            let amounts: Vec<i64> = (0..=next(8)).map(|_| next(1_000)).collect();
            let subtotal: i64 = amounts.iter().sum();
            let discount = next(subtotal);
            let charges = if round % 2 == 0 { next(5_000) } else { 0 };
            let costs = line_costs(&amounts, discount, charges).unwrap();
            assert_eq!(costs.iter().sum::<i64>(), subtotal - discount + charges);
            assert!(
                costs.iter().all(|c| *c >= 0),
                "{amounts:?} {discount} {charges}"
            );
        }
    }

    #[test]
    fn pack_rate_line_uses_packs_times_rate() {
        let pack = line(&line_input("10", "50", "PACK", "6850"), &item(0)).unwrap();
        assert_eq!(pack.amount_paise, "68500");
        assert_eq!(pack.unit_rate_paise, "137");
        assert!(line(&line_input("", "50", "PACK", "6850"), &item(0)).is_err());
        assert!(line(&line_input("1", "1", "BOX", "1"), &item(0)).is_err());
        // 3 packs × 7 pcs for ₹10 a pack: unit rate 142.857… rounds to 143.
        let odd = line(&line_input("3", "7", "PACK", "1000"), &item(0)).unwrap();
        assert_eq!(
            (odd.amount_paise.as_str(), odd.unit_rate_paise.as_str()),
            ("3000", "143")
        );
    }

    #[test]
    fn round_off_is_automatic_or_typed_within_99_paise() {
        assert_eq!(auto_round_off(139_460), 40);
        assert_eq!(auto_round_off(139_449), -49);
        assert_eq!(auto_round_off(139_450), 50);
        assert_eq!(auto_round_off(100), 0);
        assert_eq!(round_off("-40").unwrap(), -40);
        assert_eq!(round_off("+7").unwrap(), 7);
        for bad in ["100", "-100", "4.5", "", "--1", "1e2"] {
            assert!(round_off(bad).is_err(), "{bad}");
        }
        let mut input = bill(vec![]);
        input.round_off_paise = Some("-60".into());
        let foil = line(&line_input("", "12", "UNIT", "4875"), &item(0)).unwrap();
        // 58,500 − 1,170 + 15,000 − 60 = 72,270.
        assert_eq!(
            totals(&input, vec![foil.clone()]).unwrap().total_paise,
            "72270"
        );
        input.discount.value = "0".into();
        input.other_charges_paise = String::new();
        input.round_off_paise = Some("".into());
        assert_eq!(totals(&input, vec![foil]).unwrap().total_paise, "58500");
    }

    #[test]
    fn total_never_goes_below_zero_and_discount_never_above_subtotal() {
        let tiny = line(&line_input("", "1", "UNIT", "30"), &item(0)).unwrap();
        let mut input = bill(vec![]);
        input.other_charges_paise = "0".into();
        input.discount = DiscountInput {
            kind: "AMOUNT".into(),
            value: "0".into(),
        };
        assert_eq!(totals(&input, vec![tiny.clone()]).unwrap().total_paise, "0");
        input.round_off_paise = Some("-31".into());
        assert!(totals(&input, vec![tiny.clone()]).is_err());
        input.round_off_paise = None;
        input.discount.value = "31".into();
        assert!(totals(&input, vec![tiny]).is_err());
    }

    #[test]
    fn bill_no_key_ignores_case_and_spaces() {
        assert_eq!(bill_no_key(" Inv 12 a "), Some("inv12a".into()));
        assert_eq!(bill_no_key("INV12A"), bill_no_key("inv 12 a"));
        assert_eq!(bill_no_key("   "), None);
    }

    #[test]
    fn canonical_ignores_screen_state_and_normalises_numbers() {
        let mut a = bill(vec![line_input(" 010", "5.50", "unit", "0137")]);
        a.editor_state = Some(serde_json::json!({"raw": "x"}));
        a.round_off_paise = Some(" +40 ".into());
        a.due_date = Some(String::new());
        let c = canonical(&a).unwrap();
        assert_eq!(c.lines[0].packs, "10");
        assert_eq!(c.lines[0].qty, "5.5");
        assert_eq!(c.lines[0].rate_kind, "UNIT");
        assert_eq!(c.lines[0].rate_paise, "137");
        assert_eq!(c.round_off_paise.as_deref(), Some("40"));
        assert_eq!(c.due_date, None);
        assert!(c.editor_state.is_none());
    }

    #[test]
    fn numbers_follow_the_financial_year() {
        let date = numbering::date("2027-04-01", "Date").unwrap();
        assert_eq!(
            number(&numbering::financial_year(date), 1),
            "PUR/2027-28/000001"
        );
        assert_eq!(number("2026-27", 1_234_567), "PUR/2026-27/1234567");
    }
}
