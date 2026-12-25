//! Read services preserve a consistent bootstrap snapshot and check stored
//! financial/health invariants before exposing data through the unchanged DTOs.

use super::{dto::*, invoices::party_outstanding, Backend};
use crate::infrastructure::{queries, sqlite};
use rusqlite::TransactionBehavior;
use std::collections::HashSet;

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
            .map(invoice_summary)
            .collect::<Result<Vec<_>, _>>()?;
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

    /// Due total of the Parties shown in the Party list (#87). The Due of each
    /// Party is the same `party_outstanding` that its row shows.
    pub fn party_due_total(&self, party_ids: &[String]) -> Result<PartyDueTotal, String> {
        let mut guard = self.connection()?;
        let transaction = guard
            .transaction_with_behavior(TransactionBehavior::Deferred)
            .map_err(sqlite::error)?;
        // Taking each id out also stops a Party from being counted twice.
        let mut active: HashSet<String> = queries::active_parties(&transaction)?
            .into_iter()
            .map(|party| party.id)
            .collect();
        let mut due = 0_i64;
        for id in party_ids {
            if !active.remove(id) {
                return Err("The Party list has changed. Close the app and open it again.".into());
            }
            due = due
                .checked_add(party_outstanding(&transaction, id)?)
                .ok_or("Due total is too big to show. Search for fewer Parties.")?;
        }
        transaction.commit().map_err(sqlite::error)?;
        Ok(PartyDueTotal {
            party_count: party_ids.len(),
            due_paise: due.to_string(),
        })
    }

    pub fn last_rate(&self, party_id: &str, item_id: &str) -> Result<Option<String>, String> {
        let connection = self.connection()?;
        let rate = queries::last_rate(&connection, party_id, item_id)?;
        Ok(rate.map(|rate| rate.to_string()))
    }

    pub fn party_invoice_history(&self, party_id: &str) -> Result<PartyInvoiceHistory, String> {
        let mut connection = self.connection()?;
        let transaction = connection
            .transaction_with_behavior(TransactionBehavior::Deferred)
            .map_err(sqlite::error)?;
        let invoices = queries::party_invoice_summaries(&transaction, party_id)?
            .into_iter()
            .map(invoice_summary)
            .collect::<Result<Vec<_>, _>>()?;
        let latest_eligible_invoice_id = queries::latest_eligible_invoice(&transaction, party_id)?;
        transaction.commit().map_err(sqlite::error)?;
        Ok(PartyInvoiceHistory {
            invoices,
            latest_eligible_invoice_id,
        })
    }

    pub fn item_rate_history(
        &self,
        party_id: &str,
        item_id: &str,
    ) -> Result<Vec<ItemRateHistory>, String> {
        let connection = self.connection()?;
        queries::item_rate_history(&connection, party_id, item_id, 5)
    }

    pub fn item_sales_trace(
        &self,
        filter: ItemSalesTraceFilter,
    ) -> Result<ItemSalesTracePage, String> {
        if !(1..=100).contains(&filter.limit) || filter.offset < 0 {
            return Err("Sales trace requires a limit of 1–100 and a non-negative offset".into());
        }
        if let Some(search) = &filter.search {
            for name in [&search.item_name, &search.party_name]
                .into_iter()
                .flatten()
            {
                if name.chars().count() > 160 {
                    return Err("Item and Party searches accept up to 160 characters".into());
                }
            }
            for (value, field) in [
                (&search.from_date, "From date"),
                (&search.to_date, "To date"),
            ] {
                if let Some(value) = value {
                    crate::domain::numbering::date(value, field)?;
                }
            }
            if let (Some(from), Some(to)) = (&search.from_date, &search.to_date) {
                if from > to {
                    return Err("From date must be on or before To date".into());
                }
            }
        }
        let connection = self.connection()?;
        let business = queries::business(&connection)?.ok_or("Business is not configured")?;
        let mut rows = queries::item_sales_trace(&connection, &business.id, &filter)?;
        let has_more = rows.len() > filter.limit as usize;
        rows.truncate(filter.limit as usize);
        Ok(ItemSalesTracePage { rows, has_more })
    }

    pub fn health(&self) -> Result<Health, String> {
        let connection = self.connection()?;
        let queries::DatabaseHealth {
            integrity,
            foreign_key_violations,
            schema_version,
            invalid_payments,
            stock_mismatches,
            cost_mismatches,
        } = queries::health(&connection)?;
        if integrity != "ok"
            || foreign_key_violations != 0
            || invalid_payments != 0
            || stock_mismatches != 0
            || cost_mismatches != 0
        {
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

// Shared by bootstrap and entry history: the same checked allocation/adjustment balance.
fn invoice_summary(stored: queries::StoredInvoiceSummary) -> Result<InvoiceSummary, String> {
    let balance = if stored.status == "CANCELLED" && (stored.imported || stored.received == 0) {
        0
    } else {
        stored
            .total
            .checked_sub(stored.received)
            .and_then(|n| n.checked_sub(stored.adjusted))
            .filter(|n| *n >= 0)
            .ok_or("Stored invoice payment invariant failed. Stop and use the recovery guide.")?
    };
    Ok(InvoiceSummary {
        imported: stored.imported,
        id: stored.id,
        invoice_number: stored.invoice_number,
        invoice_date: stored.invoice_date,
        due_date: stored.due_date,
        party_name: stored.party_name,
        status: stored.status,
        total_paise: stored.total.to_string(),
        received_paise: stored.received.to_string(),
        balance_paise: balance.to_string(),
    })
}
