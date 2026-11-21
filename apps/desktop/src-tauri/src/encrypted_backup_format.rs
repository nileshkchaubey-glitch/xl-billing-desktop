//! The plaintext payload inside a version 1 encrypted backup.
use crate::{
    application::backups::BackupManifest,
    backup_crypto::{self, MAX_PLAINTEXT},
};

pub fn package_snapshot(manifest: &BackupManifest, bytes: &[u8]) -> Result<Vec<u8>, String> {
    if manifest.database_bytes != bytes.len() as u64
        || manifest.database_sha256 != backup_crypto::sha256(bytes)
    {
        return Err("Verified SQLite snapshot changed before encryption".into());
    }
    let meta = serde_json::to_vec(manifest).map_err(|_| "Could not package verified manifest")?;
    let size = u32::try_from(meta.len()).map_err(|_| "Backup manifest too large")?;
    if meta.len() + bytes.len() + 4 > MAX_PLAINTEXT {
        return Err("Verified database exceeds 128 MiB encrypted backup limit".into());
    }
    let mut out = Vec::with_capacity(meta.len() + bytes.len() + 4);
    out.extend_from_slice(&size.to_le_bytes());
    out.extend_from_slice(&meta);
    out.extend_from_slice(bytes);
    Ok(out)
}
pub fn unpack_snapshot(plain: &[u8]) -> Result<(BackupManifest, Vec<u8>), String> {
    if plain.len() < 4 {
        return Err("Encrypted backup content is incomplete".into());
    }
    let mlen = u32::from_le_bytes(plain[..4].try_into().unwrap()) as usize;
    if mlen > 16 * 1024 || mlen > plain.len() - 4 {
        return Err("Encrypted backup manifest length invalid".into());
    }
    let manifest: BackupManifest = serde_json::from_slice(&plain[4..4 + mlen])
        .map_err(|_| "Encrypted backup manifest invalid")?;
    let database = plain[4 + mlen..].to_vec();
    if manifest.database_bytes != database.len() as u64
        || manifest.database_sha256 != backup_crypto::sha256(&database)
    {
        return Err("Decrypted backup checksum mismatch".into());
    }
    Ok((manifest, database))
}
#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ciphertext_packaging_rejects_changed_sqlite_and_supports_recovery() {
        let db = b"SQLite synthetic data - not a customer database";
        let m = BackupManifest {
            format_version: 1,
            schema_version: 7,
            created_at: "synthetic".into(),
            database_sha256: backup_crypto::sha256(db),
            database_bytes: db.len() as u64,
        };
        let packaged = package_snapshot(&m, db).unwrap();
        let encrypted =
            backup_crypto::encrypt(&packaged, "Synthetic passphrase for recovery").unwrap();
        let decoded =
            backup_crypto::decrypt(&encrypted, "Synthetic passphrase for recovery").unwrap();
        let (verified, restored) = unpack_snapshot(&decoded).unwrap();
        assert_eq!(verified.database_sha256, m.database_sha256);
        assert_eq!(restored, db);
        assert!(package_snapshot(&m, b"tampered").is_err());
        assert!(unpack_snapshot(b"bad").is_err());
    }
}
