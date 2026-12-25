//! Item cost checks (#242, migration 0017). Read only.
use super::sqlite;
use rusqlite::Connection;

/// Purchase bills whose line costs do not add up, and sale line costs without their bill
/// line. The current revision is compared with `invoice_lines`, an older one with its saved
/// snapshot. Never repairs anything.
pub(crate) fn mismatches(c: &Connection) -> Result<i64, String> {
    c.query_row(
        "SELECT
          (SELECT count(*) FROM (SELECT count(*) AS n,count(l.cost_paise) AS known,sum(l.cost_paise) AS exact,b.subtotal_paise-b.discount_paise+b.other_charges_paise AS want
             FROM purchase_lines l JOIN purchase_bills b ON b.id=l.purchase_id GROUP BY b.id) WHERE known!=0 AND (known!=n OR exact!=want))
        + (SELECT count(*) FROM sale_line_costs c JOIN invoices i ON i.id=c.invoice_id WHERE i.business_id!=c.business_id OR CASE
             WHEN i.revision=c.invoice_revision THEN NOT EXISTS(SELECT 1 FROM invoice_lines l WHERE l.invoice_id=c.invoice_id AND l.position=c.position AND l.item_id=c.item_id)
             ELSE NOT EXISTS(SELECT 1 FROM invoice_revisions r WHERE r.invoice_id=c.invoice_id AND r.revision=c.invoice_revision AND json_extract(r.snapshot_json,'$.lines['||c.position||'].itemId')=c.item_id) END)",
        [],
        |r| r.get(0),
    )
    .map_err(sqlite::error)
}

/// Backup verify and restore: a copy with broken item costs is refused.
pub(crate) fn verify(c: &Connection) -> Result<(), String> {
    if mismatches(c)? != 0 {
        return Err("Item cost check failed: saved costs do not match their bills. Stop and use the recovery guide.".into());
    }
    Ok(())
}
