//! Directed co-purchase evidence from complete, current-valid invoice baskets.
use super::{item_sales::scan_resolved_lines, support::required_business, Backend};
use crate::{
    domain::numbering,
    infrastructure::{legacy, queries, sqlite},
};
use chrono::Duration;
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, HashMap, HashSet};

const MAX_SCAN_WORK: usize = 250_000;
const MAX_PAIR_OBSERVATIONS: usize = 250_000;
const MIN_INVOICES: usize = 5;
const MIN_PARTIES: usize = 3;

#[derive(Clone, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct CrossSellFilter {
    pub through: String,
    pub history_days: u16,
    pub party_id: String,
    pub offset: usize,
    pub limit: usize,
    pub expected_dataset_token: Option<String>,
}

#[derive(Clone, Serialize, PartialEq, Eq, PartialOrd, Ord)]
#[serde(rename_all = "camelCase")]
struct InvoiceReference {
    date: String,
    id: String,
    number: String,
}

#[derive(Serialize)]
struct Basket {
    invoice: InvoiceReference,
    party_id: String,
    items: BTreeMap<String, String>,
}

#[derive(Default)]
struct PairEvidence<'a> {
    invoices: usize,
    parties: HashSet<&'a str>,
    latest: Option<&'a Basket>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CrossSellRow {
    anchor_item_id: String,
    anchor_name: String,
    suggested_item_id: String,
    suggested_name: String,
    supporting_invoices: usize,
    anchor_invoices: usize,
    buying_parties: usize,
    target_invoice: InvoiceReference,
    supporting_invoice: InvoiceReference,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Coverage {
    import_cutoff: Option<String>,
    window_starts_before_cutoff: bool,
    complete_baskets: usize,
    excluded_baskets: usize,
    unresolved_lines: u64,
    unattributed_gap: bool,
    target_gap: bool,
    target_baskets: usize,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CrossSellReport {
    party_id: String,
    from_date: String,
    through: String,
    coverage: Coverage,
    dataset_token: String,
    total_rows: usize,
    rows: Vec<CrossSellRow>,
}

fn suggestions<'a>(
    baskets: impl Iterator<Item = &'a Basket>,
    purchased: &HashMap<&str, &Basket>,
    mut remaining: usize,
) -> Result<Vec<CrossSellRow>, String> {
    let mut anchors = HashMap::<&str, usize>::new();
    let mut pairs = HashMap::<(&str, &str), PairEvidence<'_>>::new();
    for basket in baskets {
        let (present_anchors, candidates): (Vec<_>, Vec<_>) = basket
            .items
            .keys()
            .map(String::as_str)
            .partition(|item| purchased.contains_key(item));
        let work = present_anchors
            .len()
            .checked_mul(candidates.len())
            .and_then(|count| remaining.checked_sub(count))
            .ok_or("Cross-sell pair expansion limit exceeded. Shorten the report window.")?;
        remaining = work;
        for anchor in present_anchors {
            *anchors.entry(anchor).or_default() += 1;
            for &candidate in &candidates {
                let evidence = pairs.entry((anchor, candidate)).or_default();
                evidence.invoices += 1;
                evidence.parties.insert(&basket.party_id);
                if evidence
                    .latest
                    .is_none_or(|last| basket.invoice > last.invoice)
                {
                    evidence.latest = Some(basket);
                }
            }
        }
    }

    let mut rows = Vec::new();
    for ((anchor, candidate), evidence) in pairs {
        if evidence.invoices < MIN_INVOICES || evidence.parties.len() < MIN_PARTIES {
            continue;
        }
        let Some(source) = evidence.latest else {
            continue;
        };
        let target = purchased[anchor];
        rows.push(CrossSellRow {
            anchor_item_id: anchor.into(),
            anchor_name: target.items[anchor].clone(),
            suggested_item_id: candidate.into(),
            suggested_name: source.items[candidate].clone(),
            supporting_invoices: evidence.invoices,
            anchor_invoices: anchors[anchor],
            buying_parties: evidence.parties.len(),
            target_invoice: target.invoice.clone(),
            supporting_invoice: source.invoice.clone(),
        });
    }
    rows.sort_unstable_by(|a, b| {
        // Counts are capped by MAX_SCAN_WORK, so the exact products fit u64.
        let left = a.supporting_invoices as u64 * b.anchor_invoices as u64;
        let right = b.supporting_invoices as u64 * a.anchor_invoices as u64;
        right
            .cmp(&left)
            .then_with(|| b.supporting_invoices.cmp(&a.supporting_invoices))
            .then_with(|| b.buying_parties.cmp(&a.buying_parties))
            .then_with(|| a.anchor_item_id.cmp(&b.anchor_item_id))
            .then_with(|| a.suggested_item_id.cmp(&b.suggested_item_id))
    });
    Ok(rows)
}

impl Backend {
    pub fn cross_sell(&self, filter: CrossSellFilter) -> Result<CrossSellReport, String> {
        if !(1..=365).contains(&filter.history_days)
            || !(1..=200).contains(&filter.limit)
            || filter.offset > MAX_PAIR_OBSERVATIONS
            || (filter.offset > 0 && filter.expected_dataset_token.is_none())
        {
            return Err("Invalid cross-sell report window or page".into());
        }
        let through = numbering::date(&filter.through, "Reference date")?;
        let from = (through - Duration::days(i64::from(filter.history_days - 1))).to_string();
        numbering::date(&from, "History start date")?;

        let mut db = self.connection()?;
        let tx = db.transaction().map_err(sqlite::error)?;
        let business = required_business(&tx)?;
        let party = queries::party(&tx, &filter.party_id, &business.id)?;
        let import_cutoff = legacy::cutoff(&tx)?;
        let mut baskets = BTreeMap::new();
        let mut lines = scan_resolved_lines(
            &tx,
            &business.id,
            &from,
            &filter.through,
            Some(MAX_SCAN_WORK),
            |line| {
                if line.item_id.is_empty() {
                    return Err("Saved invoice line has missing Item identity".into());
                }
                let basket = baskets
                    .entry(line.invoice_id.clone())
                    .or_insert_with(|| Basket {
                        invoice: InvoiceReference {
                            id: line.invoice_id,
                            date: line.date,
                            number: line.invoice_number,
                        },
                        party_id: line.party_id,
                        items: BTreeMap::new(),
                    });
                basket.items.entry(line.item_id).or_insert(line.name);
                Ok(())
            },
        )?;
        let unattributed_gap = lines.by_party.contains_key("")
            || lines.empty_imports.values().any(String::is_empty)
            || baskets.values().any(|basket| basket.party_id.is_empty());
        let target_gap = lines.by_party.contains_key(&party.id)
            || lines.empty_imports.values().any(|id| id == &party.id);
        lines
            .incomplete_invoices
            .extend(lines.empty_imports.into_keys());
        lines.incomplete_invoices.extend(
            baskets
                .values()
                .filter(|basket| basket.party_id.is_empty())
                .map(|basket| basket.invoice.id.clone()),
        );
        for id in &lines.incomplete_invoices {
            baskets.remove(id);
        }

        let mut purchased = HashMap::<&str, &Basket>::new();
        let mut target_baskets = 0;
        for basket in baskets
            .values()
            .filter(|basket| basket.party_id == party.id)
        {
            target_baskets += 1;
            for item in basket.items.keys() {
                let latest = purchased.entry(item).or_insert(basket);
                if basket.invoice > latest.invoice {
                    *latest = basket;
                }
            }
        }

        let coverage = Coverage {
            window_starts_before_cutoff: import_cutoff
                .as_ref()
                .is_some_and(|cutoff| cutoff > &from),
            import_cutoff,
            complete_baskets: baskets.len(),
            excluded_baskets: lines.incomplete_invoices.len(),
            unresolved_lines: lines.total,
            unattributed_gap,
            target_gap,
            target_baskets,
        };
        let rows = if coverage.window_starts_before_cutoff || unattributed_gap || target_gap {
            Vec::new()
        } else {
            suggestions(baskets.values(), &purchased, MAX_PAIR_OBSERVATIONS)?
        };
        let fingerprint = serde_json::to_vec(&(
            1,
            business.id,
            &party.id,
            &from,
            &filter.through,
            &coverage,
            &baskets,
            &lines.incomplete_invoices,
        ))
        .map_err(|_| "Cannot fingerprint cross-sell report")?;
        let token = sqlite::checksum(&fingerprint);
        if filter
            .expected_dataset_token
            .as_ref()
            .is_some_and(|expected| expected != &token)
        {
            return Err("Cross-sell results changed. Run report again.".into());
        }
        tx.commit().map_err(sqlite::error)?;
        Ok(CrossSellReport {
            party_id: party.id,
            from_date: from,
            through: filter.through,
            coverage,
            dataset_token: token,
            total_rows: rows.len(),
            rows: rows
                .into_iter()
                .skip(filter.offset)
                .take(filter.limit)
                .collect(),
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn directed_pair_budget_rejects_overflow_instead_of_returning_partial_rows() {
        let basket = Basket {
            invoice: InvoiceReference {
                date: "2026-12-06".into(),
                id: "invoice".into(),
                number: "1".into(),
            },
            party_id: "party".into(),
            items: ["a", "b", "c", "d"]
                .into_iter()
                .map(|key| (key.into(), key.into()))
                .collect(),
        };
        let purchased = HashMap::from([("a", &basket), ("b", &basket)]);
        assert!(suggestions([&basket].into_iter(), &purchased, 3)
            .err()
            .unwrap()
            .contains("pair expansion"));
        assert!(suggestions([&basket].into_iter(), &purchased, 4)
            .unwrap()
            .is_empty());
    }
}
