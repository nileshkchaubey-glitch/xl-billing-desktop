//! B1: independent receipts only. No restore, purge or Sales mutation.
use super::{
    dto::*,
    payments::{filter_valid, load_payment, reverse_payment_in},
    support::{audit, json, required_business, text},
    Backend,
};
use crate::infrastructure::{recycle_bin, sqlite};
use rusqlite::TransactionBehavior;

impl Backend {
    pub fn move_payment_to_bin(
        &self,
        mut input: MovePaymentToBinInput,
    ) -> Result<RecycleBinEntry, String> {
        text(&input.idempotency_key, "Request key", 128, true)?;
        input.reason = text(&input.reason, "Move to Recycle Bin reason", 1000, true)?;
        // Separate intent domain: a direct Reverse retry can never become trash.
        let hash = sqlite::checksum(json(&("MOVED_TO_BIN", &input))?.as_bytes());
        let mut c = self.connection()?;
        let tx = c
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(sqlite::error)?;
        let business = required_business(&tx)?;
        if let Some((id, previous_hash)) =
            recycle_bin::request(&tx, &business.id, &input.idempotency_key)?
        {
            if previous_hash != hash {
                return Err("Recycle Bin idempotency key already used for different data".into());
            }
            return recycle_bin::entry(&tx, &business.id, &id);
        }
        recycle_bin::require_payment_business(&tx, &business.id, &input.payment_id)?;
        let before = load_payment(&tx, &input.payment_id)?;
        if before.idempotency_key.starts_with("legacy:") {
            return Err("Legacy source receipts cannot be moved to Recycle Bin".into());
        }
        let after = reverse_payment_in(
            &tx,
            &ReversePaymentInput {
                payment_id: input.payment_id,
                idempotency_key: input.idempotency_key.clone(),
                reason: input.reason.clone(),
            },
            &hash,
        )?;
        let id = sqlite::id();
        recycle_bin::insert(
            &tx,
            recycle_bin::NewEntry {
                id: &id,
                business: &business.id,
                key: &input.idempotency_key,
                hash: &hash,
                reason: &input.reason,
                before: &before,
                after: &after,
            },
        )?;
        let entry = recycle_bin::entry(&tx, &business.id, &id)?;
        audit(
            &tx,
            &business.id,
            "payment",
            &after.id,
            "MOVED_TO_BIN",
            Some(json(&before)?),
            &serde_json::json!({"receipt":after,"entry":entry,"reason":input.reason,"actor":"local-owner","source":"desktop"}),
        )?;
        tx.commit().map_err(sqlite::error)?;
        Ok(entry)
    }

    pub fn list_recycle_bin_entries(
        &self,
        filter: ListFilter,
    ) -> Result<Vec<RecycleBinEntry>, String> {
        filter_valid(&filter)?;
        let mut c = self.connection()?;
        let tx = c.transaction().map_err(sqlite::error)?;
        let business = required_business(&tx)?;
        recycle_bin::list(&tx, &business.id, &filter)
    }
}
