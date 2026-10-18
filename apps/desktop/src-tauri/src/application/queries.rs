//! Read services preserve a consistent bootstrap snapshot and check stored
//! financial/health invariants before exposing data through the unchanged DTOs.

use super::{dto::*, invoices::party_outstanding, Backend};
use crate::infrastructure::{queries, sqlite};
use rusqlite::TransactionBehavior;

impl Backend {
    pub fn bootstrap(&self) -> Result<Bootstrap, String> {
        let mut guard = self.connection()?;
        let transaction = guard
            .transaction_with_behavior(TransactionBehavior::Deferred)
            .map_err(sqlite::error)?;
        let connection = &transaction;
        let business = queries::business(connection)?;
        let mut parties = queries::active_parties(connection)?;
        for party in &mut parties {
            party.outstanding_paise = party_outstanding(connection, &party.id)?.to_string();
        }
        let items = queries::active_items(connection)?;
        let invoices = queries::invoice_summaries(connection)?
            .into_iter()
            .map(|stored| InvoiceSummary {
                imported: stored.imported,
                id: stored.id,
                invoice_number: stored.invoice_number,
                invoice_date: stored.invoice_date,
                party_name: stored.party_name,
                total_paise: stored.total.to_string(),
                received_paise: stored.received.to_string(),
                balance_paise: if stored.status == "CANCELLED"
                    && (stored.imported || stored.received == 0)
                {
                    "0".into()
                } else {
                    stored
                        .total
                        .checked_sub(stored.received)
                        .and_then(|n| n.checked_sub(stored.adjusted))
                        .unwrap_or(-1)
                        .to_string()
                },
                status: stored.status,
            })
            .collect::<Vec<_>>();
        if invoices
            .iter()
            .any(|invoice| invoice.balance_paise.starts_with('-'))
        {
            return Err(
                "Stored invoice payment invariant failed. Stop and use the recovery guide.".into(),
            );
        }
        let draft_json = queries::working_draft(connection)?;
        let draft = draft_json
            .map(|json| {
                serde_json::from_str(&json).map_err(|_| {
                    "Saved draft is unreadable; saved invoices are unaffected".to_string()
                })
            })
            .transpose()?;
        let result = Bootstrap {
            imported_profile: crate::infrastructure::legacy::identity(connection)?,
            business,
            parties,
            items,
            invoices,
            draft,
        };
        transaction.commit().map_err(sqlite::error)?;
        Ok(result)
    }

    pub fn last_rate(&self, party_id: &str, item_id: &str) -> Result<Option<String>, String> {
        let connection = self.connection()?;
        let rate = queries::last_rate(&connection, party_id, item_id)?;
        Ok(rate.map(|rate| rate.to_string()))
    }

    pub fn health(&self) -> Result<Health, String> {
        let connection = self.connection()?;
        let queries::DatabaseHealth {
            integrity,
            foreign_key_violations,
            schema_version,
            invalid_payments,
        } = queries::health(&connection)?;
        if integrity != "ok" || foreign_key_violations != 0 || invalid_payments != 0 {
            return Err(
                "Database health checks failed; stop billing and use the recovery guide".into(),
            );
        }
        Ok(Health {
            integrity,
            foreign_key_violations,
            schema_version,
            database_path: self.database_path.clone(),
            startup_backup_status: self
                .startup_backup_status
                .lock()
                .map_err(|_| "Automatic backup status is unavailable; restart the app".to_string())?
                .clone(),
        })
    }
}
