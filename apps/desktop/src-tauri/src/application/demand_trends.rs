//! Equal-period observed Item demand from saved invoice lines.
use super::{
    item_sales::{micro_units, scan_resolved_lines},
    sales_analytics::{frame, valid_id},
    support::required_business,
    Backend,
};
use crate::{
    domain::numbering,
    infrastructure::{item_sales::SavedLine, legacy, queries, sqlite},
};
use chrono::Duration;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{
    cmp::Ordering,
    collections::{BTreeMap, BTreeSet},
};

const MAX_SCAN_WORK: usize = 250_000;
const MAX_PAGE: usize = 200;

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct DemandTrendsFilter {
    pub through: String,
    pub period_days: u16,
    pub item_id: Option<String>,
    pub party_id: Option<String>,
    pub offset: usize,
    pub limit: usize,
    pub expected_dataset_token: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Window {
    from_date: String,
    to_date: String,
}

#[derive(Serialize, PartialEq, Eq, PartialOrd, Ord)]
#[serde(rename_all = "camelCase")]
struct InvoiceReference {
    date: String,
    id: String,
    number: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Period {
    quantity_micro_units: String,
    line_value_paise: String,
    invoice_count: usize,
    purchase_days: usize,
    latest_invoice: Option<InvoiceReference>,
}

#[derive(Serialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
enum QuantityTrend {
    NoPriorPurchases,
    Higher,
    Lower,
    Unchanged,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Change {
    absolute: String,
    percent: Option<String>,
}

impl Change {
    fn between(current: i128, prior: i128) -> Result<Self, String> {
        let delta = current.checked_sub(prior).ok_or("Demand change overflow")?;
        let percent = if prior > 0 {
            let rounded = delta
                .abs()
                .checked_mul(10_000)
                .and_then(|scaled| scaled.checked_add(prior / 2))
                .ok_or("Demand percentage overflow")?
                / prior;
            let sign = if delta < 0 && rounded != 0 { "-" } else { "" };
            Some(format!("{sign}{}.{:02}", rounded / 100, rounded % 100))
        } else {
            None
        };
        Ok(Self {
            absolute: delta.to_string(),
            percent,
        })
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct DemandRow {
    item_id: String,
    item_name: String,
    unit: String,
    current: Period,
    prior: Period,
    quantity_change: Change,
    value_change: Change,
    quantity_trend: Option<QuantityTrend>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Coverage {
    import_cutoff: Option<String>,
    starts_before_cutoff: bool,
    unresolved_imported_lines: u64,
    header_only_imports: usize,
    unattributed_lines: usize,
}

impl Coverage {
    fn incomplete(&self) -> bool {
        self.starts_before_cutoff
            || self.unresolved_imported_lines > 0
            || self.header_only_imports > 0
            || self.unattributed_lines > 0
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DemandTrendsReport {
    current: Window,
    prior: Window,
    item_id: Option<String>,
    party_id: Option<String>,
    coverage: Coverage,
    dataset_token: String,
    total_rows: usize,
    rows: Vec<DemandRow>,
}

#[derive(Default)]
struct Totals {
    quantity: i128,
    value: i128,
    invoices: BTreeSet<String>,
    dates: BTreeSet<String>,
    latest: Option<(InvoiceReference, usize, String)>,
}

impl Totals {
    fn record(&mut self, line: SavedLine) -> Result<(), String> {
        let quantity = micro_units(&line.final_qty)?;
        if quantity <= 0 || line.amount_paise < 0 {
            return Err("Saved invoice line has invalid quantity or value".into());
        }
        self.quantity = self
            .quantity
            .checked_add(quantity)
            .ok_or("Demand quantity overflow")?;
        self.value = self
            .value
            .checked_add(i128::from(line.amount_paise))
            .ok_or("Demand line value overflow")?;
        self.invoices.insert(line.invoice_id.clone());
        self.dates.insert(line.date.clone());
        let source = InvoiceReference {
            date: line.date,
            id: line.invoice_id,
            number: line.invoice_number,
        };
        if self
            .latest
            .as_ref()
            .is_none_or(|(invoice, position, _)| (&source, line.position) > (invoice, *position))
        {
            self.latest = Some((source, line.position, line.name));
        }
        Ok(())
    }

    fn output(self) -> Period {
        Period {
            quantity_micro_units: self.quantity.to_string(),
            line_value_paise: self.value.to_string(),
            invoice_count: self.invoices.len(),
            purchase_days: self.dates.len(),
            latest_invoice: self.latest.map(|(source, _, _)| source),
        }
    }
}

#[derive(Default)]
struct Comparison {
    current: Totals,
    prior: Totals,
}

impl Comparison {
    fn output(
        self,
        (item_id, unit): (String, String),
        incomplete: bool,
    ) -> Result<DemandRow, String> {
        let latest = self
            .current
            .latest
            .as_ref()
            .or(self.prior.latest.as_ref())
            .ok_or("Missing demand source invoice")?;
        let quantity_trend =
            (!incomplete).then(|| match self.current.quantity.cmp(&self.prior.quantity) {
                _ if self.prior.invoices.is_empty() => QuantityTrend::NoPriorPurchases,
                Ordering::Greater => QuantityTrend::Higher,
                Ordering::Less => QuantityTrend::Lower,
                Ordering::Equal => QuantityTrend::Unchanged,
            });
        Ok(DemandRow {
            item_id,
            item_name: latest.2.clone(),
            unit,
            quantity_change: Change::between(self.current.quantity, self.prior.quantity)?,
            value_change: Change::between(self.current.value, self.prior.value)?,
            current: self.current.output(),
            prior: self.prior.output(),
            quantity_trend,
        })
    }
}

impl Backend {
    pub fn demand_trends(&self, filter: DemandTrendsFilter) -> Result<DemandTrendsReport, String> {
        if !(1..=183).contains(&filter.period_days)
            || !(1..=MAX_PAGE).contains(&filter.limit)
            || filter.offset >= MAX_SCAN_WORK
            || (filter.offset > 0 && filter.expected_dataset_token.is_none())
            || !valid_id(filter.item_id.as_deref())
            || !valid_id(filter.party_id.as_deref())
        {
            return Err("Invalid demand report scope or page".into());
        }
        let through = numbering::date(&filter.through, "Reference date")?;
        let span = Duration::days(i64::from(filter.period_days));
        let current_start = through - span + Duration::days(1);
        let current = Window {
            from_date: current_start.to_string(),
            to_date: filter.through,
        };
        let prior = Window {
            from_date: (current_start - span).to_string(),
            to_date: (current_start - Duration::days(1)).to_string(),
        };
        numbering::date(&prior.from_date, "Prior start date")?;

        let mut db = self.connection()?;
        let tx = db.transaction().map_err(sqlite::error)?;
        let business = required_business(&tx)?;
        if let Some(id) = &filter.item_id {
            queries::item(&tx, id, &business.id)?;
        }
        if let Some(id) = &filter.party_id {
            queries::party(&tx, id, &business.id)?;
        }
        let import_cutoff = legacy::cutoff(&tx)?;
        let mut hash = Sha256::new();
        for value in [
            "xl-demand-trends/v1",
            &business.id,
            &prior.from_date,
            &current.from_date,
            &current.to_date,
            filter.item_id.as_deref().unwrap_or(""),
            filter.party_id.as_deref().unwrap_or(""),
        ] {
            frame(&mut hash, value.as_bytes());
        }
        let mut groups = BTreeMap::<(String, String), Comparison>::new();
        let mut unattributed_lines = 0;
        let lines = scan_resolved_lines(
            &tx,
            &business.id,
            &prior.from_date,
            &current.to_date,
            Some(MAX_SCAN_WORK),
            |line| {
                if filter
                    .item_id
                    .as_ref()
                    .is_some_and(|id| id != &line.item_id)
                {
                    return Ok(());
                }
                if filter
                    .party_id
                    .as_ref()
                    .is_some_and(|id| id != &line.party_id)
                {
                    // This line cannot be assigned to the selected Party. The scan bounds this count.
                    unattributed_lines += usize::from(line.party_id.is_empty());
                    return Ok(());
                }
                if line.item_id.is_empty() || line.unit.trim().is_empty() {
                    return Err("Saved invoice line has missing Item identity or unit".into());
                }
                let encoded =
                    serde_json::to_vec(&line).map_err(|_| "Cannot encode demand source line")?;
                frame(&mut hash, &encoded);
                let group = groups
                    .entry((line.item_id.clone(), line.unit.clone()))
                    .or_default();
                if line.date >= current.from_date {
                    group.current.record(line)
                } else {
                    group.prior.record(line)
                }
            },
        )?;
        let unresolved_imported_lines = match &filter.party_id {
            Some(id) => lines
                .by_party
                .get(id)
                .copied()
                .unwrap_or(0)
                .checked_add(lines.by_party.get("").copied().unwrap_or(0))
                .ok_or("Demand import gap count overflow")?,
            None => lines.total,
        };
        let header_only_imports = lines
            .empty_imports
            .values()
            .filter(|id| {
                filter
                    .party_id
                    .as_ref()
                    .is_none_or(|party| id.is_empty() || *id == party)
            })
            .count();
        let coverage = Coverage {
            starts_before_cutoff: import_cutoff
                .as_ref()
                .is_some_and(|cutoff| cutoff > &prior.from_date),
            import_cutoff,
            unresolved_imported_lines,
            header_only_imports,
            unattributed_lines,
        };
        // Unmapped lines may belong to any Item. Preserve their coverage in the token.
        let encoded =
            serde_json::to_vec(&(&coverage, &lines.incomplete_invoices, &lines.empty_imports))
                .map_err(|_| "Cannot encode demand coverage")?;
        frame(&mut hash, &encoded);
        let token = format!("{:x}", hash.finalize());
        if filter
            .expected_dataset_token
            .as_ref()
            .is_some_and(|expected| expected != &token)
        {
            return Err("Demand results changed. Run report again.".into());
        }
        let total_rows = groups.len();
        if filter.offset > 0 && filter.offset >= total_rows {
            return Err("Demand results page is out of range".into());
        }
        let mut groups: Vec<_> = groups.into_iter().collect();
        groups.sort_unstable_by(|(a_key, a), (b_key, b)| {
            b.current
                .value
                .cmp(&a.current.value)
                .then_with(|| a_key.cmp(b_key))
        });
        let rows = groups
            .into_iter()
            .skip(filter.offset)
            .take(filter.limit)
            .map(|(key, comparison)| comparison.output(key, coverage.incomplete()))
            .collect::<Result<_, _>>()?;
        tx.commit().map_err(sqlite::error)?;
        Ok(DemandTrendsReport {
            current,
            prior,
            item_id: filter.item_id,
            party_id: filter.party_id,
            coverage,
            dataset_token: token,
            total_rows,
            rows,
        })
    }
}
