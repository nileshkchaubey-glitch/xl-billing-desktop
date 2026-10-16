//! Recoverable editor drafts are separate from issued records. Late draft saves
//! cannot resurrect a finalized request; invoice issue clears only its own draft.

use super::{
    dto::InvoiceInput,
    support::{json, required_business},
    Backend,
};
use crate::infrastructure::{queries, sqlite, writes};
use rusqlite::TransactionBehavior;

impl Backend {
    pub fn save_draft(&self, input: InvoiceInput) -> Result<(), String> {
        if input.idempotency_key.is_empty() || input.idempotency_key.len() > 128 {
            return Err("Draft requires a request key of 1–128 bytes".into());
        }
        let draft = json(&input)?;
        if draft.len() > 1_000_000 {
            return Err("Draft is too large".into());
        }
        let mut connection = self.connection()?;
        let transaction = connection
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(sqlite::error)?;
        let business = required_business(&transaction)?;
        let already_saved = queries::invoice_exists(&transaction, &input.idempotency_key)?;
        if !already_saved {
            writes::save_draft(&transaction, &business.id, &input.idempotency_key, &draft)?;
        }
        transaction.commit().map_err(sqlite::error)?;
        Ok(())
    }

    pub fn clear_draft(&self) -> Result<(), String> {
        let connection = self.connection()?;
        writes::clear_draft(&connection)?;
        Ok(())
    }
}
