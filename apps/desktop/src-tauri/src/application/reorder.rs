//! Explainable reorder signals, using current-valid saved purchase lines.
use super::{
    item_sales::{for_each_resolved_line_with_coverage, micro_units},
    support::required_business,
    Backend,
};
use crate::{
    domain::numbering,
    infrastructure::{item_sales::SavedLine, sqlite},
};
use chrono::{Duration, NaiveDate};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ReorderFilter {
    pub through: String,
    pub history_days: u32,
    pub party_id: Option<String>,
    pub offset: usize,
    pub limit: usize,
    pub expected_dataset_token: Option<String>,
    #[serde(default)]
    pub follow_up_only: bool,
}
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ReorderRow {
    pub party_id: String,
    pub party_name: String,
    pub item_id: Option<String>,
    pub item_name: Option<String>,
    pub unit: Option<String>,
    pub purchase_days: usize,
    pub invoice_count: usize,
    pub last_purchase_date: String,
    pub last_invoice_id: String,
    pub last_invoice_number: String,
    pub days_since: i64,
    pub median_gap_days: Option<i64>,
    pub min_gap_days: Option<i64>,
    pub max_gap_days: Option<i64>,
    pub estimated_next_date: Option<String>,
    pub days_late: Option<i64>,
    pub status: String,
    pub reason: String,
    pub party_bought_since_item: bool,
}
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FollowUpRow {
    pub party: ReorderRow,
    pub overdue_items: usize,
    pub due_soon_items: usize,
    pub max_days_late: i64,
    // Bounded preview; all item-level evidence remains accessible in Signals.
    pub preview_items: Vec<ReorderRow>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ReorderReport {
    pub dataset_token: String,
    pub from_date: String,
    pub through: String,
    pub rows: Vec<ReorderRow>,
    pub total_rows: usize,
    pub late_parties: usize,
    pub late_items: usize,
    pub due_soon: usize,
    pub excluded_unresolved_lines: u64,
    pub incomplete_parties: usize,
    pub unattributed_lines: u64,
    pub scoped_unresolved_lines: u64,
    pub follow_up_parties: usize,
    pub follow_ups: Vec<FollowUpRow>,
}

struct History {
    dates: BTreeSet<NaiveDate>,
    invoices: BTreeSet<String>,
    latest: SavedLine,
}
impl History {
    fn new(line: &SavedLine) -> Self {
        Self {
            dates: BTreeSet::new(),
            invoices: BTreeSet::new(),
            latest: line.clone(),
        }
    }
    fn record(&mut self, line: &SavedLine, date: NaiveDate) {
        self.dates.insert(date);
        self.invoices.insert(line.invoice_id.clone());
        if (&line.date, &line.invoice_id, line.position)
            > (
                &self.latest.date,
                &self.latest.invoice_id,
                self.latest.position,
            )
        {
            self.latest = line.clone();
        }
    }
}
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct PurchaseGaps {
    pub(super) median_days: Option<i64>,
    pub(super) min_days: Option<i64>,
    pub(super) max_days: Option<i64>,
}

impl PurchaseGaps {
    pub(super) fn supported(&self) -> bool {
        matches!((self.median_days, self.min_days, self.max_days),
            (Some(median), Some(min), Some(max)) if min * 2 >= median && max <= median * 2)
    }
}

pub(super) fn purchase_gaps(dates: &BTreeSet<NaiveDate>) -> PurchaseGaps {
    let mut gaps: Vec<_> = dates
        .iter()
        .zip(dates.iter().skip(1))
        .map(|(previous, next)| (*next - *previous).num_days())
        .collect();
    gaps.sort_unstable();
    let min = gaps.first().copied();
    let max = gaps.last().copied();
    let median = if gaps.len() >= 3 {
        let mid = gaps.len() / 2;
        Some(if gaps.len() % 2 == 0 {
            (gaps[mid - 1] + gaps[mid] + 1) / 2
        } else {
            gaps[mid]
        })
    } else {
        None
    };
    PurchaseGaps {
        median_days: median,
        min_days: min,
        max_days: max,
    }
}

fn signal(
    h: &History,
    through: NaiveDate,
    item: bool,
    incomplete: bool,
    bought_since: bool,
) -> Result<ReorderRow, String> {
    let last = *h.dates.last().ok_or("Missing purchase history")?;
    let gaps = purchase_gaps(&h.dates);
    let median = gaps.median_days;
    let (status, reason, next, late) = if incomplete {
        (
            "HISTORY_ONLY",
            "Unresolved imported lines affect this Party; alerts withheld.",
            None,
            None,
        )
    } else if median.is_none() {
        (
            "HISTORY_ONLY",
            "At least four distinct purchase dates are needed.",
            None,
            None,
        )
    } else if !gaps.supported() {
        (
            "HISTORY_ONLY",
            "Observed purchase intervals are irregular.",
            None,
            None,
        )
    } else if let Some(m) = median {
        let next = last
            .checked_add_signed(Duration::days(m))
            .ok_or("Estimated date overflow")?;
        let delta = (through - next).num_days();
        let status = if delta > 0 {
            "LATE"
        } else if -delta <= ((m + 4) / 5).max(1) {
            "DUE_SOON"
        } else {
            "NOT_DUE"
        };
        (
            status,
            "Based on median gap between distinct observed purchase days.",
            Some(next.to_string()),
            Some(delta.max(0)),
        )
    } else {
        unreachable!()
    };
    Ok(ReorderRow {
        party_id: h.latest.party_id.clone(),
        party_name: h.latest.party_name.clone(),
        item_id: item.then(|| h.latest.item_id.clone()),
        item_name: item.then(|| h.latest.name.clone()),
        unit: item.then(|| h.latest.unit.clone()),
        purchase_days: h.dates.len(),
        invoice_count: h.invoices.len(),
        last_purchase_date: last.to_string(),
        last_invoice_id: h.latest.invoice_id.clone(),
        last_invoice_number: h.latest.invoice_number.clone(),
        days_since: (through - last).num_days(),
        median_gap_days: median,
        min_gap_days: gaps.min_days,
        max_gap_days: gaps.max_days,
        estimated_next_date: next,
        days_late: late,
        status: status.into(),
        reason: reason.into(),
        party_bought_since_item: bought_since,
    })
}
impl Backend {
    pub fn reorder_opportunities(&self, f: ReorderFilter) -> Result<ReorderReport, String> {
        let through = numbering::date(&f.through, "Reference date")?;
        if !(1..=365).contains(&f.history_days)
            || !(1..=200).contains(&f.limit)
            || f.offset > 500_000
            || f.party_id
                .as_deref()
                .is_some_and(|id| id.is_empty() || id.trim() != id || id.len() > 128)
        {
            return Err("Invalid reorder history or page".into());
        }
        let from = through
            .checked_sub_signed(Duration::days(i64::from(f.history_days) - 1))
            .ok_or("History date overflow")?
            .to_string();
        let mut c = self.connection()?;
        let tx = c.transaction().map_err(sqlite::error)?;
        let business = required_business(&tx)?;
        let mut parties = BTreeMap::<String, History>::new();
        let mut items = BTreeMap::<(String, String, String), History>::new();
        let mut scanned = 0usize;
        let coverage =
            for_each_resolved_line_with_coverage(&tx, &business.id, &from, &f.through, |line| {
                scanned += 1;
                if scanned > 250_000 {
                    return Err("Too many saved lines; shorten history".into());
                }
                if f.party_id.as_ref().is_some_and(|id| id != &line.party_id) {
                    return Ok(());
                }
                if line.party_id.is_empty()
                    || line.item_id.is_empty()
                    || line.unit.is_empty()
                    || micro_units(&line.final_qty)? <= 0
                {
                    return Err("Invalid saved purchase identity or quantity".into());
                }
                let day = numbering::date(&line.date, "Purchase date")?;
                parties
                    .entry(line.party_id.clone())
                    .or_insert_with(|| History::new(&line))
                    .record(&line, day);
                items
                    .entry((
                        line.party_id.clone(),
                        line.item_id.clone(),
                        line.unit.clone(),
                    ))
                    .or_insert_with(|| History::new(&line))
                    .record(&line, day);
                Ok(())
            })?;
        // Attribution comes from verified invoice Party IDs. Never infer
        // which missing Item was purchased; suppress that Party's estimates.
        let unattributed = coverage.by_party.get("").copied().unwrap_or(0);
        let scoped_unresolved = match f.party_id.as_deref() {
            Some(id) => coverage
                .by_party
                .get(id)
                .copied()
                .unwrap_or(0)
                .checked_add(unattributed)
                .ok_or("Unresolved count overflow")?,
            None => coverage.total,
        };
        let mut rows = Vec::new();
        for h in parties.values() {
            rows.push(signal(
                h,
                through,
                false,
                coverage.incomplete(&h.latest.party_id),
                false,
            )?);
        }
        for ((party, _, _), h) in &items {
            let bought_since = parties
                .get(party)
                .is_some_and(|p| p.latest.date > h.latest.date);
            rows.push(signal(
                h,
                through,
                true,
                coverage.incomplete(party),
                bought_since,
            )?);
        }
        let priority = |s: &str| match s {
            "LATE" => 0,
            "DUE_SOON" => 1,
            "NOT_DUE" => 2,
            _ => 3,
        };
        rows.sort_by(|a, b| {
            priority(&a.status)
                .cmp(&priority(&b.status))
                .then_with(|| b.days_late.cmp(&a.days_late))
                .then_with(|| b.purchase_days.cmp(&a.purchase_days))
                .then_with(|| a.party_id.cmp(&b.party_id))
                .then_with(|| a.item_id.cmp(&b.item_id))
                .then_with(|| a.unit.cmp(&b.unit))
        });
        // Consolidate across the full result BEFORE paging. One Party appears
        // once even when it has many separate Item / Unit opportunities.
        let mut grouped = BTreeMap::<String, FollowUpRow>::new();
        for row in rows.iter().filter(|r| r.item_id.is_none()) {
            grouped.insert(
                row.party_id.clone(),
                FollowUpRow {
                    party: row.clone(),
                    overdue_items: 0,
                    due_soon_items: 0,
                    max_days_late: row.days_late.unwrap_or(0),
                    preview_items: Vec::new(),
                },
            );
        }
        for row in rows
            .iter()
            .filter(|r| r.item_id.is_some() && (r.status == "LATE" || r.status == "DUE_SOON"))
        {
            let g = grouped
                .get_mut(&row.party_id)
                .ok_or("Missing Party history")?;
            if row.status == "LATE" {
                g.overdue_items += 1;
            } else {
                g.due_soon_items += 1;
            }
            g.max_days_late = g.max_days_late.max(row.days_late.unwrap_or(0));
            if g.preview_items.len() < 3 {
                g.preview_items.push(row.clone());
            }
        }
        let mut follow_ups: Vec<_> = grouped
            .into_values()
            .filter(|g| {
                g.party.status == "LATE"
                    || g.party.status == "DUE_SOON"
                    || g.overdue_items > 0
                    || g.due_soon_items > 0
            })
            .collect();
        follow_ups.sort_by(|a, b| {
            b.max_days_late
                .cmp(&a.max_days_late)
                .then_with(|| b.overdue_items.cmp(&a.overdue_items))
                .then_with(|| b.due_soon_items.cmp(&a.due_soon_items))
                .then_with(|| b.party.purchase_days.cmp(&a.party.purchase_days))
                .then_with(|| a.party.party_id.cmp(&b.party.party_id))
        });
        let follow_up_parties = follow_ups.len();
        let token = sqlite::checksum(serde_json::to_string(&serde_json::json!({
            "version":2,"business":business.id,"from":from,"through":f.through,"party":f.party_id,
            "followUpOnly":f.follow_up_only,"coverage":coverage.by_party,"rows":rows
        })).map_err(|_| "Cannot fingerprint reorder report")?.as_bytes());
        if f.expected_dataset_token
            .as_ref()
            .is_some_and(|t| t != &token)
        {
            return Err("Purchase signals changed. Run report again.".into());
        }
        let total_rows = if f.follow_up_only {
            follow_up_parties
        } else {
            rows.len()
        };
        let late_parties = rows
            .iter()
            .filter(|r| r.item_id.is_none() && r.status == "LATE")
            .count();
        let late_items = rows
            .iter()
            .filter(|r| r.item_id.is_some() && r.status == "LATE")
            .count();
        let due_soon = rows.iter().filter(|r| r.status == "DUE_SOON").count();
        tx.commit().map_err(sqlite::error)?;
        Ok(ReorderReport {
            dataset_token: token,
            from_date: from,
            through: f.through,
            rows: if f.follow_up_only {
                Vec::new()
            } else {
                rows.into_iter().skip(f.offset).take(f.limit).collect()
            },
            follow_ups: if f.follow_up_only {
                follow_ups
                    .into_iter()
                    .skip(f.offset)
                    .take(f.limit)
                    .collect()
            } else {
                Vec::new()
            },
            total_rows,
            late_parties,
            late_items,
            due_soon,
            excluded_unresolved_lines: coverage.total,
            incomplete_parties: coverage.by_party.keys().filter(|id| !id.is_empty()).count(),
            unattributed_lines: unattributed,
            scoped_unresolved_lines: scoped_unresolved,
            follow_up_parties,
        })
    }
}
