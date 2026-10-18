//! Read-only, bounded decoding of the legacy private backup format.
//!
//! Decode and reconcile source evidence. Version-two posting policy is in
//! legacy_unified; this parser never writes financial records.

use chrono::{DateTime, FixedOffset, NaiveDate};
use serde::{de, Deserialize, Deserializer, Serialize};
use serde_json::{Map, Value};
use sha2::{Digest, Sha256};
use std::collections::{BTreeMap, BTreeSet};
use std::fmt;

const MAX_BYTES: usize = 20 * 1024 * 1024;
const MAX_ROWS: usize = 50_000;
const MAX_NODES: usize = 300_000;
const MAX_TEXT: usize = 16_000;

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LegacyBusiness {
    pub name: String,
    pub address: String,
    pub phone: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LegacyParty {
    pub source_id: String,
    pub name: String,
    pub phone: String,
    pub address: String,
    pub city: String,
    pub opening_paise: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LegacyItem {
    pub source_id: String,
    pub name: String,
    pub unit: String,
    pub rate_paise: String,
    pub qty_precision: u8,
    pub brand: String,
    pub packing: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LegacyHistory {
    pub collection: String,
    pub source_id: String,
    pub reference: String,
    pub date: Option<String>,
    pub party_source_id: Option<String>,
    pub party_name: String,
    pub status: String,
    pub total_paise: String,
    pub paid_paise: String,
    pub body: Value,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LegacyImportPlan {
    #[serde(default)]
    pub independent_openings_approved: bool,
    pub source_sha256: String,
    pub created_at: String,
    pub cutoff: String,
    pub business: LegacyBusiness,
    pub collection_counts: BTreeMap<String, usize>,
    pub source_total_paise: String,
    pub source_paid_paise: String,
    pub opening_total_paise: String,
    pub parties: Vec<LegacyParty>,
    pub items: Vec<LegacyItem>,
    pub history: Vec<LegacyHistory>,
    pub warnings: Vec<String>,
    pub errors: Vec<String>,
    pub preferences: Value,
    pub party_mappings: BTreeMap<String, String>,
    pub party_resolutions: Vec<LegacyPartyResolution>,
    #[serde(default)]
    pub unified_invoices: Vec<super::legacy_unified::LegacyInvoicePlan>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LegacyPartyResolution {
    pub invoice_source_id: String,
    pub reference: String,
    pub source_party_id: Option<String>,
    pub party_name: String,
    pub outstanding_paise: String,
    pub mapped_party_source_id: Option<String>,
}

// Struct order deliberately matches backup-core.js's signed object. Raw source
// record strings are hashed BEFORE decoding or redacting their JSON contents.
#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Envelope {
    format: String,
    version: u32,
    created_at: String,
    payload: Payload,
    checksum: Checksum,
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Payload {
    records: Vec<StorageRecord>,
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct StorageRecord {
    key: String,
    value: String,
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Checksum {
    algorithm: String,
    value: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Signed<'a> {
    format: &'a str,
    version: u32,
    created_at: &'a str,
    payload: &'a Payload,
}

/// A structural/checksum error rejects the file. Reconciliation errors remain
/// in the plan for owner review, and MUST prevent its application.
pub fn build_plan(bytes: &[u8], cutoff: &str) -> Result<LegacyImportPlan, String> {
    build_plan_with_mappings(bytes, cutoff, &BTreeMap::new())
}

pub fn build_plan_with_mappings(
    bytes: &[u8],
    cutoff: &str,
    party_mappings: &BTreeMap<String, String>,
) -> Result<LegacyImportPlan, String> {
    if bytes.len() > MAX_BYTES {
        return Err("Legacy backup exceeds the 20 MiB limit".into());
    }
    let cutoff_date = business_date(cutoff)?;
    let envelope: Envelope = serde_json::from_slice(bytes).map_err(|_| {
        "Only a complete xl-billing-private version 1 backup is supported".to_string()
    })?;
    if envelope.format != "xl-billing-private"
        || envelope.version != 1
        || envelope.payload.records.len() > 10_000
        || envelope.checksum.algorithm != "SHA-256"
        || envelope.checksum.value.len() != 64
        || !envelope
            .checksum
            .value
            .bytes()
            .all(|c| c.is_ascii_digit() || (b'a'..=b'f').contains(&c))
    {
        return Err("Unsupported legacy envelope or checksum".into());
    }
    let created = timestamp_date(&envelope.created_at)?;
    let signed = serde_json::to_vec(&Signed {
        format: &envelope.format,
        version: envelope.version,
        created_at: &envelope.created_at,
        payload: &envelope.payload,
    })
    .map_err(|_| "Legacy checksum input could not be encoded".to_string())?;
    if sha256(&signed) != envelope.checksum.value {
        return Err("Legacy checksum does not match; no records were changed".into());
    }
    let mut plan = LegacyImportPlan {
        independent_openings_approved: false,
        source_sha256: sha256(bytes),
        created_at: envelope.created_at,
        cutoff: cutoff.to_owned(),
        business: LegacyBusiness {
            name: String::new(),
            address: String::new(),
            phone: String::new(),
        },
        collection_counts: BTreeMap::new(),
        source_total_paise: "0".into(),
        source_paid_paise: "0".into(),
        opening_total_paise: "0".into(),
        parties: Vec::new(),
        items: Vec::new(),
        history: Vec::new(),
        warnings: vec![
            "History is archived only; it is not active Sales, receipts, purchases, GST, stock or a ledger".into(),
            "Unknown fields and credential/configuration material are excluded from the archive".into(),
            "Legacy piece/count units use whole quantities and measured units use three decimals unless qtyPrecision is explicit".into(),
        ],
        errors: Vec::new(),
        preferences: Value::Object(Map::new()),
        party_mappings: party_mappings.clone(),
        party_resolutions: Vec::new(),
        unified_invoices: Vec::new(),
    };
    if created > cutoff_date {
        plan.errors.push(
            "Backup was created after the selected cutoff; choose its snapshot date or later"
                .into(),
        );
    }
    let mut collections = BTreeMap::new();
    let mut seen_keys = BTreeSet::new();
    let mut rows = 0_usize;
    let mut nodes = 0_usize;
    for record in envelope.payload.records {
        if !permitted_key(&record.key) || !seen_keys.insert(record.key.clone()) {
            return Err("Legacy backup has invalid or duplicate storage keys".into());
        }
        let collection = record.key.strip_prefix("shop4_").unwrap_or(&record.key);
        if [
            "settings",
            "parties",
            "items",
            "invoices",
            "purchases",
            "retail",
            "audit",
            "invoice_recycle",
        ]
        .contains(&collection)
        {
            let value = strict_json(&record.value)?;
            bound_value(&value, 0, &mut nodes)?;
            let count = if collection == "settings" {
                if !value.is_object() {
                    return Err("Legacy settings must be an object".into());
                }
                1
            } else {
                let records = value
                    .as_array()
                    .ok_or_else(|| format!("Legacy {collection} must be a collection"))?;
                rows = rows
                    .checked_add(records.len())
                    .ok_or("Legacy row count overflow")?;
                if rows > MAX_ROWS {
                    return Err("Legacy backup exceeds the 50000 record limit".into());
                }
                let mut ids = BTreeSet::new();
                for row in records {
                    let id = identifier(row, "id")?;
                    if !ids.insert(id) {
                        return Err(format!("Legacy {collection} has duplicate identifiers"));
                    }
                }
                records.len()
            };
            plan.collection_counts.insert(collection.to_owned(), count);
            collections.insert(collection.to_owned(), value);
        } else {
            // Unknown raw strings can themselves contain secrets. Keep an
            // omission marker rather than pretending arbitrary bytes are safe.
            plan.collection_counts.insert(collection.to_owned(), 1);
            plan.warnings.push(format!(
                "Storage collection {collection} is unsupported; its content was omitted"
            ));
            plan.history.push(LegacyHistory {
                collection: collection.to_owned(),
                source_id: format!("omitted-{}", plan.history.len()),
                reference: String::new(),
                date: None,
                party_source_id: None,
                party_name: String::new(),
                status: "omitted".into(),
                total_paise: "0".into(),
                paid_paise: "0".into(),
                body: serde_json::json!({"omitted":true}),
            });
        }
    }
    for optional in ["purchases", "retail"] {
        if !collections.contains_key(optional) {
            plan.collection_counts.insert(optional.into(), 0);
            plan.warnings.push(format!("Optional legacy collection {optional} is absent; treated as empty. No records were invented."));
        }
    }
    for required in ["settings", "parties", "items", "invoices"] {
        if !collections.contains_key(required) {
            plan.errors
                .push(format!("Required legacy collection {required} is missing"));
        }
    }
    if let Some(settings) = collections.get("settings") {
        let business = (|| {
            Ok::<_, String>(LegacyBusiness {
                name: text(settings, "shopName", 160, true)?,
                address: text(settings, "address", 2000, false)?,
                phone: text(settings, "phone", 60, false)?,
            })
        })();
        match business {
            Ok(business) => plan.business = business,
            Err(error) => plan.errors.push(error),
        }
        plan.history.push(LegacyHistory {
            collection: "settings".into(),
            source_id: "settings".into(),
            reference: plan.business.name.clone(),
            date: None,
            party_source_id: None,
            party_name: String::new(),
            status: "archive".into(),
            total_paise: "0".into(),
            paid_paise: "0".into(),
            body: serde_json::json!({"shopName":plan.business.name,"address":plan.business.address,"phone":plan.business.phone}),
        });
        if let Some(entry) = settings.get("invoiceEntry").and_then(Value::as_object) {
            let safe = ["showBrand", "showPacking", "multiplyPacks"]
                .into_iter()
                .filter_map(|key| {
                    entry
                        .get(key)
                        .and_then(Value::as_bool)
                        .map(|value| (key.to_owned(), Value::Bool(value)))
                })
                .collect::<Map<String, Value>>();
            plan.preferences = Value::Object(safe);
        }
    }
    let mut openings = BTreeMap::new();
    for row in collection(&collections, "parties") {
        match metadata_cutoff(row, cutoff_date).and_then(|()| parse_party(row)) {
            Ok(party) => {
                let amount = party
                    .opening_paise
                    .parse::<i64>()
                    .map_err(|_| "Invalid opening amount")?;
                openings.insert(party.source_id.clone(), amount);
                if row
                    .get("area")
                    .and_then(Value::as_str)
                    .is_some_and(|value| !value.trim().is_empty())
                    && party.city.is_empty()
                {
                    plan.warnings.push("A legacy Party area is retained in its archive; it is not silently renamed to City".into());
                }
                plan.history.push(LegacyHistory {
                    collection: "parties".into(),
                    source_id: party.source_id.clone(),
                    reference: party.name.clone(),
                    date: None,
                    party_source_id: Some(party.source_id.clone()),
                    party_name: party.name.clone(),
                    status: "archive".into(),
                    total_paise: "0".into(),
                    paid_paise: "0".into(),
                    body: sanitize(row),
                });
                plan.parties.push(party);
            }
            Err(error) => plan.errors.push(error),
        }
    }
    for row in collection(&collections, "items") {
        match metadata_cutoff(row, cutoff_date).and_then(|()| parse_item(row)) {
            Ok(item) => {
                plan.history.push(LegacyHistory {
                    collection: "items".into(),
                    source_id: item.source_id.clone(),
                    reference: item.name.clone(),
                    date: None,
                    party_source_id: None,
                    party_name: String::new(),
                    status: "archive".into(),
                    total_paise: "0".into(),
                    paid_paise: "0".into(),
                    body: sanitize(row),
                });
                plan.items.push(item);
            }
            Err(error) => plan.errors.push(error),
        }
    }
    let party_ids: BTreeSet<_> = plan
        .parties
        .iter()
        .map(|party| party.source_id.as_str())
        .collect();
    let item_ids: BTreeSet<_> = plan
        .items
        .iter()
        .map(|item| item.source_id.as_str())
        .collect();
    let mut source_total = 0_i64;
    let mut source_paid = 0_i64;
    let mut used_mappings = BTreeSet::new();
    for name in ["invoices", "purchases", "retail", "audit"] {
        let mut references = BTreeSet::new();
        for row in collection(&collections, name) {
            let parsed = parse_history(row, name, cutoff_date);
            match parsed {
                Ok(mut history) => {
                    let mut resolution = Map::new();
                    if ["invoices", "purchases"].contains(&name) {
                        let unresolved: Vec<_> = row.get("items").and_then(Value::as_array).into_iter().flatten()
                            .enumerate().filter(|(_, line)| line.get("itemId").and_then(Value::as_str).is_none_or(|id| !item_ids.contains(id)))
                            .map(|(index, line)| serde_json::json!({"line":index + 1,"sourceItemId":line.get("itemId").cloned().unwrap_or(Value::Null),"status":"unresolved"})).collect();
                        if !unresolved.is_empty() {
                            resolution.insert("items".into(), Value::Array(unresolved));
                            plan.warnings.push(format!("Legacy {name} {}: unresolved Item references retained in the read-only snapshot; quantities, rates and amounts reconciled. No Item was invented.", history.source_id));
                        }
                    }
                    if ["invoices", "purchases", "retail"].contains(&name)
                        && history
                            .party_source_id
                            .as_deref()
                            .is_none_or(|id| !party_ids.contains(id))
                    {
                        resolution.insert("partyStatus".into(), Value::String("unresolved".into()));
                        let due = history
                            .total_paise
                            .parse::<i64>()
                            .map_err(|_| "Invalid history total")?
                            - history
                                .paid_paise
                                .parse::<i64>()
                                .map_err(|_| "Invalid history paid")?;
                        if name == "invoices" {
                            let mapped = party_mappings.get(&history.source_id);
                            if let Some(target) = mapped {
                                used_mappings.insert(history.source_id.clone());
                                if party_ids.contains(target.as_str()) {
                                    resolution.insert(
                                        "partyStatus".into(),
                                        Value::String("explicitly mapped".into()),
                                    );
                                    resolution.insert(
                                        "mappedPartySourceId".into(),
                                        Value::String(target.clone()),
                                    );
                                    history.party_source_id = Some(target.clone());
                                } else {
                                    plan.errors.push(format!("Invoice {}: mapped Party does not exist in the exported Party list; choose an exported Party and validate again", history.source_id));
                                }
                            } else {
                                plan.errors.push(format!("Invoice {} ({}): unresolved Party requires a verified customer identity for integrated history; select the verified Party below and validate again. If none is correct, resolve the Party in the legacy application and export again.", history.source_id, history.reference));
                            }
                            plan.party_resolutions.push(LegacyPartyResolution {
                                invoice_source_id: history.source_id.clone(),
                                reference: history.reference.clone(),
                                source_party_id: row
                                    .get("partyId")
                                    .and_then(Value::as_str)
                                    .map(str::to_owned),
                                party_name: history.party_name.clone(),
                                outstanding_paise: due.to_string(),
                                mapped_party_source_id: mapped.cloned(),
                            });
                        } else if ["invoices", "purchases", "retail"].contains(&name) {
                            plan.warnings.push(format!("Legacy {name} {}: unresolved Party retained in the read-only archive; this record creates no opening receivable. No customer identity was guessed.", history.source_id));
                        }
                    }
                    if !resolution.is_empty() {
                        history.body["importReferenceResolution"] = Value::Object(resolution);
                    }
                    let reference_key = if name == "purchases" {
                        format!(
                            "{}:{}:{}",
                            history.party_source_id.as_deref().unwrap_or_default(),
                            financial_year(history.date.as_deref().unwrap_or_default())?,
                            history.reference.trim().to_lowercase()
                        )
                    } else {
                        history.reference.trim().to_lowercase()
                    };
                    if ["invoices", "purchases"].contains(&name)
                        && !references.insert(reference_key)
                    {
                        plan.errors
                            .push(format!("Legacy {name} has duplicate bill references"));
                    }
                    if name == "invoices" && history.status == "active" {
                        let total = history
                            .total_paise
                            .parse::<i64>()
                            .map_err(|_| "Invalid history total")?;
                        let paid = history
                            .paid_paise
                            .parse::<i64>()
                            .map_err(|_| "Invalid history paid")?;
                        source_total = checked_add(source_total, total)?;
                        source_paid = checked_add(source_paid, paid)?;
                    }
                    plan.history.push(history);
                }
                Err(error) => plan.errors.push(format!(
                    "Legacy {name} {}: {error}",
                    row["id"].as_str().unwrap_or_default()
                )),
            }
        }
    }
    for wrapper in collection(&collections, "invoice_recycle") {
        let parsed = (|| {
            let mut invoice = wrapper
                .get("invoice")
                .cloned()
                .ok_or("Recycle record lacks invoice evidence")?;
            let deleted_at = text(wrapper, "deletedAt", 80, true)?;
            if timestamp_date(&deleted_at)? > cutoff_date {
                return Err("Recycled invoice was deleted after cutoff".into());
            }
            invoice["deletedAt"] = Value::String(deleted_at);
            parse_history(&invoice, "invoices", cutoff_date)
        })();
        match parsed {
            Ok(mut history) => {
                history.collection = "invoice_recycle".into();
                plan.history.push(history);
            }
            Err(error) => plan.errors.push(format!("Recycled invoice: {error}")),
        }
    }
    if party_mappings.keys().any(|id| {
        !used_mappings.contains(id)
            && !plan
                .history
                .iter()
                .any(|h| h.collection == "invoice_recycle" && &h.source_id == id)
    }) {
        plan.errors.push("Party mapping must refer only to an unresolved sales invoice; remove stale mappings and validate again".into());
    }
    let mut opening_total = 0_i64;
    for party in &mut plan.parties {
        let value = openings.get(&party.source_id).copied().unwrap_or(0);
        party.opening_paise = value.to_string();
        opening_total = checked_add(opening_total, value)?;
    }
    if !collection(&collections, "purchases").is_empty() {
        plan.warnings.push("Purchase payables remain in the archive and are not netted against customer opening receivables".into());
    }
    if !collection(&collections, "retail").is_empty()
        || !collection(&collections, "audit").is_empty()
    {
        plan.warnings.push("Retail and audit records are archived with a limited safe field set; they do not create active accounting entries".into());
    }
    plan.source_total_paise = source_total.to_string();
    plan.source_paid_paise = source_paid.to_string();
    plan.opening_total_paise = opening_total.to_string();
    let mut warnings = BTreeSet::new();
    plan.warnings
        .retain(|warning| warnings.insert(warning.clone()));
    Ok(plan)
}

fn sha256(bytes: &[u8]) -> String {
    format!("{:x}", Sha256::digest(bytes))
}

fn permitted_key(key: &str) -> bool {
    !key.is_empty()
        && key.len() <= 128
        && key.bytes().all(|c| c.is_ascii_alphanumeric() || c == b'_')
        && (key.starts_with("shop4_")
            || [
                "v8_slcols",
                "v8_compact",
                "xl_backup_config",
                "xl_backup_state",
            ]
            .contains(&key))
}

fn collection<'a>(values: &'a BTreeMap<String, Value>, key: &str) -> &'a [Value] {
    values
        .get(key)
        .and_then(Value::as_array)
        .map(Vec::as_slice)
        .unwrap_or_default()
}

pub(super) fn text(row: &Value, key: &str, max: usize, required: bool) -> Result<String, String> {
    let value = match row.get(key) {
        None | Some(Value::Null) if !required => "",
        Some(Value::String(value)) => value.trim(),
        _ => return Err(format!("Legacy {key} must be text")),
    };
    if value.len() > max || (required && value.is_empty()) || value.chars().any(|c| c == '\0') {
        return Err(format!(
            "Legacy {key} is empty, too long or contains invalid text"
        ));
    }
    Ok(value.to_owned())
}

fn identifier(row: &Value, key: &str) -> Result<String, String> {
    let value = text(row, key, 128, true)?;
    if !value
        .bytes()
        .all(|c| c.is_ascii_alphanumeric() || b"._:-".contains(&c))
    {
        return Err(format!("Legacy {key} has an unsupported identifier"));
    }
    Ok(value)
}

fn parse_party(row: &Value) -> Result<LegacyParty, String> {
    let opening = optional_money(row, "openingBal")?;
    text(row, "area", 160, false)?;
    text(row, "description", 4000, false)?;
    text(row, "desc", 4000, false)?;
    Ok(LegacyParty {
        source_id: identifier(row, "id")?,
        name: text(row, "name", 160, true)?,
        phone: text(row, "phone", 60, false)?,
        address: text(row, "address", 2000, false)?,
        city: text(row, "city", 160, false)?,
        opening_paise: opening.to_string(),
    })
}

fn parse_item(row: &Value) -> Result<LegacyItem, String> {
    let unit = text(row, "unit", 32, true)?;
    let precision = match row.get("qtyPrecision") {
        Some(value) => {
            let precision = fixed(value, 0)?;
            if !(0..=3).contains(&precision) {
                return Err("Legacy item quantity precision must be between zero and three".into());
            }
            precision as u8
        }
        None => match unit.to_ascii_lowercase().as_str() {
            "pcs" | "pc" | "piece" | "pieces" | "nos" | "box" | "boxes" | "pack" | "packs"
            | "set" | "sets" | "pair" | "pairs" | "dozen" => 0,
            "kg" | "g" | "gm" | "gram" | "grams" | "ltr" | "l" | "ml" | "litre" | "liter" | "m"
            | "meter" | "metre" | "ft" | "feet" => 3,
            _ => {
                return Err("Legacy item unit needs an explicit reviewed quantity precision".into())
            }
        },
    };
    Ok(LegacyItem {
        source_id: identifier(row, "id")?,
        name: text(row, "name", 160, true)?,
        unit,
        rate_paise: optional_money(row, "saleRate")?.to_string(),
        qty_precision: precision,
        brand: text(row, "brand", 120, false)?,
        packing: text(row, "packing", 120, false)?,
    })
}

fn business_date(value: &str) -> Result<NaiveDate, String> {
    let date = NaiveDate::parse_from_str(value, "%Y-%m-%d")
        .map_err(|_| "Legacy dates and cutoff must be valid YYYY-MM-DD dates".to_string())?;
    if date.format("%Y-%m-%d").to_string() != value {
        return Err("Legacy dates and cutoff must use YYYY-MM-DD".into());
    }
    Ok(date)
}

pub(super) fn timestamp_date(value: &str) -> Result<NaiveDate, String> {
    let parsed = DateTime::parse_from_rfc3339(value)
        .map_err(|_| "Legacy metadata timestamp is invalid".to_string())?;
    let offset = FixedOffset::east_opt(19_800).ok_or("Business timezone is invalid")?;
    Ok(parsed.with_timezone(&offset).date_naive())
}

fn metadata_cutoff(row: &Value, cutoff: NaiveDate) -> Result<(), String> {
    for key in ["createdAt", "updatedAt", "deletedAt", "ts"] {
        if let Some(value) = row.get(key) {
            match value {
                Value::Null => continue,
                Value::String(value) if value.is_empty() => continue,
                Value::String(value) => {
                    let date = if value.len() == 10 {
                        business_date(value)?
                    } else {
                        timestamp_date(value)?
                    };
                    if date > cutoff {
                        return Err("Legacy metadata is after the selected cutoff".into());
                    }
                }
                _ => return Err("Legacy metadata timestamp must be text".into()),
            }
        }
    }
    Ok(())
}

fn financial_year(value: &str) -> Result<i32, String> {
    use chrono::Datelike;
    let date = business_date(value)?;
    Ok(date.year() - i32::from(date.month() < 4))
}

fn dated(
    row: &Value,
    key: &str,
    cutoff: NaiveDate,
    required: bool,
) -> Result<Option<String>, String> {
    if row.get(key).is_none_or(Value::is_null) && !required {
        return Ok(None);
    }
    let value = text(row, key, 10, true)?;
    if business_date(&value)? > cutoff {
        return Err("Legacy record or settlement is after the selected cutoff".into());
    }
    Ok(Some(value))
}

fn parse_history(
    row: &Value,
    collection: &str,
    cutoff: NaiveDate,
) -> Result<LegacyHistory, String> {
    metadata_cutoff(row, cutoff)?;
    let financial = ["invoices", "purchases"].contains(&collection);
    let mut date = dated(row, "date", cutoff, financial || collection == "retail")?;
    if date.is_none() && collection == "audit" {
        if let Some(value) = row.get("ts").and_then(Value::as_str) {
            date = Some(timestamp_date(value)?.format("%Y-%m-%d").to_string());
        }
    }
    let source_id = identifier(row, "id")?;
    let party_id = match row.get("partyId") {
        Some(Value::String(value)) if !value.is_empty() => Some(identifier(row, "partyId")?),
        None | Some(Value::Null) => None,
        Some(Value::String(_)) => None,
        _ => return Err("Legacy party identity is not a stable identifier".into()),
    };
    let (total, paid) = if financial {
        reconcile_financial(row, collection, cutoff)?
    } else {
        (optional_money(row, "amount")?, 0)
    };
    let reference = if financial {
        reference(
            row,
            if collection == "invoices" {
                "invoiceNo"
            } else {
                "billNo"
            },
        )?
    } else {
        String::new()
    };
    let status = if row
        .get("deletedAt")
        .is_some_and(|value| !value.is_null() && value != "")
    {
        "deleted"
    } else if row.get("status").and_then(Value::as_str) == Some("cancelled")
        || row.get("dispatchStatus").and_then(Value::as_str) == Some("cancelled")
    {
        "cancelled"
    } else {
        "active"
    };
    Ok(LegacyHistory {
        collection: collection.into(),
        source_id,
        reference,
        date,
        party_source_id: party_id,
        party_name: text(row, "partyName", 160, false)?,
        status: status.into(),
        total_paise: total.to_string(),
        paid_paise: paid.to_string(),
        body: sanitize(row),
    })
}

fn reference(row: &Value, field: &str) -> Result<String, String> {
    match row.get(field) {
        Some(Value::String(_)) => text(row, field, 120, true),
        Some(Value::Number(number)) if number.as_u64().is_some() => Ok(number.to_string()),
        _ => Err("Legacy bill reference is missing or ambiguous".into()),
    }
}

fn reconcile_financial(
    row: &Value,
    collection: &str,
    cutoff: NaiveDate,
) -> Result<(i64, i64), String> {
    let total = required_money(row, "total")?;
    let paid = optional_money(row, "paid")?;
    let payments = settlements(row, "payments", cutoff)?;
    let opening = if row.get("openingPaid").is_some() {
        required_money(row, "openingPaid")?
    } else if payments.1 == 0 {
        paid
    } else {
        0
    };
    if checked_add(opening, payments.0)? != paid {
        return Err("Legacy paid aggregate conflicts with openingPaid and payment history".into());
    }
    let purchase_discount = if collection == "purchases" {
        let discounts = settlements(row, "discounts", cutoff)?;
        let saved = optional_money(row, "discount")?;
        if discounts.1 > 0 {
            if row.get("discount").is_some() && discounts.0 != saved {
                return Err("Legacy purchase discount aggregate conflicts with its history".into());
            }
            discounts.0
        } else {
            saved
        }
    } else {
        if row.get("discounts").is_some() {
            return Err("Legacy sales settlement discounts need explicit review".into());
        }
        0
    };
    let settled = checked_add(paid, purchase_discount)?;
    if settled > total {
        return Err("Legacy bill is overpaid or has excessive settlement discounts".into());
    }
    if row.get("balance").is_some_and(|value| !value.is_null())
        && required_money(row, "balance")? != total - settled
    {
        return Err("Legacy saved balance conflicts with reconciled total and settlements".into());
    }
    let lines = match row.get("items") {
        None => &[][..],
        Some(Value::Array(lines)) => lines.as_slice(),
        _ => return Err("Legacy bill lines must be an array".into()),
    };
    if lines.len() > 500 {
        return Err("Legacy bill exceeds the 500 line limit".into());
    }
    let mut sum = 0_i64;
    let mut ids = BTreeSet::new();
    for line in lines {
        if let Some(value) = line.get("id") {
            if !value.is_string() || !ids.insert(identifier(line, "id")?) {
                return Err("Legacy bill has duplicate or invalid line identifiers".into());
            }
        }
        if let Some(item_id) = line.get("itemId") {
            if !item_id.is_null() && !item_id.is_string() {
                return Err("Legacy line item identity is invalid".into());
            }
        }
        let qty = fixed(line.get("qty").ok_or("Legacy line quantity is missing")?, 3)?;
        if qty <= 0 {
            return Err("Legacy line quantity must be positive".into());
        }
        // The source stores FINAL qty even for quantityMode=packs. Validate
        // qtyPerPack when present; never multiply saved qty a second time.
        match line.get("quantityMode").and_then(Value::as_str) {
            Some("packs") => {
                let per_pack = fixed(
                    line.get("qtyPerPack")
                        .ok_or("Legacy pack quantity is missing")?,
                    3,
                )?;
                let count = match line.get("packCount") {
                    None | Some(Value::Null) => 1,
                    Some(Value::String(value)) if value.is_empty() => 1,
                    Some(value) => fixed(value, 0)?,
                };
                if count <= 0 || per_pack <= 0 || per_pack.checked_mul(count) != Some(qty) {
                    return Err("Legacy packs conflict with the saved final quantity".into());
                }
            }
            None | Some("direct") => {}
            _ => return Err("Legacy quantity mode is unsupported".into()),
        }
        let rate = required_money(line, "rate")?;
        let amount = match (line.get("amt"), line.get("amount")) {
            (Some(amt), Some(alias)) => {
                let amount = fixed(amt, 2)?;
                if amount != fixed(alias, 2)? {
                    return Err("Legacy canonical amt conflicts with amount alias".into());
                }
                amount
            }
            (Some(value), None) | (None, Some(value)) => fixed(value, 2)?,
            _ => return Err("Legacy line recorded amount is missing".into()),
        };
        let computed = i64::try_from((i128::from(qty) * i128::from(rate) + 500) / 1000)
            .map_err(|_| "Legacy line amount overflow")?;
        if amount != computed {
            return Err(
                "Legacy line recorded amount conflicts with saved final quantity and rate".into(),
            );
        }
        sum = checked_add(sum, amount)?;
    }
    if collection == "invoices" {
        let subtotal = if row.get("subtotal").is_some() {
            required_money(row, "subtotal")?
        } else if !lines.is_empty() {
            sum
        } else {
            total
        };
        if !lines.is_empty() && subtotal != sum {
            return Err("Legacy subtotal conflicts with recorded line amounts".into());
        }
        let discount = optional_money(row, "discount")?;
        let tax = optional_money(row, "taxAmt")?;
        if discount > subtotal || checked_add(subtotal - discount, tax)? != total {
            return Err("Legacy total conflicts with subtotal, discount and tax".into());
        }
    }
    Ok((total, paid))
}

fn settlements(row: &Value, key: &str, cutoff: NaiveDate) -> Result<(i64, usize), String> {
    let records = match row.get(key) {
        None => return Ok((0, 0)),
        Some(Value::Array(records)) => records,
        _ => return Err(format!("Legacy {key} must be a collection")),
    };
    let mut sum = 0;
    let mut ids = BTreeSet::new();
    for record in records {
        metadata_cutoff(record, cutoff)?;
        dated(record, "date", cutoff, true)?;
        if record.get("id").is_some() && !ids.insert(identifier(record, "id")?) {
            return Err(format!("Legacy {key} has duplicate identifiers"));
        }
        sum = checked_add(sum, required_money(record, "amt")?)?;
    }
    Ok((sum, records.len()))
}

fn checked_add(left: i64, right: i64) -> Result<i64, String> {
    left.checked_add(right)
        .ok_or_else(|| "Legacy money total exceeds signed 64-bit paise".into())
}

pub(super) fn required_money(row: &Value, key: &str) -> Result<i64, String> {
    fixed(
        row.get(key)
            .ok_or_else(|| format!("Legacy {key} is missing"))?,
        2,
    )
    .map_err(|error| format!("Legacy {key}: {error}"))
}

pub(super) fn optional_money(row: &Value, key: &str) -> Result<i64, String> {
    match row.get(key) {
        None | Some(Value::Null) => Ok(0),
        Some(value) => fixed(value, 2).map_err(|error| format!("Legacy {key}: {error}")),
    }
}

/// Exact decimal arithmetic, including JSON exponent notation. A deviation of
/// at most one millionth of a scaled unit is float representation noise; a
/// material sub-paise amount is an error, not a new rounding policy.
pub(super) fn fixed(value: &Value, precision: u32) -> Result<i64, String> {
    let owned;
    let raw = match value {
        Value::Number(number) => {
            owned = number.to_string();
            owned.as_str()
        }
        Value::String(value) => value.as_str(),
        _ => return Err("Expected a nonnegative decimal amount".into()),
    };
    if raw.is_empty()
        || raw.len() > 64
        || raw.trim() != raw
        || raw.starts_with('-')
        || raw.starts_with('+')
    {
        return Err("Expected a nonnegative bounded decimal amount; credits require review".into());
    }
    let (base, exponent) = if let Some((base, exponent)) = raw.split_once(['e', 'E']) {
        (
            base,
            exponent
                .parse::<i32>()
                .map_err(|_| "Invalid decimal exponent")?,
        )
    } else {
        (raw, 0)
    };
    if !(-30..=30).contains(&exponent) {
        return Err("Decimal exponent exceeds the supported bound".into());
    }
    let mut parts = base.split('.');
    let whole = parts.next().unwrap_or_default();
    let fraction = parts.next().unwrap_or_default();
    if parts.next().is_some()
        || whole.is_empty()
        || !whole.bytes().all(|c| c.is_ascii_digit())
        || !fraction.bytes().all(|c| c.is_ascii_digit())
        || whole.len() + fraction.len() > 30
    {
        return Err("Invalid or excessively precise decimal amount".into());
    }
    let digits = format!("{whole}{fraction}");
    let integer = digits
        .parse::<i128>()
        .map_err(|_| "Decimal amount exceeds supported precision")?;
    let shift = exponent + precision as i32 - fraction.len() as i32;
    let rounded = if shift >= 0 {
        integer
            .checked_mul(
                10_i128
                    .checked_pow(shift as u32)
                    .ok_or("Decimal overflow")?,
            )
            .ok_or("Decimal overflow")?
    } else {
        let scale = 10_i128
            .checked_pow((-shift) as u32)
            .ok_or("Decimal overflow")?;
        let quotient = integer / scale;
        let remainder = integer % scale;
        let (rounded, distance) = if remainder <= scale / 2 {
            (quotient, remainder)
        } else {
            (quotient + 1, scale - remainder)
        };
        if distance > scale / 1_000_000 {
            return Err(
                "Material sub-paise or quantity precision discrepancy requires review".into(),
            );
        }
        rounded
    };
    if value.is_number() && rounded > 9_007_199_254_740_991 {
        return Err("Legacy JSON number exceeds JavaScript's exact scaled integer limit".into());
    }
    i64::try_from(rounded).map_err(|_| "Amount exceeds signed 64-bit paise".into())
}

fn bound_value(value: &Value, depth: usize, nodes: &mut usize) -> Result<(), String> {
    *nodes += 1;
    if depth > 24 || *nodes > MAX_NODES {
        return Err("Legacy data exceeds depth or complexity bounds".into());
    }
    match value {
        Value::String(value) if value.len() > MAX_TEXT => {
            return Err("Legacy text exceeds the 16000 byte bound".into())
        }
        Value::Array(values) => {
            if values.len() > MAX_ROWS {
                return Err("Legacy collection is too large".into());
            }
            for value in values {
                bound_value(value, depth + 1, nodes)?;
            }
        }
        Value::Object(values) => {
            if values.len() > 1000 || values.keys().any(|key| key.len() > 128) {
                return Err("Legacy object has excessive fields".into());
            }
            for value in values.values() {
                bound_value(value, depth + 1, nodes)?;
            }
        }
        _ => {}
    }
    Ok(())
}

fn sanitize(value: &Value) -> Value {
    // Allowlisting is intentional: cloud/PIN credentials, endpoints, unknown
    // extensions and free-form settings cannot slip through a key denylist.
    const SAFE: &[&str] = &[
        "id",
        "name",
        "partyId",
        "partyName",
        "itemId",
        "date",
        "invoiceNo",
        "billNo",
        "phone",
        "address",
        "city",
        "area",
        "description",
        "desc",
        "type",
        "unit",
        "qtyPrecision",
        "brand",
        "packing",
        "packType",
        "packCount",
        "qty",
        "qtyPerPack",
        "quantityMode",
        "rate",
        "saleRate",
        "purchaseRate",
        "amt",
        "amount",
        "subtotal",
        "discount",
        "taxPct",
        "taxAmt",
        "gst",
        "total",
        "paid",
        "balance",
        "openingBal",
        "openingPaid",
        "paymentType",
        "mode",
        "status",
        "dispatchStatus",
        "createdAt",
        "updatedAt",
        "deletedAt",
        "ts",
        "items",
        "payments",
        "discounts",
        "note",
        "notes",
        "due",
        "dueDate",
        "colour",
        "paymentTerms",
        "cancelledAt",
        "isManual",
    ];
    match value {
        Value::Object(values) => Value::Object(
            values
                .iter()
                .filter(|(key, _)| SAFE.contains(&key.as_str()))
                .map(|(key, value)| (key.clone(), sanitize(value)))
                .collect(),
        ),
        Value::Array(values) => Value::Array(values.iter().map(sanitize).collect()),
        _ => value.clone(),
    }
}

// serde_json::Value normally accepts duplicate object keys. Business records
// must reject them rather than allowing a hidden last-write interpretation.
struct UniqueValue(Value);

impl<'de> Deserialize<'de> for UniqueValue {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        struct Visitor;
        impl<'de> de::Visitor<'de> for Visitor {
            type Value = UniqueValue;
            fn expecting(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
                formatter.write_str("JSON without duplicate object fields")
            }
            fn visit_bool<E: de::Error>(self, value: bool) -> Result<Self::Value, E> {
                Ok(UniqueValue(Value::Bool(value)))
            }
            fn visit_i64<E: de::Error>(self, value: i64) -> Result<Self::Value, E> {
                Ok(UniqueValue(Value::from(value)))
            }
            fn visit_u64<E: de::Error>(self, value: u64) -> Result<Self::Value, E> {
                Ok(UniqueValue(Value::from(value)))
            }
            fn visit_f64<E: de::Error>(self, value: f64) -> Result<Self::Value, E> {
                serde_json::Number::from_f64(value)
                    .map(|number| UniqueValue(Value::Number(number)))
                    .ok_or_else(|| E::custom("Nonfinite JSON number"))
            }
            fn visit_str<E: de::Error>(self, value: &str) -> Result<Self::Value, E> {
                Ok(UniqueValue(Value::String(value.to_owned())))
            }
            fn visit_string<E: de::Error>(self, value: String) -> Result<Self::Value, E> {
                Ok(UniqueValue(Value::String(value)))
            }
            fn visit_none<E: de::Error>(self) -> Result<Self::Value, E> {
                Ok(UniqueValue(Value::Null))
            }
            fn visit_unit<E: de::Error>(self) -> Result<Self::Value, E> {
                Ok(UniqueValue(Value::Null))
            }
            fn visit_seq<A: de::SeqAccess<'de>>(self, mut seq: A) -> Result<Self::Value, A::Error> {
                let mut values = Vec::new();
                while let Some(UniqueValue(value)) = seq.next_element()? {
                    if values.len() >= MAX_ROWS {
                        return Err(de::Error::custom("Too many array records"));
                    }
                    values.push(value);
                }
                Ok(UniqueValue(Value::Array(values)))
            }
            fn visit_map<A: de::MapAccess<'de>>(self, mut map: A) -> Result<Self::Value, A::Error> {
                let mut values = Map::new();
                while let Some((key, UniqueValue(value))) =
                    map.next_entry::<String, UniqueValue>()?
                {
                    if values.len() >= 1000 || values.insert(key, value).is_some() {
                        return Err(de::Error::custom("Duplicate or excessive object fields"));
                    }
                }
                Ok(UniqueValue(Value::Object(values)))
            }
        }
        deserializer.deserialize_any(Visitor)
    }
}

fn strict_json(text: &str) -> Result<Value, String> {
    serde_json::from_str::<UniqueValue>(text)
        .map(|value| value.0)
        .map_err(|_| "Legacy collection contains invalid JSON or duplicate object fields".into())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn source() -> BTreeMap<String, Value> {
        BTreeMap::from([
            (
                "settings".into(),
                json!({"shopName":"Synthetic Shop","address":"Synthetic Road","phone":"","deletePinHash":"must-not-survive","jsonbinKey":"must-not-survive","invoiceEntry":{"showBrand":true}}),
            ),
            (
                "parties".into(),
                json!([{"id":"p1","name":"Synthetic Customer","openingBal":12.5}]),
            ),
            (
                "items".into(),
                json!([{"id":"i1","name":"Synthetic Item","unit":"Pcs","saleRate":10}]),
            ),
            (
                "invoices".into(),
                json!([{"id":"s1","invoiceNo":"INV-1","date":"2026-10-10","partyId":"p1","partyName":"Synthetic Customer","items":[{"id":"l1","itemId":"i1","name":"Synthetic Item","qty":10,"rate":10,"amt":100,"packCount":2}],"subtotal":100,"discount":0,"taxAmt":0,"total":100,"paid":20,"balance":80,"payments":[{"id":"pay1","date":"2026-10-10","amt":20,"mode":"Cash","token":"must-not-survive"}]}]),
            ),
            ("purchases".into(), json!([])),
            ("retail".into(), json!([])),
            ("audit".into(), json!([])),
        ])
    }

    fn encoded(values: BTreeMap<String, Value>) -> Vec<u8> {
        let payload = Payload {
            records: values
                .into_iter()
                .map(|(key, value)| StorageRecord {
                    key: format!("shop4_{key}"),
                    value: serde_json::to_string(&value).unwrap(),
                })
                .collect(),
        };
        let created_at = "2026-10-10T12:00:00.000Z";
        let checksum = sha256(
            &serde_json::to_vec(&Signed {
                format: "xl-billing-private",
                version: 1,
                created_at,
                payload: &payload,
            })
            .unwrap(),
        );
        serde_json::to_vec(&Envelope {
            format: "xl-billing-private".into(),
            version: 1,
            created_at: created_at.into(),
            payload,
            checksum: Checksum {
                algorithm: "SHA-256".into(),
                value: checksum,
            },
        })
        .unwrap()
    }

    fn preview(values: BTreeMap<String, Value>) -> LegacyImportPlan {
        build_plan(&encoded(values), "2026-10-10").unwrap()
    }

    #[test]
    fn independent_javascript_stringify_checksum_vector_preserves_raw_record_strings() {
        // Created with Node crypto SHA-256 over JSON.stringify's ordered signed
        // object. Unicode escapes INSIDE a raw storage string stay escaped for
        // checksum verification; decoded business text retains its Unicode.
        let signed = r#"{"format":"xl-billing-private","version":1,"createdAt":"2026-10-10T12:00:00.000Z","payload":{"records":[{"key":"shop4_settings","value":"{\"shopName\":\"Synthetic \\u0aaa Shop\",\"address\":\"Line 1\\nLine 2\"}"}]}}"#;
        let mut envelope: Value = serde_json::from_str(signed).unwrap();
        envelope["checksum"] = json!({"algorithm":"SHA-256","value":"b3bed6c1f1a91b17b8b72ca2ebdb8de9cc2f7e8cf4dafc9e2447938df253f449"});
        let plan = build_plan(&serde_json::to_vec(&envelope).unwrap(), "2026-10-10").unwrap();
        assert_eq!(plan.business.name, "Synthetic પ Shop");
        assert_eq!(plan.business.address, "Line 1\nLine 2");
        assert!(plan
            .errors
            .iter()
            .any(|error| error.contains("Required legacy collection")));
    }

    #[test]
    fn private_backup_preserves_final_quantity_and_keeps_independent_opening_separate() {
        let plan = preview(source());
        assert!(plan.errors.is_empty(), "{:?}", plan.errors);
        assert_eq!(plan.source_total_paise, "10000");
        assert_eq!(plan.source_paid_paise, "2000");
        assert_eq!(plan.opening_total_paise, "1250");
        assert_eq!(plan.parties[0].opening_paise, "1250");
        assert_eq!(
            plan.history
                .iter()
                .find(|row| row.collection == "invoices")
                .unwrap()
                .body["items"][0]["qty"],
            10
        );
        assert!(!serde_json::to_string(&plan)
            .unwrap()
            .contains("must-not-survive"));
    }

    #[test]
    fn packs_mode_checks_saved_final_quantity_without_multiplying_it_again() {
        let mut values = source();
        let line = &mut values.get_mut("invoices").unwrap()[0]["items"][0];
        line["quantityMode"] = json!("packs");
        line["qtyPerPack"] = json!(5);
        assert!(preview(values.clone()).errors.is_empty());
        values.get_mut("invoices").unwrap()[0]["items"][0]["qtyPerPack"] = json!(10);
        assert!(preview(values)
            .errors
            .iter()
            .any(|error| error.contains("packs conflict")));
    }

    #[test]
    fn harmless_binary_float_noise_is_exact_paise_but_material_difference_fails() {
        assert_eq!(fixed(&json!(0.30000000000000004), 2).unwrap(), 30);
        assert_eq!(fixed(&json!("1e2"), 2).unwrap(), 10000);
        assert!(fixed(&json!(1.234), 2).is_err());
        assert!(fixed(&json!("92233720368547758.08"), 2).is_err());
        assert_eq!(fixed(&json!("92233720368547758.07"), 2).unwrap(), i64::MAX);
        assert!(fixed(&json!(-1), 2).is_err());
    }

    #[test]
    fn rejects_checksum_change_duplicate_keys_and_unverified_formats() {
        let bytes = encoded(source());
        let mut envelope: Value = serde_json::from_slice(&bytes).unwrap();
        envelope["payload"]["records"][0]["value"] = json!("tampered storage contents");
        assert!(
            build_plan(&serde_json::to_vec(&envelope).unwrap(), "2026-10-10")
                .unwrap_err()
                .contains("checksum")
        );
        let mut sparse: Value = serde_json::from_slice(&bytes).unwrap();
        sparse["payload"]["records"]
            .as_array_mut()
            .unwrap()
            .retain(|r| r["key"] != "shop4_purchases");
        assert!(
            build_plan(&serde_json::to_vec(&sparse).unwrap(), "2026-10-10")
                .unwrap_err()
                .contains("checksum")
        );
        assert!(strict_json("{\"id\":\"one\",\"id\":\"two\"}").is_err());
        assert!(build_plan(br#"{"v":4,"settings":{}}"#, "2026-10-10").is_err());
    }

    #[test]
    fn rejects_orphans_duplicate_refs_overpayments_and_payment_conflicts() {
        let mut values = source();
        values.get_mut("invoices").unwrap()[0]["partyId"] = json!("missing");
        assert!(!preview(values).errors.is_empty());
        let mut values = source();
        let mut second = values["invoices"][0].clone();
        second["id"] = json!("s2");
        values
            .get_mut("invoices")
            .unwrap()
            .as_array_mut()
            .unwrap()
            .push(second);
        assert!(preview(values)
            .errors
            .iter()
            .any(|error| error.contains("duplicate bill")));
        let mut values = source();
        values.get_mut("invoices").unwrap()[0]["paid"] = json!(200);
        values.get_mut("invoices").unwrap()[0]["payments"][0]["amt"] = json!(200);
        assert!(preview(values)
            .errors
            .iter()
            .any(|error| error.contains("overpaid")));
        let mut values = source();
        values.get_mut("invoices").unwrap()[0]["paid"] = json!(21);
        assert!(preview(values)
            .errors
            .iter()
            .any(|error| error.contains("aggregate conflicts")));
    }

    #[test]
    fn optional_collections_and_orphan_items_are_archive_warnings_not_amount_exceptions() {
        let mut values = source();
        values.remove("purchases");
        values.remove("retail");
        values.get_mut("invoices").unwrap()[0]["items"][0]["itemId"] = json!("deleted-item");
        let plan = preview(values.clone());
        assert!(plan.errors.is_empty(), "{:?}", plan.errors);
        assert_eq!(plan.collection_counts["purchases"], 0);
        assert_eq!(plan.collection_counts["retail"], 0);
        assert_eq!(plan.opening_total_paise, "1250");
        assert_eq!(
            plan.warnings
                .iter()
                .filter(|w| w.contains("absent; treated as empty"))
                .count(),
            2
        );
        let archived = plan
            .history
            .iter()
            .find(|h| h.collection == "invoices")
            .unwrap();
        assert_eq!(archived.body["items"][0]["itemId"], "deleted-item");
        assert_eq!(
            archived.body["importReferenceResolution"]["items"][0]["status"],
            "unresolved"
        );
        assert_eq!(plan.items.len(), 1);
        values.get_mut("invoices").unwrap()[0]["items"][0]["amt"] = json!(99);
        assert!(preview(values)
            .errors
            .iter()
            .any(|e| e.contains("recorded amount conflicts")));
        let mut invalid = source();
        invalid.insert("purchases".into(), Value::Null);
        assert!(build_plan(&encoded(invalid), "2026-10-10").is_err());
    }

    #[test]
    fn only_explicit_party_mapping_can_assign_unresolved_sales_debt() {
        for source_id in [json!("deleted-party"), Value::Null, json!("")] {
            let mut values = source();
            // Same name as p1 must never become an implicit identity match.
            values.get_mut("invoices").unwrap()[0]["partyId"] = source_id.clone();
            let bytes = encoded(values);
            let blocked = build_plan(&bytes, "2026-10-10").unwrap();
            assert_eq!(blocked.party_resolutions.len(), 1);
            assert!(!blocked.errors.is_empty());
            assert_eq!(blocked.source_total_paise, "10000");
            assert_eq!(blocked.source_paid_paise, "2000");
            assert_eq!(blocked.opening_total_paise, "1250");
            let mappings = BTreeMap::from([("s1".into(), "p1".into())]);
            let mapped = build_plan_with_mappings(&bytes, "2026-10-10", &mappings).unwrap();
            assert!(mapped.errors.is_empty(), "{:?}", mapped.errors);
            assert_eq!(mapped.source_sha256, blocked.source_sha256);
            assert_eq!(mapped.opening_total_paise, "1250");
            assert_eq!(
                mapped
                    .history
                    .iter()
                    .find(|h| h.collection == "invoices")
                    .unwrap()
                    .body["partyId"],
                source_id
            );
            assert!(!build_plan_with_mappings(
                &bytes,
                "2026-10-10",
                &BTreeMap::from([("s1".into(), "absent".into())])
            )
            .unwrap()
            .errors
            .is_empty());
        }
        let bytes = encoded(source());
        assert!(!build_plan_with_mappings(
            &bytes,
            "2026-10-10",
            &BTreeMap::from([("s1".into(), "p1".into())])
        )
        .unwrap()
        .errors
        .is_empty());
    }

    #[test]
    fn integrated_sales_identity_is_required_even_when_paid_or_inactive() {
        for status in ["paid", "cancelled", "deleted", "purchase"] {
            let mut values = source();
            let mut row = values["invoices"][0].clone();
            row["partyId"] = json!("deleted-party");
            match status {
                "paid" => {
                    row["paid"] = json!(100);
                    row["balance"] = json!(0);
                    row["payments"][0]["amt"] = json!(100);
                }
                "cancelled" => row["status"] = json!("cancelled"),
                "deleted" => row["deletedAt"] = json!("2026-10-10T10:00:00Z"),
                "purchase" => {
                    row["billNo"] = json!("BUY-1");
                }
                _ => unreachable!(),
            }
            values.insert(
                "invoices".into(),
                if status == "purchase" {
                    json!([])
                } else {
                    json!([row.clone()])
                },
            );
            if status == "purchase" {
                values.insert("purchases".into(), json!([row]));
            }
            let plan = preview(values);
            assert_eq!(plan.opening_total_paise, "1250");
            if status == "purchase" {
                assert!(plan.errors.is_empty(), "{:?}", plan.errors);
                assert!(plan.party_resolutions.is_empty());
                assert!(plan
                    .warnings
                    .iter()
                    .any(|w| w.contains("unresolved Party retained")));
            } else {
                assert_eq!(plan.party_resolutions.len(), 1);
                assert!(plan
                    .errors
                    .iter()
                    .any(|e| e.contains("verified customer identity")));
            }
        }
    }

    #[test]
    fn canonical_zero_is_not_replaced_by_amount_alias() {
        let mut values = source();
        let line = &mut values.get_mut("invoices").unwrap()[0]["items"][0];
        line["amt"] = json!(0);
        line["amount"] = json!(100);
        assert!(preview(values)
            .errors
            .iter()
            .any(|error| error.contains("canonical amt")));
    }

    #[test]
    fn cancellation_is_archived_without_creating_opening_receivable() {
        let mut values = source();
        values.get_mut("invoices").unwrap()[0]["status"] = json!("cancelled");
        let plan = preview(values);
        assert!(plan.errors.is_empty());
        assert_eq!(plan.opening_total_paise, "1250");
        assert_eq!(plan.source_total_paise, "0");
        assert_eq!(
            plan.history
                .iter()
                .find(|row| row.collection == "invoices")
                .unwrap()
                .status,
            "cancelled"
        );
    }

    #[test]
    fn cutoff_applies_to_settlements_and_negative_opening_needs_review() {
        let mut values = source();
        values.get_mut("invoices").unwrap()[0]["payments"][0]["date"] = json!("2026-10-11");
        assert!(preview(values)
            .errors
            .iter()
            .any(|error| error.contains("after the selected cutoff")));
        let mut values = source();
        values.get_mut("parties").unwrap()[0]["openingBal"] = json!(-10);
        assert!(preview(values)
            .errors
            .iter()
            .any(|error| error.contains("credits require review")));
        let mut values = source();
        // UTC date remains October 10; business date in India is October 11.
        values.get_mut("parties").unwrap()[0]["updatedAt"] = json!("2026-10-10T20:00:00Z");
        assert!(preview(values)
            .errors
            .iter()
            .any(|error| error.contains("metadata is after")));
    }

    #[test]
    fn purchases_stay_separate_and_secret_unknown_collections_are_omitted() {
        let mut values = source();
        values.insert("purchases".into(), json!([{"id":"buy1","partyId":"p1","billNo":"P-1","date":"2026-10-10","total":100,"paid":20,"discount":10,"discounts":[{"date":"2026-10-10","amt":10}],"payments":[{"date":"2026-10-10","amt":20}],"balance":70}]));
        values.insert("future".into(), json!({"password":"must-not-survive"}));
        let plan = preview(values);
        assert!(plan.errors.is_empty(), "{:?}", plan.errors);
        assert_eq!(plan.opening_total_paise, "1250");
        assert!(!serde_json::to_string(&plan)
            .unwrap()
            .contains("must-not-survive"));
        assert!(plan
            .warnings
            .iter()
            .any(|warning| warning.contains("payables")));
    }

    #[test]
    fn party_area_and_description_remain_distinct_from_city() {
        let mut values = source();
        values.get_mut("parties").unwrap()[0]["area"] = json!("Synthetic Market");
        values.get_mut("parties").unwrap()[0]["description"] = json!("Synthetic delivery gate");
        let plan = preview(values);
        assert!(plan.errors.is_empty());
        assert_eq!(plan.parties[0].city, "");
        let archive = plan
            .history
            .iter()
            .find(|row| row.collection == "parties")
            .unwrap();
        assert_eq!(archive.body["area"], "Synthetic Market");
        assert_eq!(archive.body["description"], "Synthetic delivery gate");
        assert!(plan
            .warnings
            .iter()
            .any(|warning| warning.contains("renamed to City")));
    }

    #[test]
    fn bounds_text_depth_and_invalid_dates() {
        let mut values = source();
        values.get_mut("parties").unwrap()[0]["name"] = json!("x".repeat(MAX_TEXT + 1));
        assert!(build_plan(&encoded(values), "2026-10-10").is_err());
        assert!(business_date("2026-02-30").is_err());
        assert!(business_date("2026-2-01").is_err());
        let mut value = json!(0);
        for _ in 0..26 {
            value = json!([value]);
        }
        assert!(bound_value(&value, 0, &mut 0).is_err());
    }
}
