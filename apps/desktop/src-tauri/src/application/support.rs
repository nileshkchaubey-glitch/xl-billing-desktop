//! Shared input and audit policy; no SQL or independently committed writes.

use super::dto::Business;
use crate::infrastructure::{queries, writes};
use rusqlite::{Connection, Transaction};
use serde::Serialize;

pub(super) fn text(value: &str, field: &str, max: usize, required: bool) -> Result<String, String> {
    let value = value.trim();
    if (required && value.is_empty()) || value.chars().count() > max || value.contains('\0') {
        return Err(format!(
            "{field} must be {}–{max} characters and contain no null characters",
            if required { 1 } else { 0 }
        ));
    }
    Ok(value.into())
}

pub(super) fn json(value: &impl Serialize) -> Result<String, String> {
    serde_json::to_string(value).map_err(|_| "Unable to serialize billing data".into())
}

pub(super) fn required_business(connection: &Connection) -> Result<Business, String> {
    queries::business(connection)?.ok_or_else(|| "Complete Business setup before billing".into())
}

pub(super) fn audit(
    transaction: &Transaction<'_>,
    business_id: &str,
    entity: &str,
    entity_id: &str,
    action: &str,
    before: Option<String>,
    after: &impl Serialize,
) -> Result<(), String> {
    writes::append_audit(
        transaction,
        writes::AuditEvent {
            business_id,
            entity,
            entity_id,
            action,
            before,
            after: &json(after)?,
        },
    )
}
