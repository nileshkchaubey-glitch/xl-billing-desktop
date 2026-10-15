/// Nonnegative integer paise; textual IPC keeps all 64 bits exact in JavaScript.
pub fn paise(value: &str, field: &str) -> Result<i64, String> {
    if value.is_empty() || value.len() > 32 || !value.bytes().all(|c| c.is_ascii_digit()) {
        return Err(format!(
            "{field} must be a nonnegative integer paise string"
        ));
    }
    value
        .parse::<i64>()
        .map_err(|_| format!("{field} exceeds the supported money limit"))
}

/// Parse plain decimal into a fixed-point integer, rejecting exponent/NaN syntax.
pub fn decimal(value: &str, precision: u8, field: &str) -> Result<i64, String> {
    if value.is_empty() || value.len() > 32 || precision > 3 {
        return Err(format!(
            "{field} must be a plain decimal with at most {precision} decimal places"
        ));
    }
    let mut parts = value.split('.');
    let whole = parts.next().unwrap_or_default();
    let fraction = parts.next();
    if parts.next().is_some() || whole.is_empty() || !whole.bytes().all(|c| c.is_ascii_digit()) {
        return Err(format!("{field} must be a plain nonnegative decimal"));
    }
    let fraction = match fraction {
        Some(f)
            if f.is_empty()
                || f.len() > usize::from(precision)
                || !f.bytes().all(|c| c.is_ascii_digit()) =>
        {
            return Err(format!("{field} allows at most {precision} decimal places"))
        }
        value => value.unwrap_or_default(),
    };
    let scale = 10_i128.pow(u32::from(precision));
    let whole: i128 = whole
        .parse()
        .map_err(|_| format!("{field} exceeds the supported limit"))?;
    let fractional: i128 = if fraction.is_empty() {
        0
    } else {
        fraction.parse().map_err(|_| format!("Invalid {field}"))?
    };
    let amount = whole
        .checked_mul(scale)
        .and_then(|v| {
            v.checked_add(fractional * 10_i128.pow(u32::from(precision) - fraction.len() as u32))
        })
        .ok_or_else(|| format!("{field} exceeds the supported limit"))?;
    i64::try_from(amount).map_err(|_| format!("{field} exceeds the supported limit"))
}

pub fn display_decimal(value: i64, precision: u8) -> String {
    let scale = 10_i64.pow(u32::from(precision));
    let whole = value / scale;
    let fraction = value % scale;
    if fraction == 0 {
        return whole.to_string();
    }
    let digits = format!("{:0width$}", fraction, width = usize::from(precision));
    format!("{whole}.{}", digits.trim_end_matches('0'))
}

pub fn quantity(value: &str, precision: u8) -> Result<i64, String> {
    let raw = decimal(value, precision, "Qty")?;
    if raw <= 0 {
        return Err("Qty must be greater than zero".into());
    }
    raw.checked_mul(10_i64.pow(u32::from(3 - precision)))
        .ok_or_else(|| "Qty exceeds the supported limit".into())
}

pub fn packs(value: &str) -> Result<Option<i64>, String> {
    if value.is_empty() {
        return Ok(None);
    }
    let count = paise(value, "Packs")?;
    if count == 0 {
        return Err("Packs must be a positive whole number or blank for Open Box".into());
    }
    Ok(Some(count))
}

pub fn rounded_product(quantity_thousandths: i64, rate: i64) -> Result<i64, String> {
    let value = i128::from(quantity_thousandths)
        .checked_mul(i128::from(rate))
        .and_then(|v| v.checked_add(500))
        .ok_or_else(|| "Line amount overflow".to_string())?
        / 1000;
    i64::try_from(value).map_err(|_| "Line amount exceeds the supported money limit".into())
}

pub fn percentage_discount(subtotal: i64, percent: &str) -> Result<i64, String> {
    let hundredths = decimal(percent, 2, "Discount percent")?;
    if hundredths > 10_000 {
        return Err("Discount percent must be between 0 and 100".into());
    }
    let result = (i128::from(subtotal) * i128::from(hundredths) + 5000) / 10_000;
    i64::try_from(result).map_err(|_| "Discount overflow".into())
}
