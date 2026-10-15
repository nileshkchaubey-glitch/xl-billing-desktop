use chrono::{Datelike, NaiveDate};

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
