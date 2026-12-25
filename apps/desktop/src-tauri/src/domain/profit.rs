//! Pure profit math (#103, FIN-20). No I/O; integer paise.
use super::{purchase, stock};

/// Sale of every line after its share of the bill discount, by line amount. The same share
/// rule as a purchase discount: floors, then one paisa each to the largest remainders.
pub fn net_sales(amounts: &[i64], discount: i64) -> Result<Vec<i64>, String> {
    purchase::line_costs(amounts, discount, 0)
        .map_err(|_| "The bill discount cannot be shared over its lines".into())
}

/// Profit as a percent of the sale after discount, one decimal, rounded half-up on the
/// absolute value ("11.6", "-4.0"). None without a sale.
pub fn percent_of_sale(profit: i64, sale: i64) -> Result<Option<String>, String> {
    if sale <= 0 {
        return Ok(None);
    }
    let tenths = stock::div_round(i128::from(profit) * 1000, i128::from(sale))?;
    let sign = if tenths < 0 { "-" } else { "" };
    let size = tenths.unsigned_abs();
    Ok(Some(format!("{sign}{}.{}", size / 10, size % 10)))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn discount_shares_add_up_to_the_paisa() {
        let net = net_sales(&[62_500, 21_000, 140_000], 3_500).unwrap();
        assert_eq!(net, [61_521, 20_671, 137_808]);
        // Equal remainders: the first lines take the paisa.
        assert_eq!(net_sales(&[100, 100, 100], 100).unwrap(), [66, 67, 67]);
        assert_eq!(net_sales(&[100, 0], 100).unwrap(), [0, 0]);
        assert_eq!(net_sales(&[0, 0], 0).unwrap(), [0, 0]);
        assert!(net_sales(&[100], 101).is_err());
    }

    #[test]
    fn percent_is_of_sale_with_one_decimal() {
        let percent = |profit, sale| percent_of_sale(profit, sale).unwrap();
        assert_eq!(percent(6_000, 60_000).as_deref(), Some("10.0"));
        assert_eq!(percent(91_600, 850_000).as_deref(), Some("10.8"));
        assert_eq!(percent(-6_000, 150_000).as_deref(), Some("-4.0"));
        assert_eq!(percent(-3, 1_000).as_deref(), Some("-0.3"));
        assert_eq!(percent(-1, 10_000).as_deref(), Some("0.0"));
        assert_eq!(percent(-5, 10_000).as_deref(), Some("-0.1"));
        assert_eq!(percent(-200, 0), None);
        assert_eq!(
            percent(i64::MAX, 1).as_deref(),
            Some("922337203685477580700.0")
        );
    }
}
