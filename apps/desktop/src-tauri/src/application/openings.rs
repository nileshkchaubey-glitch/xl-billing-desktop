//! Audited opening corrections never edit source history or issued Sales.
use super::{
    dto::*,
    invoices::party_outstanding,
    support::{audit, json, required_business, text},
    Backend,
};
use crate::{
    domain::money,
    infrastructure::{openings, sqlite},
};
use rusqlite::TransactionBehavior;

impl Backend {
    pub fn list_opening_receivables(
        &self,
        party_id: Option<String>,
    ) -> Result<Vec<OpeningReceivable>, String> {
        let mut c = self.connection()?;
        let tx = c.transaction().map_err(sqlite::error)?;
        let business = required_business(&tx)?;
        openings::ids(&tx, &business.id, party_id.as_deref())?
            .into_iter()
            .map(|id| openings::load(&tx, &id))
            .collect()
    }
    pub fn correct_opening_receivable(
        &self,
        mut input: OpeningCorrectionInput,
    ) -> Result<OpeningReceivable, String> {
        text(&input.idempotency_key, "Request key", 128, true)?;
        input.reason = text(&input.reason, "Correction reason", 1000, true)?;
        input.amount_paise =
            money::paise(&input.amount_paise, "Corrected opening amount")?.to_string();
        if input.expected_revision < 1 || input.expected_revision == i64::MAX {
            return Err("Invalid expected opening revision".into());
        }
        let hash = sqlite::checksum(json(&input)?.as_bytes());
        let mut c = self.connection()?;
        let tx = c
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(sqlite::error)?;
        if let Some((old, snapshot)) = openings::replay(&tx, &input.idempotency_key)? {
            if old != hash {
                return Err("Opening correction request key was used for different data".into());
            }
            return serde_json::from_str(&snapshot)
                .map_err(|_| "Stored opening correction is unreadable".into());
        }
        let business = required_business(&tx)?;
        let before = openings::load(&tx, &input.id)?;
        if before.revision != input.expected_revision {
            return Err("Opening receivable changed. Reload before correcting it.".into());
        }
        let today = chrono::Utc::now()
            .with_timezone(
                &chrono::FixedOffset::east_opt(19_800).ok_or("Invalid business timezone")?,
            )
            .format("%Y-%m-%d")
            .to_string();
        if today < before.cutoff_date
            || openings::latest_payment_date(&tx, &input.id)?.is_some_and(|date| date > today)
        {
            return Err(
                "Opening correction cannot precede its cutoff or an allocated payment date".into(),
            );
        }
        let amount = money::paise(&input.amount_paise, "Corrected opening")?;
        let paid = money::paise(&before.paid_paise, "Opening paid")?;
        if amount < paid {
            return Err("Corrected opening amount cannot be below active allocated payments. Reverse the eligible receipts first.".into());
        }
        let outstanding = party_outstanding(&tx, &before.party_id)?;
        i128::from(outstanding)
            .checked_sub(i128::from(money::paise(&before.amount_paise, "Opening")?))
            .and_then(|n| n.checked_add(i128::from(amount)))
            .and_then(|n| i64::try_from(n).ok())
            .ok_or("Correction would exceed Party outstanding money limit")?;
        openings::append_version(&tx, &input, &today)?;
        let after = openings::load(&tx, &input.id)?;
        audit(
            &tx,
            &business.id,
            "opening_receivable",
            &input.id,
            "CORRECTED",
            Some(json(&before)?),
            &serde_json::json!({"opening":after,"reason":input.reason}),
        )?;
        openings::record_operation(&tx, &input, &hash, &json(&after)?)?;
        tx.commit().map_err(sqlite::error)?;
        Ok(after)
    }
}
