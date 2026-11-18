# Encrypted manual Google Drive backup

Use [Google Drive Connection](GOOGLE_DRIVE_CONNECTION.md) and [backup and restore](BACKUP_AND_RESTORE.md) for setup and recovery. [Issue #15](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/15) tracks profile/account binding. Live Google account use and customer upload require approval and independent verification.

## Owner workflow

1. Verify the selected Google identity. Enter and confirm a unique passphrase of at least 14 Unicode characters. Store it securely outside Google. Losing it prevents recovery.
2. Explicitly authorize transfer of the active profile. Rust verifies a new isolated SQLite snapshot and uploads only encrypted bytes. The native service keeps credentials and passphrase outside React persistence, logs, SQLite and Drive.
3. A successful resumable upload has matching downloaded SHA-256 and length plus verified remote file identity. Interrupted attempts can leave incomplete or duplicate items. Retention and retry are manual.
4. Preserve local independent backups. Download the encrypted archive separately. Windows builds with the `manual-drive-backup` or `test-support` feature can decrypt a selected local archive into isolated recovery.

## Portable v1 recovery envelope

`.xlbenc` contains 8 bytes `XLBKENC1`, 16 random salt bytes, 12 random nonce bytes, 16 AES-256-GCM tag bytes and ciphertext. PBKDF2-HMAC-SHA-256 uses 350,000 iterations. Plaintext is a 4-byte little-endian manifest length, UTF-8 JSON manifest and verified SQLite bytes, with a 128 MiB total cap. Validate authenticated decryption, database byte count and SHA-256. Keep v1 compatible.

## Limits, residual risks and acceptance

Use synthetic fixtures offline. Real OAuth, upload/download, recovery, account switching, quota/error behavior and Windows acceptance are separate gates. [Drive upload documentation](https://developers.google.com/workspace/drive/api/guides/manage-uploads).
