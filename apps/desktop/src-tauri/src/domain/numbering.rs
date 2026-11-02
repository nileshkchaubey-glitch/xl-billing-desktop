use chrono::{Datelike, NaiveDate};

pub const SEQUENCE_LIMIT: &str = "Invoice sequence limit reached. Choose another supported format; existing invoice numbers cannot be reused.";

/// Exact ASCII INV-[0-9]+, case insensitive. Never use SQLite CAST/MAX on
/// text serials: CAST clamps overflow and lexical ordering misorders 9999/10000.
pub fn continuous_serial(number: &str) -> Result<Option<i64>, String> {
    let Some(prefix) = number.get(..4) else {
        return Ok(None);
    };
    let digits = &number[4..];
    if !prefix.eq_ignore_ascii_case("INV-")
        || digits.is_empty()
        || !digits.bytes().all(|byte| byte.is_ascii_digit())
    {
        return Ok(None);
    }
    let mut serial = 0_i64;
    for digit in digits.bytes() {
        serial = serial
            .checked_mul(10)
            .and_then(|value| value.checked_add(i64::from(digit - b'0')))
            .ok_or(SEQUENCE_LIMIT)?;
    }
    Ok(Some(serial))
}

pub fn next_sequence(sequence: i64) -> Result<i64, String> {
    if sequence < 1 {
        return Err("Stored invoice sequence is invalid; use the recovery guide".into());
    }
    sequence.checked_add(1).ok_or_else(|| SEQUENCE_LIMIT.into())
}

pub fn date(value: &str, field: &str) -> Result<NaiveDate, String> {
    if value.len() != 10
        || value.as_bytes()[4] != b'-'
        || value.as_bytes()[7] != b'-'
        || !value
            .bytes()
            .enumerate()
            .all(|(index, byte)| index == 4 || index == 7 || byte.is_ascii_digit())
    {
        return Err(format!(
            "{field} must be a real calendar date in YYYY-MM-DD format"
        ));
    }
    let parsed = NaiveDate::parse_from_str(value, "%Y-%m-%d")
        .map_err(|_| format!("{field} must be a real calendar date"))?;
    if !(1900..=9998).contains(&parsed.year()) {
        return Err(format!("{field} year must be between 1900 and 9998"));
    }
    Ok(parsed)
}

pub fn financial_year(date: NaiveDate) -> String {
    let start = if date.month() < 4 {
        date.year() - 1
    } else {
        date.year()
    };
    format!("{start}-{:02}", (start + 1) % 100)
}
