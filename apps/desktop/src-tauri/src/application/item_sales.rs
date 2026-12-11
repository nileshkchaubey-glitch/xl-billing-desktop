//! S01: authoritative, unbounded-by-UI, read-only top selling Items.
use super::{support::required_business, Backend};
use crate::{
    domain::numbering,
    infrastructure::{item_sales, sqlite, unified_legacy},
};
use rusqlite::TransactionBehavior;
use serde::Serialize;
use std::collections::{BTreeMap, BTreeSet, HashMap, HashSet};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ItemSalesRow {
    pub id: String,
    pub name: String,
    pub unit: String,
    // Fixed micro-unit scale, encoded as decimal integer strings (no JS float).
    pub qty7: String,
    pub qty30: String,
    // Pre-invoice-discount line revenue; never claim net sales, stock or profit.
    pub amount7: String,
    pub amount30: String,
}
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ItemSalesRanking {
    pub items: Vec<ItemSalesRow>,
    pub excluded_unresolved_lines: u64,
}

#[derive(Default)]
struct Totals {
    name: String,
    unit: String,
    qty7: i128,
    qty30: i128,
    amount7: i128,
    amount30: i128,
}

pub(crate) fn micro_units(value: &str) -> Result<i128, String> {
    let (whole, fractional) = value.split_once('.').unwrap_or((value, ""));
    if whole.is_empty()
        || !whole.bytes().all(|c| c.is_ascii_digit())
        || fractional.len() > 6
        || !fractional.bytes().all(|c| c.is_ascii_digit())
    {
        return Err("Saved invoice Item quantity has invalid precision".into());
    }
    let whole: i128 = whole
        .parse()
        .map_err(|_| "Saved Item quantity out of range")?;
    let fract: i128 = if fractional.is_empty() {
        0
    } else {
        fractional
            .parse::<i128>()
            .map_err(|_| "Saved Item quantity out of range")?
            .checked_mul(10i128.pow((6 - fractional.len()) as u32))
            .ok_or("Saved Item quantity overflow")?
    };
    whole
        .checked_mul(1_000_000)
        .and_then(|v| v.checked_add(fract))
        .ok_or_else(|| "Saved Item quantity overflow".into())
}

fn add(target: &mut i128, addition: i128) -> Result<(), String> {
    *target = target
        .checked_add(addition)
        .ok_or("Top Items total exceeds supported exact integer range")?;
    Ok(())
}
fn read_line(
    totals: &mut HashMap<String, Totals>,
    row: item_sales::SavedLine,
    seven: &str,
) -> Result<(), String> {
    if row.item_id.is_empty() {
        return Err("Saved Item line has missing identity".into());
    }
    if row.amount_paise < 0 {
        return Err("Negative saved invoice line amount".into());
    }
    let qty = micro_units(&row.final_qty)?;
    let found = totals.entry(row.item_id.clone()).or_default();
    // Scan newest invoice first. Retain its immutable saved Item label.
    if found.name.is_empty() {
        found.name = row.name;
        found.unit = row.unit;
    } else if found.unit != row.unit {
        return Err("Saved Item has conflicting historical units; resolve before ranking".into());
    }
    add(&mut found.qty30, qty)?;
    add(&mut found.amount30, i128::from(row.amount_paise))?;
    if row.date.as_str() >= seven {
        add(&mut found.qty7, qty)?;
        add(&mut found.amount7, i128::from(row.amount_paise))?;
    }
    Ok(())
}
pub(crate) fn checked_i64(value: i128, title: &str) -> Result<String, String> {
    i64::try_from(value)
        .map(|v| v.to_string())
        .map_err(|_| format!("{title} exceeds the supported 64-bit value range"))
}
/// One authoritative current-valid issued line reader for ranking and analytics.
/// Date bounds select invoice business dates, not historical lifecycle replay.
/// Imported snapshots are checksum/header verified and unresolved identities excluded.
pub(crate) fn for_each_resolved_line(
    connection: &rusqlite::Connection,
    business_id: &str,
    from: &str,
    through: &str,
    visit: impl FnMut(item_sales::SavedLine) -> Result<(), String>,
) -> Result<u64, String> {
    Ok(for_each_resolved_line_with_coverage(connection, business_id, from, through, visit)?.total)
}

#[derive(Default)]
pub(crate) struct LineCoverage {
    pub total: u64,
    // Keys are verified snapshot Party identities, not Item guesses or names.
    // An empty identity is explicitly unattributable.
    pub by_party: BTreeMap<String, u64>,
    pub incomplete_invoices: BTreeSet<String>,
    pub empty_imports: BTreeMap<String, String>,
}
impl LineCoverage {
    fn exclude(&mut self, party: &str, invoice: &str) -> Result<(), String> {
        self.total = self
            .total
            .checked_add(1)
            .ok_or("Unresolved line count overflow")?;
        let count = self.by_party.entry(party.to_owned()).or_default();
        *count = count
            .checked_add(1)
            .ok_or("Party exclusion count overflow")?;
        self.incomplete_invoices.insert(invoice.to_owned());
        Ok(())
    }
    pub fn incomplete(&self, party: &str) -> bool {
        self.by_party.contains_key("") || self.by_party.contains_key(party)
    }
}

pub(crate) fn for_each_resolved_line_with_coverage(
    connection: &rusqlite::Connection,
    business_id: &str,
    from: &str,
    through: &str,
    visit: impl FnMut(item_sales::SavedLine) -> Result<(), String>,
) -> Result<LineCoverage, String> {
    scan_resolved_lines(connection, business_id, from, through, None, visit)
}

/// A bounded scan charges each native line, imported header and imported line,
/// including unresolved lines. Existing reports may retain their own scan policy.
pub(crate) fn scan_resolved_lines(
    connection: &rusqlite::Connection,
    business_id: &str,
    from: &str,
    through: &str,
    mut remaining: Option<usize>,
    mut visit: impl FnMut(item_sales::SavedLine) -> Result<(), String>,
) -> Result<LineCoverage, String> {
    let mut charge = |count| -> Result<(), String> {
        if let Some(left) = &mut remaining {
            *left = left
                .checked_sub(count)
                .ok_or("Invoice scan limit exceeded. Shorten the report window.")?;
        }
        Ok(())
    };
    item_sales::for_each_native_line(connection, business_id, from, through, |line| {
        charge(1)?;
        visit(line)
    })?;
    let mut coverage = LineCoverage::default();
    item_sales::for_each_active_imported_invoice_id(
        connection,
        business_id,
        from,
        through,
        |id| {
            charge(1)?;
            let snapshot = unified_legacy::snapshot(connection, &id)?
                .ok_or("Imported Item invoice snapshot is unavailable")?;
            if snapshot.status != "ISSUED"
                || snapshot.invoice_date.as_str() < from
                || snapshot.invoice_date.as_str() > through
            {
                return Err("Imported invoice date/status differs from saved identity".into());
            }
            let source = snapshot
                .imported
                .as_ref()
                .ok_or("Imported invoice provenance is missing")?;
            charge(snapshot.lines.len())?;
            if snapshot.lines.is_empty() {
                coverage.empty_imports.insert(id, snapshot.party_id);
                return Ok(());
            }
            let unresolved: HashSet<_> = source.unresolved_item_lines.iter().copied().collect();
            let batch_id = &source.batch_id;
            for (n, line) in snapshot.lines.into_iter().enumerate() {
                if line.item_id.is_empty() || unresolved.contains(&(n + 1)) {
                    coverage.exclude(&snapshot.party_id, &id)?;
                    continue;
                }
                let Some(item_id) =
                    item_sales::resolved_imported_item_id(connection, batch_id, &line.item_id)?
                else {
                    coverage.exclude(&snapshot.party_id, &id)?;
                    continue;
                };
                visit(item_sales::SavedLine {
                    invoice_id: snapshot.id.clone(),
                    invoice_number: snapshot.invoice_number.clone(),
                    party_id: snapshot.party_id.clone(),
                    party_name: snapshot.party_name.clone(),
                    position: n,
                    imported: true,
                    item_id,
                    name: line.item_name,
                    unit: line.unit,
                    date: snapshot.invoice_date.clone(),
                    final_qty: line.final_qty,
                    amount_paise: crate::domain::money::paise(
                        &line.amount_paise,
                        "Imported line amount",
                    )?,
                    rate_paise: crate::domain::money::paise(
                        &line.rate_paise,
                        "Imported line rate",
                    )?,
                })?;
            }
            Ok(())
        },
    )?;
    Ok(coverage)
}

impl Backend {
    pub fn top_selling_items(&self, through: String) -> Result<ItemSalesRanking, String> {
        let through_date = numbering::date(&through, "As-of date")?;
        let from7 = (through_date - chrono::Duration::days(6)).to_string();
        let from30 = (through_date - chrono::Duration::days(29)).to_string();
        let mut guard = self.connection()?;
        let tx = guard
            .transaction_with_behavior(TransactionBehavior::Deferred)
            .map_err(sqlite::error)?;
        let business = required_business(&tx)?;
        let mut totals = HashMap::<String, Totals>::new();
        let excluded = for_each_resolved_line(&tx, &business.id, &from30, &through, |row| {
            read_line(&mut totals, row, &from7)
        })?;
        // Sort exact widened native totals before converting to serialized money.
        // Never silently treat malformed strings as zero in financial rankings.
        let mut entries = totals.into_iter().collect::<Vec<_>>();
        entries.sort_by(|(a_id, a), (b_id, b)| {
            b.qty30
                .cmp(&a.qty30)
                .then_with(|| b.amount30.cmp(&a.amount30))
                .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
                .then_with(|| a_id.cmp(b_id))
        });
        let items = entries
            .into_iter()
            .map(|(id, v)| {
                Ok::<_, String>(ItemSalesRow {
                    id,
                    name: v.name,
                    unit: v.unit,
                    qty7: checked_i64(v.qty7, "7-day Item quantity")?,
                    qty30: checked_i64(v.qty30, "30-day Item quantity")?,
                    amount7: checked_i64(v.amount7, "7-day Item value")?,
                    amount30: checked_i64(v.amount30, "30-day Item value")?,
                })
            })
            .collect::<Result<Vec<_>, _>>()?;
        tx.commit().map_err(sqlite::error)?;
        Ok(ItemSalesRanking {
            items,
            excluded_unresolved_lines: excluded,
        })
    }
}
