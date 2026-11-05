//! Atomic per-type financial posting and explicit immutable trash intent.
use super::{
    dto::*,
    invoices::load_invoice,
    payments::{filter_valid, load_payment, reverse_payment_in},
    revisions::cancel_invoice_in,
    support::{audit, json, required_business, text},
    Backend,
};
use crate::infrastructure::{recycle_bin, sqlite};
use rusqlite::TransactionBehavior;

impl Backend {
    pub fn move_invoice_to_bin(
        &self,
        mut input: MoveInvoiceToBinInput,
    ) -> Result<RecycleBinEntry, String> {
        text(&input.idempotency_key, "Request key", 128, true)?;
        input.reason = text(&input.reason, "Move to Recycle Bin reason", 1000, true)?;
        let hash = sqlite::checksum(json(&("MOVE_INVOICE_TO_BIN", &input))?.as_bytes());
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
        recycle_bin::require_invoice_business(&tx, &business.id, &input.invoice_id)?;
        if load_invoice(&tx, &input.invoice_id)?.total_paise == "0" {
            return Err("Zero-total Sales cannot currently be moved to Recycle Bin; awaiting reviewed support.".into());
        }
        let (before, after) = cancel_invoice_in(
            &tx,
            &CancelInvoiceInput {
                invoice_id: input.invoice_id,
                expected_revision: input.expected_revision,
                idempotency_key: input.idempotency_key.clone(),
                reason: input.reason.clone(),
            },
            &hash,
        )?;
        let id = sqlite::id();
        recycle_bin::insert_invoice(
            &tx,
            &id,
            &input.idempotency_key,
            &hash,
            &input.reason,
            &before,
        )?;
        let entry = recycle_bin::entry(&tx, &business.id, &id)?;
        audit(
            &tx,
            &business.id,
            "invoice",
            &after.id,
            "MOVED_TO_BIN",
            Some(json(&before)?),
            &serde_json::json!({"invoice":after,"entry":entry,"reason":input.reason,"actor":"local-owner","source":"desktop"}),
        )?;
        tx.commit().map_err(sqlite::error)?;
        Ok(entry)
    }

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
        filter: impl Into<RecycleBinFilter>,
    ) -> Result<Vec<RecycleBinEntry>, String> {
        let mut filter = filter.into();
        filter_valid(&ListFilter::from(&filter))?;
        filter.search = filter
            .search
            .as_deref()
            .map(|value| text(value, "Recycle Bin search", 1000, false))
            .transpose()?;
        let mut c = self.connection()?;
        let tx = c.transaction().map_err(sqlite::error)?;
        let business = required_business(&tx)?;
        recycle_bin::list(&tx, &business.id, &filter)
    }
}
