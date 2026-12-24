//! Bounded read-only view of the existing report authority, in one SQLite snapshot.
use super::{dto::*, reports::report_dataset, Backend};
use crate::{
    domain::{money, numbering},
    infrastructure::sqlite,
};
use chrono::{Datelike, Duration};
use std::collections::BTreeMap;

fn add(a: i64, b: i64) -> Result<i64, String> {
    a.checked_add(b)
        .ok_or_else(|| "Dashboard total exceeds the supported money limit".into())
}

fn snapshot(
    c: &rusqlite::Connection,
    period: DashboardPeriod,
    monthly: bool,
) -> Result<DashboardSnapshot, String> {
    let from = numbering::date(&period.from_date, "From date")?;
    let to = numbering::date(&period.to_date, "To date")?;
    if from > to || (to - from).num_days() > 365 {
        return Err("Choose an ordered range of at most 366 days".into());
    }
    let filter = |kind: &str, in_period: bool| ReportFilter {
        kind: kind.into(),
        party_id: None,
        from_date: in_period.then(|| period.from_date.clone()),
        to_date: Some(period.to_date.clone()),
        as_of_date: period.to_date.clone(),
        offset: 0,
        limit: 200,
    };
    let sales = report_dataset(c, &filter("SALES", true))?;
    let debt = report_dataset(c, &filter("RECEIVABLES", false))?;
    let statement = report_dataset(c, &filter("STATEMENT", true))?;
    let mut received = 0;
    let mut reversed = 0;
    let mut non_cash = 0;
    for row in &statement.rows {
        match row.kind.as_str() {
            "RECEIPT" => received = add(received, money::paise(&row.credit_paise, "Receipt")?)?,
            "REVERSAL" => reversed = add(reversed, money::paise(&row.debit_paise, "Reversal")?)?,
            "NON_CASH_DISCOUNT" => {
                non_cash = add(
                    non_cash,
                    money::paise(&row.credit_paise, "Non-cash discount")?,
                )?
            }
            _ => {}
        }
    }
    // Daily for short periods; calendar-month buckets for longer periods.
    let bucket = |day: chrono::NaiveDate| {
        if monthly {
            format!("{:04}-{:02}", day.year(), day.month())
        } else {
            day.to_string()
        }
    };
    let mut series = BTreeMap::new();
    let mut day = from;
    while day <= to {
        series.entry(bucket(day)).or_insert((0_i64, 0_i64));
        day += Duration::days(1);
    }
    for row in &sales.rows {
        let key = bucket(numbering::date(&row.date, "Sales date")?);
        let value = series
            .get_mut(&key)
            .ok_or("Sales date outside Dashboard period")?;
        value.0 = add(value.0, money::paise(&row.debit_paise, "Sales")?)?;
        value.1 = value
            .1
            .checked_add(1)
            .ok_or("Dashboard invoice count overflow")?;
    }
    // The report gives the oldest first and one day in the order the bills were
    // saved, so its last rows are the newest bills.
    let recent_invoices = sales.rows.into_iter().rev().take(5).collect();
    Ok(DashboardSnapshot {
        period,
        sales_paise: sales.debit_paise,
        invoice_count: sales.total_rows,
        receipts_paise: received.to_string(),
        reversals_paise: reversed.to_string(),
        payments_received_paise: received
            .checked_sub(reversed)
            .ok_or("Cash total overflow")?
            .to_string(),
        non_cash_discounts_paise: non_cash.to_string(),
        outstanding_paise: debt.balance_paise,
        receivable_count: debt.total_rows,
        series: series
            .into_iter()
            .map(|(date, (total, count))| DashboardPoint {
                date,
                sales_paise: total.to_string(),
                invoice_count: count,
            })
            .collect(),
        recent_invoices,
    })
}

/// What is due now, as on Parties: as of the last supported day a report has
/// every saved bill and receipt, whatever its date (FIN-18).
fn due_now(c: &rusqlite::Connection) -> Result<FinancialReport, String> {
    report_dataset(
        c,
        &ReportFilter {
            kind: "RECEIVABLES".into(),
            party_id: None,
            from_date: None,
            to_date: None,
            as_of_date: "9998-12-31".into(),
            offset: 0,
            limit: 1,
        },
    )
}

fn duration(period: &DashboardPeriod) -> Result<i64, String> {
    let from = numbering::date(&period.from_date, "From date")?;
    let to = numbering::date(&period.to_date, "To date")?;
    let days = (to - from).num_days();
    if !(0..=365).contains(&days) {
        return Err("Choose an ordered range of at most 366 days".into());
    }
    Ok(days + 1)
}

// Percentages are rounded half-up to two decimal places using widened integer
// arithmetic. Money remains checked i64 paise; no floating-point calculation.
fn percent(numerator: i64, denominator: i64) -> String {
    let points =
        (i128::from(numerator) * 10_000 + i128::from(denominator) / 2) / i128::from(denominator);
    let fraction = points % 100;
    if fraction == 0 {
        (points / 100).to_string()
    } else {
        format!("{}.{:02}", points / 100, fraction)
            .trim_end_matches('0')
            .to_string()
    }
}
fn difference(current: &str, baseline: &str) -> Result<String, String> {
    let parse = |text: &str| {
        text.parse::<i64>()
            .map_err(|_| "Invalid Dashboard measure".to_string())
    };
    parse(current)?
        .checked_sub(parse(baseline)?)
        .map(|n| n.to_string())
        .ok_or_else(|| "Dashboard change exceeds the supported money limit".into())
}
impl Backend {
    pub fn dashboard(
        &self,
        period: DashboardPeriod,
        comparison: Option<DashboardPeriod>,
    ) -> Result<DashboardProjection, String> {
        let days = duration(&period)?;
        let baseline_days = comparison
            .as_ref()
            .map(duration)
            .transpose()?
            .unwrap_or(days);
        let monthly = days.max(baseline_days) > 62;
        let mut c = self.connection()?;
        let tx = c.transaction().map_err(sqlite::error)?;
        let current = snapshot(&tx, period, monthly)?;
        let comparison = comparison
            .map(|period| {
                let baseline = snapshot(&tx, period, monthly)?;
                let sales = money::paise(&current.sales_paise, "Sales")?;
                let prior = money::paise(&baseline.sales_paise, "Baseline sales")?;
                let benchmark = (prior > 0).then(|| SalesBenchmark {
                    achieved_percent: percent(sales, prior),
                    remaining_percent: percent(prior.saturating_sub(sales).max(0), prior),
                    exceeded_percent: percent(sales.saturating_sub(prior).max(0), prior),
                    remaining_paise: prior.saturating_sub(sales).max(0).to_string(),
                    state: if sales < prior {
                        "PROGRESS"
                    } else if sales == prior {
                        "MATCHED"
                    } else {
                        "EXCEEDED"
                    }
                    .into(),
                });
                Ok::<_, String>(DashboardComparison {
                    sales_delta_paise: difference(&current.sales_paise, &baseline.sales_paise)?,
                    payments_delta_paise: difference(
                        &current.payments_received_paise,
                        &baseline.payments_received_paise,
                    )?,
                    outstanding_delta_paise: difference(
                        &current.outstanding_paise,
                        &baseline.outstanding_paise,
                    )?,
                    baseline,
                    benchmark,
                })
            })
            .transpose()?;
        let now = due_now(&tx)?;
        Ok(DashboardProjection {
            current,
            comparison,
            due_now_paise: now.balance_paise,
            due_now_count: now.total_rows,
        })
    }
}
