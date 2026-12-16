//! C10: reviewed, all-or-nothing master CSV edits. No master creation or invoice mutation.
use super::{
    dto::*,
    invoices::party_outstanding,
    masters::check_party_type_change,
    support::{audit, json, required_business, text},
    Backend,
};
use crate::{
    domain::money,
    infrastructure::{queries, sqlite, writes},
};
use rusqlite::{params, Connection, TransactionBehavior};
use serde::{Deserialize, Serialize};
use std::collections::HashSet;

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct MasterBatchRow {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub phone: String,
    #[serde(default)]
    pub address: String,
    #[serde(default)]
    pub city: String,
    /// Parties only. Missing keeps the saved type (CSV files from before #90).
    #[serde(default)]
    pub party_type: Option<PartyType>,
    #[serde(default)]
    pub brand: String,
    #[serde(default)]
    pub packing: String,
    #[serde(default)]
    pub sale_rate_paise: String,
}
#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct MasterBatchRequest {
    pub kind: String,
    pub rows: Vec<MasterBatchRow>,
}
#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct MasterBatchEntry {
    pub id: String,
    pub revision: i64,
    pub before: serde_json::Value,
    pub after: serde_json::Value,
    pub changed_fields: Vec<String>,
}
#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct MasterBatchPlan {
    pub kind: String,
    pub entries: Vec<MasterBatchEntry>,
}
#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct MasterBatchApplied {
    pub updated: usize,
}
fn validate_count(kind: &str, count: usize) -> Result<&'static str, String> {
    let entity = match kind {
        "ITEMS" => "item",
        "PARTIES" => "party",
        _ => return Err("Only Items or Parties may be bulk edited".into()),
    };
    if count == 0 || count > 2000 {
        return Err("Choose between 1 and 2000 master rows".into());
    }
    Ok(entity)
}
fn revision(c: &Connection, business: &str, entity: &str, id: &str) -> Result<i64, String> {
    c.query_row(
        "SELECT count(*) FROM audit_events WHERE business_id=?1 AND entity_type=?2 AND entity_id=?3",
        params![business, entity, id],
        |r| r.get(0),
    ).map_err(sqlite::error)
}
fn new_party(before: &Party, row: &MasterBatchRow) -> Result<Party, String> {
    Ok(Party {
        name: text(&row.name, "Party name", 160, true)?,
        phone: text(&row.phone, "Party phone", 60, false)?,
        address: text(&row.address, "Party address", 2000, false)?,
        city: text(&row.city, "City", 160, false)?,
        party_type: row.party_type.unwrap_or(before.party_type),
        ..before.clone()
    })
}
fn new_item(before: &Item, row: &MasterBatchRow) -> Result<Item, String> {
    let rate = money::paise(&row.sale_rate_paise, "Sale rate")?;
    if rate < 0 {
        return Err("Sale rate cannot be negative".into());
    }
    Ok(Item {
        name: text(&row.name, "Item name", 160, true)?,
        brand: text(&row.brand, "Brand", 160, false)?,
        packing: text(&row.packing, "Packing", 160, false)?,
        sale_rate_paise: rate.to_string(),
        ..before.clone()
    })
}
fn changes(before: &serde_json::Value, after: &serde_json::Value) -> Vec<String> {
    let fields = [
        "name",
        "phone",
        "address",
        "city",
        "partyType",
        "brand",
        "packing",
        "saleRatePaise",
    ];
    fields
        .iter()
        .filter(|field| before.get(**field) != after.get(**field))
        .map(|field| (*field).to_string())
        .collect()
}
fn verify_name_conflicts(
    c: &Connection,
    business: &str,
    kind: &str,
    entries: &[MasterBatchEntry],
) -> Result<(), String> {
    let mut target_names = HashSet::new();
    for entry in entries {
        let name = entry
            .after
            .get("name")
            .and_then(|x| x.as_str())
            .ok_or("Master name missing from preview")?;
        if entry.after.get("name") != entry.before.get("name") {
            // Imported databases may already contain duplicate unchanged names.
            if !target_names.insert(name.trim().to_ascii_lowercase()) {
                return Err("Duplicate master name in CSV batch; nothing was saved".into());
            }
            let exists = if kind == "PARTIES" {
                writes::other_party_name_exists(c, business, &entry.id, name)?
            } else {
                writes::other_item_name_exists(c, business, &entry.id, name)?
            };
            if exists {
                return Err(
                    "Master name already belongs to another record; nothing was saved".into(),
                );
            }
        }
    }
    Ok(())
}
impl Backend {
    pub fn prepare_master_batch(
        &self,
        input: MasterBatchRequest,
    ) -> Result<MasterBatchPlan, String> {
        let entity = validate_count(&input.kind, input.rows.len())?;
        let mut guard = self.connection()?;
        let tx = guard
            .transaction_with_behavior(TransactionBehavior::Deferred)
            .map_err(sqlite::error)?;
        let business = required_business(&tx)?;
        let mut ids = HashSet::new();
        let mut entries = Vec::with_capacity(input.rows.len());
        for row in &input.rows {
            if !ids.insert(row.id.clone()) {
                return Err("Duplicate master ID in CSV; nothing was saved".into());
            }
            let (before, after) = if entity == "party" {
                let before = queries::party(&tx, &row.id, &business.id)?;
                let after = new_party(&before, row)?;
                check_party_type_change(&tx, &business.id, &before, &after)?;
                (serde_json::to_value(before), serde_json::to_value(after))
            } else {
                let before = queries::item(&tx, &row.id, &business.id)?;
                let after = new_item(&before, row)?;
                (serde_json::to_value(before), serde_json::to_value(after))
            };
            let before = before.map_err(|_| "Unable to encode master snapshot")?;
            let after = after.map_err(|_| "Unable to encode edited master")?;
            entries.push(MasterBatchEntry {
                id: row.id.clone(),
                revision: revision(&tx, &business.id, entity, &row.id)?,
                changed_fields: changes(&before, &after),
                before,
                after,
            });
        }
        verify_name_conflicts(&tx, &business.id, &input.kind, &entries)?;
        tx.commit().map_err(sqlite::error)?;
        Ok(MasterBatchPlan {
            kind: input.kind,
            entries,
        })
    }

    pub fn apply_master_batch(
        &self,
        plan: MasterBatchPlan,
        confirmed: bool,
    ) -> Result<MasterBatchApplied, String> {
        if !confirmed {
            return Err("Review and explicitly confirm the master updates first".into());
        }
        let entity = validate_count(&plan.kind, plan.entries.len())?;
        let mut guard = self.connection()?;
        let tx = guard
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(sqlite::error)?;
        let business = required_business(&tx)?;
        let mut ids = HashSet::new();
        // Validate the ENTIRE batch against the saved preview before the first update.
        // Revision is the monotonic count of immutable audit events for each identity.
        for entry in &plan.entries {
            if !ids.insert(entry.id.clone()) {
                return Err("Duplicate master ID in batch".into());
            }
            if revision(&tx, &business.id, entity, &entry.id)? != entry.revision {
                return Err(
                    "Master changed since preview. Import the CSV again; no rows saved.".into(),
                );
            }
            let row = if entity == "party" {
                let after: Party = serde_json::from_value(entry.after.clone())
                    .map_err(|_| "Invalid Party preview payload")?;
                if after.id != entry.id {
                    return Err("Changed Party identity rejected".into());
                }
                MasterBatchRow {
                    id: after.id,
                    name: after.name,
                    phone: after.phone,
                    address: after.address,
                    city: after.city,
                    party_type: Some(after.party_type),
                    brand: String::new(),
                    packing: String::new(),
                    sale_rate_paise: String::new(),
                }
            } else {
                let after: Item = serde_json::from_value(entry.after.clone())
                    .map_err(|_| "Invalid Item preview payload")?;
                if after.id != entry.id {
                    return Err("Changed Item identity rejected".into());
                }
                MasterBatchRow {
                    id: after.id,
                    name: after.name,
                    brand: after.brand,
                    packing: after.packing,
                    sale_rate_paise: after.sale_rate_paise,
                    phone: String::new(),
                    address: String::new(),
                    city: String::new(),
                    party_type: None,
                }
            };
            let (before, after) = if entity == "party" {
                let before = queries::party(&tx, &row.id, &business.id)?;
                let after = new_party(&before, &row)?;
                check_party_type_change(&tx, &business.id, &before, &after)?;
                (serde_json::to_value(before), serde_json::to_value(after))
            } else {
                let before = queries::item(&tx, &row.id, &business.id)?;
                let after = new_item(&before, &row)?;
                (serde_json::to_value(before), serde_json::to_value(after))
            };
            let before = before.map_err(|_| "Unable to encode current master")?;
            let after = after.map_err(|_| "Unable to encode validated master")?;
            if before != entry.before
                || after != entry.after
                || changes(&before, &after) != entry.changed_fields
            {
                return Err("Master snapshot or preview values changed. Nothing was saved.".into());
            }
        }
        verify_name_conflicts(&tx, &business.id, &plan.kind, &plan.entries)?;
        let mut updated = 0;
        for entry in &plan.entries {
            if entry.changed_fields.is_empty() {
                continue;
            }
            let now = sqlite::timestamp();
            if entity == "party" {
                let mut before: Party = serde_json::from_value(entry.before.clone())
                    .map_err(|_| "Invalid Party snapshot")?;
                let mut after: Party = serde_json::from_value(entry.after.clone())
                    .map_err(|_| "Invalid Party edit")?;
                let balance = party_outstanding(&tx, &before.id)?.to_string();
                before.outstanding_paise = balance.clone();
                after.outstanding_paise = balance;
                writes::update_party(&tx, &business.id, &after, &now)?;
                audit(
                    &tx,
                    &business.id,
                    "party",
                    &after.id,
                    "UPDATED",
                    Some(json(&before)?),
                    &after,
                )?;
            } else {
                let before: Item = serde_json::from_value(entry.before.clone())
                    .map_err(|_| "Invalid Item snapshot")?;
                let after: Item =
                    serde_json::from_value(entry.after.clone()).map_err(|_| "Invalid Item edit")?;
                let rate = money::paise(&after.sale_rate_paise, "Sale rate")?;
                writes::update_item(&tx, &business.id, &after, rate, &now)?;
                audit(
                    &tx,
                    &business.id,
                    "item",
                    &after.id,
                    "UPDATED",
                    Some(json(&before)?),
                    &after,
                )?;
            }
            updated += 1;
        }
        tx.commit().map_err(sqlite::error)?;
        Ok(MasterBatchApplied { updated })
    }
}
