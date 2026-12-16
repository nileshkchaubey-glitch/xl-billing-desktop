//! Import provenance and unified historical posting in one transaction.
use super::{sqlite, writes};
use crate::{contracts::*, domain::legacy_import::LegacyImportPlan};
use rusqlite::{params, Connection, OptionalExtension, Transaction};

pub(crate) fn identity(c: &Connection) -> Result<Option<ImportedProfile>, String> {
    c.query_row("SELECT id,source_sha256,cutoff_date,synthetic_only FROM import_batches ORDER BY created_at LIMIT 1",[],|r|Ok(ImportedProfile{batch_id:r.get(0)?,source_sha256:r.get(1)?,cutoff_date:r.get(2)?,synthetic_only:r.get(3)?})).optional().map_err(sqlite::error)
}

pub(crate) fn populate(
    tx: &Transaction<'_>,
    plan: &LegacyImportPlan,
    batch: &str,
    synthetic_only: bool,
    summary: &str,
) -> Result<(), String> {
    let occupied: i64 = tx
        .query_row("SELECT count(*) FROM businesses", [], |r| r.get(0))
        .map_err(sqlite::error)?;
    if occupied != 0 {
        return Err("Legacy import requires a new empty profile".into());
    }
    let now = sqlite::timestamp();
    let business = Business {
        id: sqlite::id(),
        name: plan.business.name.clone(),
        address: plan.business.address.clone(),
        phone: plan.business.phone.clone(),
    };
    writes::save_business(tx, &business, &now)?;
    tx.execute("INSERT INTO import_batches(id,business_id,source_sha256,source_created_at,cutoff_date,synthetic_only,summary_json,created_at) VALUES(?1,?2,?3,?4,?5,?6,?7,?8)",params![batch,business.id,plan.source_sha256,plan.created_at,plan.cutoff,synthetic_only,summary,now]).map_err(sqlite::error)?;
    for p in &plan.parties {
        let party = Party {
            id: sqlite::id(),
            name: p.name.clone(),
            phone: p.phone.clone(),
            address: p.address.clone(),
            city: p.city.clone(),
            // Imported parties come from sales history: always customers.
            party_type: PartyType::Customer,
            outstanding_paise: p.opening_paise.clone(),
        };
        writes::insert_party(tx, &business.id, &party, &now)?;
        tx.execute("INSERT INTO legacy_source_links(batch_id,collection,source_id,target_id) VALUES(?1,'parties',?2,?3)",params![batch,p.source_id,party.id]).map_err(sqlite::error)?;
        let amount = crate::domain::money::paise(&p.opening_paise, "Independent opening")?;
        if amount > 0 {
            let id = sqlite::id();
            let refs = serde_json::to_string(&serde_json::json!({"party":p.source_id,"basis":"Owner-approved independent source openingBal; excludes all imported invoices"})).map_err(|_| "Cannot encode provenance")?;
            tx.execute("INSERT INTO opening_receivables(id,business_id,party_id,batch_id,cutoff_date,source_references,source) VALUES(?1,?2,?3,?4,?5,?6,'LEGACY')",params![id,business.id,party.id,batch,plan.cutoff,refs]).map_err(sqlite::error)?;
            tx.execute("INSERT INTO opening_versions(opening_id,revision,amount_paise,effective_date,reason,created_at) VALUES(?1,1,?2,?3,'Explicitly approved independent source debt; invoice debt excluded',?4)",params![id,amount,plan.cutoff,now]).map_err(sqlite::error)?;
            writes::append_audit(
                tx,
                writes::AuditEvent {
                    business_id: &business.id,
                    entity: "opening_receivable",
                    entity_id: &id,
                    action: "IMPORTED",
                    before: None,
                    after: &refs,
                },
            )?;
        }
    }
    for i in &plan.items {
        let item = Item {
            id: sqlite::id(),
            name: i.name.clone(),
            unit: i.unit.clone(),
            sale_rate_paise: i.rate_paise.clone(),
            qty_precision: i.qty_precision,
            brand: i.brand.clone(),
            packing: i.packing.clone(),
        };
        writes::insert_item(
            tx,
            &business.id,
            &item,
            crate::domain::money::paise(&i.rate_paise, "Imported selling rate")?,
            &now,
        )?;
        tx.execute("INSERT INTO legacy_source_links(batch_id,collection,source_id,target_id) VALUES(?1,'items',?2,?3)",params![batch,i.source_id,item.id]).map_err(sqlite::error)?;
    }
    for h in &plan.history {
        tx.execute("INSERT INTO legacy_archive(id,batch_id,collection,source_id,reference,business_date,party_name,status,total_paise,paid_paise,body_json) VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11)",params![sqlite::id(),batch,h.collection,h.source_id,h.reference,h.date,h.party_name,h.status,crate::domain::money::paise(&h.total_paise,"Historical total")?,crate::domain::money::paise(&h.paid_paise,"Historical paid")?,serde_json::to_string(&h.body).map_err(|_|"Cannot serialize historical record")?]).map_err(sqlite::error)?;
    }
    super::unified_legacy::post(tx, plan, batch, &business)?;
    // Only explicit UI layout values can become active settings. Provider keys,
    // remote URLs, PINs, legacy tax and stock settings have no destination.
    let density = plan
        .preferences
        .get("density")
        .and_then(serde_json::Value::as_str);
    let sales = plan
        .preferences
        .get("salesColumns")
        .and_then(serde_json::Value::as_str);
    let entry = plan
        .preferences
        .get("entryColumns")
        .and_then(serde_json::Value::as_str);
    let legacy_details = plan
        .preferences
        .get("showBrand")
        .and_then(serde_json::Value::as_bool)
        .is_some()
        || plan
            .preferences
            .get("showPacking")
            .and_then(serde_json::Value::as_bool)
            .is_some();
    if density.is_some() || sales.is_some() || entry.is_some() || legacy_details {
        super::finance::save_preferences(
            tx,
            &WorkspacePreferences {
                sales_column_widths: None,
                print_options: None,
                density: match density {
                    Some("COMPACT") => "COMPACT",
                    _ => "COMFORTABLE",
                }
                .into(),
                sales_columns: match sales {
                    Some("DETAILED") => "DETAILED",
                    _ => "STANDARD",
                }
                .into(),
                entry_columns: match entry {
                    Some("DETAILS") => "DETAILS",
                    None if plan
                        .preferences
                        .get("showBrand")
                        .and_then(serde_json::Value::as_bool)
                        == Some(true)
                        || plan
                            .preferences
                            .get("showPacking")
                            .and_then(serde_json::Value::as_bool)
                            == Some(true) =>
                    {
                        "DETAILS"
                    }
                    _ => "STANDARD",
                }
                .into(),
            },
        )?;
    }
    writes::append_audit(
        tx,
        writes::AuditEvent {
            business_id: &business.id,
            entity: "import_batch",
            entity_id: batch,
            action: "IMPORTED",
            before: None,
            after: summary,
        },
    )?;
    Ok(())
}
pub(crate) fn archive(
    c: &Connection,
    filter: &LegacyArchiveFilter,
) -> Result<LegacyArchivePage, String> {
    let condition="(?1 IS NULL OR collection=?1) AND (?2='' OR instr(lower(reference||' '||party_name||' '||source_id||' '||body_json),lower(?2))>0)";
    let total_rows = c
        .query_row(
            &format!("SELECT count(*) FROM legacy_archive WHERE {condition}"),
            params![filter.collection, filter.search],
            |r| r.get(0),
        )
        .map_err(sqlite::error)?;
    let mut s=c.prepare(&format!("SELECT id,batch_id,collection,source_id,reference,business_date,party_name,status,total_paise,paid_paise,body_json FROM legacy_archive WHERE {condition} ORDER BY business_date DESC,collection,source_id LIMIT ?3 OFFSET ?4")).map_err(sqlite::error)?;
    let rows = s
        .query_map(
            params![
                filter.collection,
                filter.search,
                filter.limit,
                filter.offset
            ],
            |r| {
                Ok(LegacyArchiveRecord {
                    id: r.get(0)?,
                    batch_id: r.get(1)?,
                    collection: r.get(2)?,
                    source_id: r.get(3)?,
                    reference: r.get(4)?,
                    date: r.get(5)?,
                    party_name: r.get(6)?,
                    status: r.get(7)?,
                    total_paise: r.get::<_, i64>(8)?.to_string(),
                    paid_paise: r.get::<_, i64>(9)?.to_string(),
                    body_json: r.get(10)?,
                })
            },
        )
        .map_err(sqlite::error)?
        .collect::<Result<Vec<_>, _>>()
        .map_err(sqlite::error)?;
    Ok(LegacyArchivePage { rows, total_rows })
}
pub(crate) fn cutoff(c: &Connection) -> Result<Option<String>, String> {
    c.query_row("SELECT max(cutoff_date) FROM import_batches", [], |r| {
        r.get(0)
    })
    .map_err(sqlite::error)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::domain::legacy_import::*;

    #[test]
    fn a_late_import_audit_failure_rolls_back_every_collection_and_retry_is_clean() {
        let mut c = sqlite::open(std::path::Path::new(":memory:")).unwrap();
        let plan = LegacyImportPlan {
            independent_openings_approved: true,
            source_sha256: "a".repeat(64),
            created_at: "2026-10-10T00:00:00Z".into(),
            cutoff: "2026-10-10".into(),
            business: LegacyBusiness {
                name: "Synthetic rollback business".into(),
                address: "".into(),
                phone: "".into(),
            },
            collection_counts: std::collections::BTreeMap::new(),
            source_total_paise: "2000000".into(),
            source_paid_paise: "0".into(),
            opening_total_paise: "2000000".into(),
            parties: vec![LegacyParty {
                source_id: "p1".into(),
                name: "Synthetic Party".into(),
                phone: "".into(),
                address: "".into(),
                city: "".into(),
                opening_paise: "2000000".into(),
            }],
            items: vec![LegacyItem {
                source_id: "i1".into(),
                name: "Synthetic Item".into(),
                unit: "Pcs".into(),
                rate_paise: "100".into(),
                qty_precision: 0,
                brand: "".into(),
                packing: "".into(),
            }],
            history: vec![LegacyHistory {
                collection: "invoices".into(),
                source_id: "s1".into(),
                reference: "OLD-1".into(),
                date: Some("2026-10-10".into()),
                party_source_id: Some("p1".into()),
                party_name: "Synthetic Party".into(),
                status: "active".into(),
                total_paise: "2000000".into(),
                paid_paise: "0".into(),
                body: serde_json::json!({"id":"s1"}),
            }],
            warnings: vec![],
            errors: vec![],
            preferences: serde_json::json!({}),
            party_mappings: std::collections::BTreeMap::new(),
            party_resolutions: vec![],
            unified_invoices: vec![],
        };
        c.execute_batch("CREATE TEMP TRIGGER reject_import_audit BEFORE INSERT ON audit_events WHEN NEW.entity_type='import_batch' BEGIN SELECT RAISE(ABORT,'Synthetic late import failure'); END;").unwrap();
        {
            let tx = c.transaction().unwrap();
            assert!(populate(&tx, &plan, "batch1", true, "{}").is_err());
        }
        for table in [
            "businesses",
            "parties",
            "items",
            "import_batches",
            "legacy_source_links",
            "legacy_archive",
            "opening_receivables",
            "opening_versions",
            "audit_events",
            "invoice_series",
            "invoices",
            "payments",
        ] {
            assert_eq!(
                c.query_row(&format!("SELECT count(*) FROM {table}"), [], |r| r
                    .get::<_, i64>(0))
                    .unwrap(),
                0,
                "{table} survived rollback"
            );
        }
        c.execute_batch("DROP TRIGGER reject_import_audit;")
            .unwrap();
        let tx = c.transaction().unwrap();
        populate(&tx, &plan, "batch1", true, "{}").unwrap();
        tx.commit().unwrap();
        assert_eq!(
            c.query_row("SELECT count(*) FROM import_batches", [], |r| r
                .get::<_, i64>(0))
                .unwrap(),
            1
        );
        assert_eq!(
            c.query_row("SELECT amount_paise FROM opening_versions", [], |r| r
                .get::<_, i64>(0))
                .unwrap(),
            2_000_000
        );
        sqlite::validate_database_version(&c, sqlite::SCHEMA_VERSION).unwrap();
    }
}
