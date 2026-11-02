# C03 — Encrypted Manual Google Drive Backup

**Status:** Source implementation of the user-approved manual upload workflow; Google Cloud OAuth client provisioning and real Drive API upload/download confirmation are NOT yet performed. This document is the recovery and safety contract.

## Owner workflow

1. Open Settings → Google Drive Connection. Connect to an owner-controlled Google account using Google Desktop OAuth (C01). Login is optional; billing works offline. `drive.file` is the only requested Drive permission.
2. Settings → Encrypted Google Drive Backup displays the connected identity, without performing an upload. Choose a **long, unique recovery passphrase** (minimum 14 Unicode characters; long random words recommended). Keep the passphrase **outside the Google account** in a trusted secure record. Neither Google nor XL Billing stores that passphrase. Losing it permanently prevents decryption.
3. Enter and confirm the passphrase, affirm you have saved it and approve transfer of the **current active business database** to that Google account, then press **Backup to Google Drive**. This is always manual; the app does not silently send invoices/customer data to Google. A personal/customer file must be authorized by its owner before use.
4. Rust confirms the selected Google identity online and refreshes access within its native credential lock (no token returned to React); invokes existing SQLite consistent snapshot/manifest/verification service to make a **new isolated private temporary copy**, never uploads the live SQLite/WAL file. Checks SHA-256 and exact byte count before packaging.
5. The native Windows CNG encryption adapter derives a unique 256-bit AES key using PBKDF2-HMAC-SHA-256, a fresh random 16-byte salt and **350,000 iterations**; encrypts with AES-256-GCM, a fresh random 12-byte nonce and 16-byte authentication tag. The encrypted file name contains a date and random UUID, never a business or customer name. No plaintext backup data is uploaded. Temp snapshot is deleted **only from the private folder created by the current C03 attempt** (the real SQLite database, owner-local backups and old Drive files remain intact).
6. The Google Drive v3 API starts a resumable encrypted upload, sends the ciphertext via HTTPS, and retrieves the uploaded encrypted file bytes to compare **SHA-256 and length** with the local encrypted package. It also verifies remote file identity/name/type/size. Success is shown only if those checks pass. A network error/partial upload/failed verification is **not** reported as a completed backup and may leave a remote incomplete/duplicate item; retry is manually controlled. No automatic retention or deletion.
7. UI success shows Google account, generated encrypted file name and SHA-256. Preserve a copy of your recovery passphrase and continue local/USB backups.

## Portable v1 recovery envelope

Each binary `.xlbenc` file is:

- 8 bytes ASCII `XLBKENC1`.
- 16 bytes cryptographically random PBKDF2 salt.
- 12 bytes cryptographically random AES-GCM nonce.
- 16 bytes GCM authentication tag.
- Remaining bytes are AES-GCM ciphertext, whose plaintext consists of 4-byte little-endian manifest length, UTF-8 JSON `BackupManifest` (including database SHA-256 and bytes), then the exact verified SQLite file bytes.

The native `drive_crypto::decrypt` and `drive_backup::unpack_snapshot` functions verify authenticated decryption, original database SHA-256 and length on synthetic fixtures. The encrypted file **can be downloaded from Drive**, but **there is no customer-facing cloud Restore/Decrypt UI in C03**. Full recovery must be designed and owner-approved separately, and must always use isolated restore, never overwrite an existing customer database. Never alter v1 envelope or PBKDF2 iteration count without maintaining backward compatibility and recovery tests.

## Limits, residual risks and acceptance

- **128 MiB maximum plaintext package** in this version to bound Windows memory and HTTP transfers. Larger databases must use existing local/USB backup; future chunked encryption/upload support requires a separate feature.
- Manual upload may use Google account storage quota, project API quotas and Google's policies; the owner must supply a valid Google Cloud Desktop OAuth Client ID and enable Drive API before live customer setup.
- Error messages exclude bearer/refresh tokens, passphrases and customer content. The recovery passphrase is never written to SQLite, Windows Credential Manager, logs, Git or Drive.
- Tests use synthetic disposable SQLite only. No real Google account, Drive file or owner database has been read, uploaded, connected, restored or deleted during implementation.
- Required release acceptance: separate owner authorization for isolated Google sandbox account, live HTTPS resumable upload, downloaded ciphertext integrity, offline/error recovery, password loss/recovery instructions, Windows Credential Manager/account switching, UI/DPI scaling, and physical installer acceptance.
- No installer or cleanup until owner authorizes the final release gate after all selected source feature tasks are documented.

## Official provider documentation

- https://developers.google.com/workspace/drive/api/guides/manage-uploads
- https://developers.google.com/workspace/drive/api/reference/rest/v3/files/create
- https://developers.google.com/workspace/drive/api/reference/rest/v3/files/get
- https://developers.google.com/workspace/drive/api/guides/api-specific-auth
