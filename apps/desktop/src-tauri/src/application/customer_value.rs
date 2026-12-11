//! Observed customer activity from current-valid saved invoice headers.
use super::{
    reorder::{purchase_gaps, PurchaseGaps},
    support::required_business,
    Backend,
};
use crate::{
    domain::numbering,
    infrastructure::{item_sales, legacy, sqlite},
};
use chrono::{Duration, NaiveDate};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};

const HISTORY_DAYS: i64 = 365;
const MAX_INVOICES: usize = 100_000;

#[derive(Debug, Clone, Copy, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum CustomerSignal {
    HighValue,
    Frequent,
    NewObserved,
    Declining,
    Inactive,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct CustomerValueFilter {
    pub through: String,
    pub period_days: u16,
    pub party_id: Option<String>,
    pub signal: Option<CustomerSignal>,
    pub offset: usize,
    pub limit: usize,
    pub expected_dataset_token: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CustomerValuePeriod {
    from_date: String,
    to_date: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CustomerValueTotals {
    net_paise: String,
    invoice_count: usize,
    purchase_days: usize,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CustomerValueRow {
    party_id: String,
    party_name: String,
    current: CustomerValueTotals,
    prior: CustomerValueTotals,
    change_paise: String,
    change_percent: Option<String>,
    first_observed_date: String,
    last_purchase_date: String,
    last_invoice_id: String,
    last_invoice_number: String,
    days_since: i64,
    history_purchase_days: usize,
    gaps: PurchaseGaps,
    cadence_supported: bool,
    signals: Vec<CustomerSignal>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CustomerValueReport {
    dataset_token: String,
    history_from: String,
    current: CustomerValuePeriod,
    prior: CustomerValuePeriod,
    import_cutoff: Option<String>,
    comparison_may_be_incomplete: bool,
    high_value_threshold_paise: Option<String>,
    total_rows: usize,
    rows: Vec<CustomerValueRow>,
}

#[derive(Default)]
struct PeriodTotals {
    net: i64,
    invoice_count: usize,
    days: BTreeSet<NaiveDate>,
}

impl PeriodTotals {
    fn record(&mut self, day: NaiveDate, net: i64) -> Result<(), String> {
        self.net = self
            .net
            .checked_add(net)
            .ok_or("Customer net invoice total exceeds supported money limit")?;
        self.invoice_count += 1;
        self.days.insert(day);
        Ok(())
    }

    fn output(self) -> CustomerValueTotals {
        CustomerValueTotals {
            net_paise: self.net.to_string(),
            invoice_count: self.invoice_count,
            purchase_days: self.days.len(),
        }
    }
}

#[derive(Default)]
struct PartyHistory {
    current: PeriodTotals,
    prior: PeriodTotals,
    days: BTreeSet<NaiveDate>,
    latest: Option<item_sales::SavedInvoice>,
}

fn percent_change(delta: i64, prior: i64) -> Option<String> {
    if prior == 0 {
        return None;
    }
    let prior = i128::from(prior);
    let rounded = (i128::from(delta).abs() * 10_000 + prior / 2) / prior;
    let sign = if delta < 0 && rounded != 0 { "-" } else { "" };
    Some(format!("{sign}{}.{:02}", rounded / 100, rounded % 100))
}

impl PartyHistory {
    fn output(
        self,
        through: NaiveDate,
        current_start: NaiveDate,
        incomplete: bool,
        threshold: Option<i64>,
    ) -> Result<CustomerValueRow, String> {
        let latest = self.latest.ok_or("Missing saved invoice")?;
        let first = *self.days.first().ok_or("Missing purchase days")?;
        let last = *self.days.last().ok_or("Missing purchase days")?;
        let days_since = (through - last).num_days();
        let gaps = purchase_gaps(&self.days);
        let cadence_supported = gaps.supported();
        let change = self
            .current
            .net
            .checked_sub(self.prior.net)
            .ok_or("Customer net invoice change overflow")?;
        let change_percent = percent_change(change, self.prior.net);
        let mut signals = Vec::new();
        if threshold.is_some_and(|min| self.current.net >= min) {
            signals.push(CustomerSignal::HighValue);
        }
        if self.current.days.len() >= 4 {
            signals.push(CustomerSignal::Frequent);
        }
        if first >= current_start {
            signals.push(CustomerSignal::NewObserved);
        }
        if !incomplete
            && self.prior.days.len() >= 2
            && self.prior.net > 0
            && i128::from(change) * 5 <= -i128::from(self.prior.net)
        {
            signals.push(CustomerSignal::Declining);
        }
        if !incomplete
            && self.current.days.is_empty()
            && cadence_supported
            && gaps.max_days.is_some_and(|max| days_since > max)
        {
            signals.push(CustomerSignal::Inactive);
        }
        Ok(CustomerValueRow {
            party_id: latest.party_id,
            party_name: latest.party_name,
            current: self.current.output(),
            prior: self.prior.output(),
            change_paise: change.to_string(),
            change_percent,
            first_observed_date: first.to_string(),
            last_purchase_date: last.to_string(),
            last_invoice_id: latest.id,
            last_invoice_number: latest.number,
            days_since,
            history_purchase_days: self.days.len(),
            gaps,
            cadence_supported,
            signals,
        })
    }
}

impl Backend {
    pub fn customer_value(
        &self,
        filter: CustomerValueFilter,
    ) -> Result<CustomerValueReport, String> {
        let through = numbering::date(&filter.through, "Reference date")?;
        if ![30, 90, 180].contains(&filter.period_days)
            || !(1..=200).contains(&filter.limit)
            || filter.offset >= MAX_INVOICES
            || filter.offset > 0 && filter.expected_dataset_token.is_none()
            || filter
                .party_id
                .as_deref()
                .is_some_and(|id| id.is_empty() || id.trim() != id || id.len() > 128)
        {
            return Err("Invalid customer value scope or page".into());
        }
        let span = i64::from(filter.period_days);
        let current_start = through - Duration::days(span - 1);
        let prior_start = current_start - Duration::days(span);
        let history_from = (through - Duration::days(HISTORY_DAYS - 1)).to_string();
        numbering::date(&history_from, "History start")?;
        let current = CustomerValuePeriod {
            from_date: current_start.to_string(),
            to_date: filter.through.clone(),
        };
        let prior = CustomerValuePeriod {
            from_date: prior_start.to_string(),
            to_date: (current_start - Duration::days(1)).to_string(),
        };

        let mut db = self.connection()?;
        let tx = db.transaction().map_err(sqlite::error)?;
        let business = required_business(&tx)?;
        let import_cutoff = legacy::cutoff(&tx)?;
        let incomplete = import_cutoff
            .as_ref()
            .is_some_and(|cutoff| cutoff > &prior.from_date);
        let mut histories = BTreeMap::<String, PartyHistory>::new();
        let mut scanned = 0;
        item_sales::for_each_issued_invoice(
            &tx,
            &business.id,
            &history_from,
            &filter.through,
            |invoice| {
                scanned += 1;
                if scanned > MAX_INVOICES {
                    return Err("Customer value history exceeds 100,000 saved invoices. Choose an earlier reference date.".into());
                }
                if invoice.party_id.is_empty() || invoice.total_paise < 0 {
                    return Err("Invalid saved invoice Party or net amount".into());
                }
                let day = numbering::date(&invoice.date, "Saved invoice date")?;
                let h = histories.entry(invoice.party_id.clone()).or_default();
                h.days.insert(day);
                if day >= current_start {
                    h.current.record(day, invoice.total_paise)?;
                } else if day >= prior_start {
                    h.prior.record(day, invoice.total_paise)?;
                }
                if h.latest
                    .as_ref()
                    .is_none_or(|latest| (&invoice.date, &invoice.id) > (&latest.date, &latest.id))
                {
                    h.latest = Some(invoice);
                }
                Ok(())
            },
        )?;

        // Compute the threshold before Party or signal filtering so a selected
        // Party receives the same signals as it does in the business-wide view.
        let mut positive: Vec<_> = histories
            .values()
            .map(|h| h.current.net)
            .filter(|net| *net > 0)
            .collect();
        positive.sort_unstable_by(|a, b| b.cmp(a));
        let threshold = (positive.len() >= 5).then(|| positive[positive.len().div_ceil(5) - 1]);
        let mut histories: Vec<_> = histories.into_iter().collect();
        histories.sort_by(|(id_a, a), (id_b, b)| {
            b.current
                .net
                .cmp(&a.current.net)
                .then_with(|| id_a.cmp(id_b))
        });
        let mut rows = Vec::new();
        for (id, history) in histories {
            if filter.party_id.as_ref().is_some_and(|party| party != &id) {
                continue;
            }
            let row = history.output(through, current_start, incomplete, threshold)?;
            if filter
                .signal
                .is_none_or(|signal| row.signals.contains(&signal))
            {
                rows.push(row);
            }
        }
        let fingerprint = serde_json::to_vec(&(
            1,
            &business.id,
            &history_from,
            &current,
            &prior,
            &import_cutoff,
            &filter.party_id,
            &filter.signal,
            threshold,
            &rows,
        ))
        .map_err(|_| "Cannot fingerprint customer value report")?;
        let token = sqlite::checksum(&fingerprint);
        if filter
            .expected_dataset_token
            .as_ref()
            .is_some_and(|expected| expected != &token)
        {
            return Err("Customer value results changed. Run report again.".into());
        }
        tx.commit().map_err(sqlite::error)?;
        Ok(CustomerValueReport {
            dataset_token: token,
            history_from,
            current,
            prior,
            import_cutoff,
            comparison_may_be_incomplete: incomplete,
            high_value_threshold_paise: threshold.map(|net| net.to_string()),
            total_rows: rows.len(),
            rows: rows
                .into_iter()
                .skip(filter.offset)
                .take(filter.limit)
                .collect(),
        })
    }
}
