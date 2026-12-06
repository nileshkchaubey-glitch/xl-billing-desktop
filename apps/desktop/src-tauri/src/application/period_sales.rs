//! Period sales reuse the authoritative historical financial SALES dataset.
use super::{dto::ReportFilter, reports::report_dataset, Backend};
use crate::{
    domain::{money, numbering},
    infrastructure::sqlite,
};
use chrono::{Datelike, NaiveDate};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct PeriodSalesFilter {
    pub party_id: Option<String>,
    pub from_date: String,
    pub to_date: String,
    pub as_of_date: String,
    pub group_by: String,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct PeriodSalesRow {
    pub period: String,
    pub from_date: String,
    pub to_date: String,
    pub net_sales_paise: String,
    pub invoice_count: u64,
    pub partial: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PeriodSalesReport {
    pub dataset_token: String,
    pub rows: Vec<PeriodSalesRow>,
    pub net_sales_paise: String,
    pub invoice_count: u64,
}

struct Bucket {
    first: NaiveDate,
    last: NaiveDate,
    amount: i64,
    count: u64,
}
fn key(day: NaiveDate, group: &str) -> String {
    match group {
        "DAY" => day.to_string(),
        "MONTH" => format!("{:04}-{:02}", day.year(), day.month()),
        _ => format!("{:04}", day.year()),
    }
}
fn add(a: i64, b: i64) -> Result<i64, String> {
    a.checked_add(b)
        .ok_or_else(|| "Sales total exceeds supported money limit".into())
}

impl Backend {
    pub fn period_sales(&self, filter: PeriodSalesFilter) -> Result<PeriodSalesReport, String> {
        let from = numbering::date(&filter.from_date, "From date")?;
        let to = numbering::date(&filter.to_date, "To date")?;
        let as_of = numbering::date(&filter.as_of_date, "As of date")?;
        if from > to || to > as_of || (to - from).num_days() >= 3660 {
            return Err(
                "Choose an ordered range of at most 3660 days ending on or before As of date"
                    .into(),
            );
        }
        if !["DAY", "MONTH", "YEAR"].contains(&filter.group_by.as_str()) {
            return Err("Choose Day, Month or Year".into());
        }
        if filter
            .party_id
            .as_deref()
            .is_some_and(|id| id.is_empty() || id.trim() != id || id.len() > 128)
        {
            return Err("Invalid Party identity".into());
        }
        let mut c = self.connection()?;
        let tx = c.transaction().map_err(sqlite::error)?;
        let sales = report_dataset(
            &tx,
            &ReportFilter {
                kind: "SALES".into(),
                party_id: filter.party_id.clone(),
                from_date: Some(filter.from_date.clone()),
                to_date: Some(filter.to_date.clone()),
                as_of_date: filter.as_of_date.clone(),
                offset: 0,
                limit: 200,
            },
        )?;
        let mut buckets = BTreeMap::<String, Bucket>::new();
        let mut day = from;
        loop {
            buckets
                .entry(key(day, &filter.group_by))
                .and_modify(|b| b.last = day)
                .or_insert(Bucket {
                    first: day,
                    last: day,
                    amount: 0,
                    count: 0,
                });
            if day == to {
                break;
            }
            day = day.succ_opt().ok_or("Date overflow")?;
        }
        for row in &sales.rows {
            if row.kind != "INVOICE" {
                return Err("Unexpected SALES dataset row".into());
            }
            let date = numbering::date(&row.date, "Saved invoice date")?;
            let b = buckets
                .get_mut(&key(date, &filter.group_by))
                .ok_or("Invoice outside requested period")?;
            if date < b.first || date > b.last {
                return Err("Invoice outside requested range".into());
            }
            b.amount = add(
                b.amount,
                money::paise(&row.debit_paise, "Net invoice sales")?,
            )?;
            b.count = b.count.checked_add(1).ok_or("Invoice count overflow")?;
        }
        let mut total = 0;
        let mut count = 0_u64;
        let mut rows = Vec::new();
        for (period, b) in buckets {
            total = add(total, b.amount)?;
            count = count.checked_add(b.count).ok_or("Invoice count overflow")?;
            let starts = b
                .first
                .pred_opt()
                .is_none_or(|d| key(d, &filter.group_by) != period);
            let ends = b
                .last
                .succ_opt()
                .is_none_or(|d| key(d, &filter.group_by) != period);
            rows.push(PeriodSalesRow {
                period,
                from_date: b.first.to_string(),
                to_date: b.last.to_string(),
                net_sales_paise: b.amount.to_string(),
                invoice_count: b.count,
                partial: !(starts && ends),
            });
        }
        if total.to_string() != sales.debit_paise
            || i64::try_from(count).ok() != Some(sales.total_rows)
        {
            return Err("Period sales do not reconcile with source report".into());
        }
        let token = sqlite::checksum(
            serde_json::to_string(&serde_json::json!({
                "source": sales.dataset_token, "group": filter.group_by, "rows": rows
            }))
            .map_err(|_| "Cannot fingerprint period report")?
            .as_bytes(),
        );
        tx.commit().map_err(sqlite::error)?;
        Ok(PeriodSalesReport {
            dataset_token: token,
            rows,
            net_sales_paise: total.to_string(),
            invoice_count: count,
        })
    }
}
