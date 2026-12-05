//! Read-only Party/Item summaries from the same verified saved line reader as rankings.
//! Money is pre-discount line value, not net invoice sales or collections.
use super::{
    item_sales::{checked_i64, for_each_resolved_line, micro_units},
    support::required_business,
    Backend,
};
use crate::{
    domain::numbering,
    infrastructure::{item_sales::SavedLine, sqlite},
};
use rusqlite::TransactionBehavior;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::{BTreeMap, BTreeSet};

const MAX_LINES: usize = 250_000;
const MAX_PAGE: usize = 200;

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct PartyItemSalesFilter {
    pub from_date: String,
    pub to_date: String,
    pub party_id: Option<String>,
    pub item_id: Option<String>,
    pub offset: usize,
    pub limit: usize,
    pub expected_dataset_token: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PartyItemSalesRow {
    pub party_id: String,
    pub party_name: String,
    pub item_id: String,
    pub item_name: String,
    pub unit: String,
    pub quantity_micro_units: String,
    pub line_value_paise: String,
    pub invoice_count: usize,
    pub purchase_day_count: usize,
    pub first_purchase_date: String,
    pub last_purchase_date: String,
    pub last_purchase_invoice_id: String,
    pub last_purchase_invoice_number: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PartyItemSalesPage {
    pub dataset_token: String,
    pub rows: Vec<PartyItemSalesRow>,
    pub total_rows: usize,
    // Global window count, not an attribution to any selected Item/Party.
    pub excluded_unresolved_lines_in_window: u64,
}

struct Group {
    quantity: i128,
    amount: i128,
    invoices: BTreeSet<String>,
    dates: BTreeSet<String>,
    latest: SavedLine,
}

fn frame(hash: &mut Sha256, bytes: &[u8]) {
    hash.update((bytes.len() as u64).to_be_bytes());
    hash.update(bytes);
}

fn valid_id(id: Option<&str>) -> bool {
    id.is_none_or(|id| !id.is_empty() && id.trim() == id && id.len() <= 128)
}

impl Backend {
    /// Current-valid issued invoice business dates, NOT a historical status replay.
    /// Limit one leap-year-sized window; fail rather than return partial results.
    pub fn party_item_sales(
        &self,
        filter: PartyItemSalesFilter,
    ) -> Result<PartyItemSalesPage, String> {
        let from = numbering::date(&filter.from_date, "From date")?;
        let to = numbering::date(&filter.to_date, "To date")?;
        if from > to || (to - from).num_days() > 365 {
            return Err("Select an inclusive date window of at most 366 days".into());
        }
        if filter.limit == 0
            || filter.limit > MAX_PAGE
            || filter.offset > MAX_LINES
            || !valid_id(filter.party_id.as_deref())
            || !valid_id(filter.item_id.as_deref())
        {
            return Err("Invalid sales analytics filter or page".into());
        }

        let mut guard = self.connection()?;
        let tx = guard
            .transaction_with_behavior(TransactionBehavior::Deferred)
            .map_err(sqlite::error)?;
        let business = required_business(&tx)?;
        let mut groups = BTreeMap::<(String, String, String), Group>::new();
        let mut hash = Sha256::new();
        frame(&mut hash, b"xl-party-item-sales/v1");
        for value in [&business.id, &filter.from_date, &filter.to_date] {
            frame(&mut hash, value.as_bytes());
        }
        for id in [&filter.party_id, &filter.item_id] {
            frame(&mut hash, id.as_deref().unwrap_or("").as_bytes());
        }
        let mut scanned = 0usize;
        let excluded = for_each_resolved_line(
            &tx,
            &business.id,
            &filter.from_date,
            &filter.to_date,
            |line| {
                scanned += 1;
                if scanned > MAX_LINES {
                    return Err("Too many saved lines; choose a shorter date range".into());
                }
                if filter
                    .party_id
                    .as_ref()
                    .is_some_and(|id| *id != line.party_id)
                    || filter
                        .item_id
                        .as_ref()
                        .is_some_and(|id| *id != line.item_id)
                {
                    return Ok(());
                }
                if line.party_id.is_empty()
                    || line.item_id.is_empty()
                    || line.unit.is_empty()
                    || line.amount_paise < 0
                    || line.rate_paise < 0
                {
                    return Err("Saved sale has invalid identity, unit or amount".into());
                }
                let qty = micro_units(&line.final_qty)?;
                if qty <= 0 {
                    return Err("Saved sale has invalid quantity".into());
                }
                // Preserve the complete matched line identity and values in the token.
                // Never use a page-only hash or floating-point aggregates.
                let encoded = serde_json::to_vec(&line).map_err(|_| "Cannot encode saved line")?;
                frame(&mut hash, &encoded);
                let key = (
                    line.party_id.clone(),
                    line.item_id.clone(),
                    line.unit.clone(),
                );
                let group = groups.entry(key).or_insert_with(|| Group {
                    quantity: 0,
                    amount: 0,
                    invoices: BTreeSet::new(),
                    dates: BTreeSet::new(),
                    latest: line.clone(),
                });
                group.quantity = group.quantity.checked_add(qty).ok_or("Quantity overflow")?;
                group.amount = group
                    .amount
                    .checked_add(i128::from(line.amount_paise))
                    .ok_or("Line value overflow")?;
                group.invoices.insert(line.invoice_id.clone());
                group.dates.insert(line.date.clone());
                // On a same-date tie select one reproducible source reference, not
                // an inferred last purchase time or master rate.
                if (&line.date, &line.invoice_id, line.position)
                    > (
                        &group.latest.date,
                        &group.latest.invoice_id,
                        group.latest.position,
                    )
                {
                    group.latest = line;
                }
                Ok(())
            },
        )?;
        frame(&mut hash, &excluded.to_be_bytes());
        let token = format!("{:x}", hash.finalize());
        if filter
            .expected_dataset_token
            .as_ref()
            .is_some_and(|expected| expected != &token)
        {
            return Err("Sales data changed. Run the report again.".into());
        }
        // Sort across the complete matched dataset before slicing.
        let mut groups: Vec<_> = groups.into_iter().collect();
        groups.sort_by(|(ak, a), (bk, b)| b.amount.cmp(&a.amount).then_with(|| ak.cmp(bk)));
        let total_rows = groups.len();
        // Validate every group, including off-page rows, before exposing a result.
        let rows = groups
            .into_iter()
            .map(|((party_id, item_id, unit), group)| {
                let first = group.dates.first().ok_or("Missing purchase dates")?.clone();
                let last = group.dates.last().ok_or("Missing purchase dates")?.clone();
                Ok::<_, String>(PartyItemSalesRow {
                    party_id,
                    party_name: group.latest.party_name,
                    item_id,
                    item_name: group.latest.name,
                    unit,
                    quantity_micro_units: checked_i64(group.quantity, "Item quantity")?,
                    line_value_paise: checked_i64(group.amount, "Item line value")?,
                    invoice_count: group.invoices.len(),
                    purchase_day_count: group.dates.len(),
                    first_purchase_date: first,
                    last_purchase_date: last,
                    last_purchase_invoice_id: group.latest.invoice_id,
                    last_purchase_invoice_number: group.latest.invoice_number,
                })
            })
            .collect::<Result<Vec<_>, _>>()?;
        tx.commit().map_err(sqlite::error)?;
        Ok(PartyItemSalesPage {
            dataset_token: token,
            rows: rows
                .into_iter()
                .skip(filter.offset)
                .take(filter.limit)
                .collect(),
            total_rows,
            excluded_unresolved_lines_in_window: excluded,
        })
    }
}
