# C01/C03 isolated Google Drive acceptance gate — 23 October 2026

## Actual result

**LIVE GOOGLE OAUTH / UPLOAD / DOWNLOAD: BLOCKED, NOT EXECUTED.** At this check, the Dell integration workspace was clean on `feature/f02-f04-integration` at `7eb09086832f63fc56d14f803cac7ec690f8dee3`. No Desktop OAuth Client ID is supplied in the running development environment and no owner-designated sandbox Google account/consent is available to this task. The owner approved **synthetic-only** Google verification, not access to a real or unknown account. Therefore no OAuth consent was initiated, no Drive content was queried, created or removed, and no genuine business SQLite database or customer backup was accessed. Do **not** treat a connected ChatGPT Google Drive account (if present) as the XL Billing desktop OAuth sandbox; it would exercise a different OAuth application and potentially the wrong files.

## What was verified on Dell

- Current public Drive API endpoint `https://www.googleapis.com/drive/v3/about?fields=user` responded HTTP **401 without authorization**; the server is reachable, but this **does not verify authentication, app scope, upload or download**.
- Windows native Rust `cargo check --features desktop --offline`: PASS.
- Existing C01 OAuth tests `google_drive_auth::tests`: **4/4 PASS** (Desktop PKCE/S256 scope, callback origin/state, never exposing tokens in status, bad client rejection).
- Existing C03 crypto `drive_crypto::tests`: **2/2 PASS** (AES-GCM roundtrip, wrong passphrase, ciphertext tamper).
- C03 `drive_backup::tests`: **6/6 PASS** on synthetic fixtures, including **new transport-injected full Google protocol roundtrip** (resumable POST → PUT of encrypted bytes → GET media → metadata GET), download SHA-256 and file ID, refusal on tampered remote ciphertext and untrusted resumable session host, plus disposable real SQLite snapshot manifest/recovery cleanup.
- Rust bridge `cargo check --features test-support --bin billing-bridge --offline`: PASS. Rustfmt and `git diff --check`: PASS.
- No slow WebDriver/E2E; no installer; no GitHub push or merge; no cloud customer access.
- These are **offline scripted provider responses** for C03 (plus an unauthenticated 401 reachability probe). They do not exercise the production WinHTTP request against authenticated Google endpoints, Google Cloud consent restrictions, Google quotas, remote revocation, or real Drive metadata behavior.

## Owner-only prerequisites for a real SANDBOX acceptance

1. In an owner-controlled **test** Google Cloud project, enable the Google Drive API. Configure **Google Auth platform → Branding/Audience**, using an External Testing app if appropriate. Add **only the designated synthetic Google test account** to allowed Test Users.
2. Under **Google Auth platform → Clients → Create Client → Desktop app**, create a Desktop OAuth Client ID. The intended API scope is `https://www.googleapis.com/auth/drive.file`. Use the Windows **system browser + random loopback port + PKCE** implemented in C01, not a Web or Android client.
3. Configure the **non-secret Desktop Client ID** for the XL Billing _development_ app on Dell (runtime Settings can accept the ID; if Google also issued a client secret, configure it locally and **never paste it into ChatGPT, Git or screenshots**). Do not authorize a customer or personal production Google account for this test.
4. Under an isolated **disposable synthetic SQLite profile** (never owner data), connect only the sandbox Google account through Settings. Explicitly approve consent in the system browser, verify displayed account address, then create a **unique synthetic recovery passphrase** stored safely outside Google Drive. Press Backup only for that profile.
5. Record the returned file ID and SHA-256, verify that the encrypted `.xlbenc` bytes fetched from Drive match, download a second independent copy, decrypt offline with the test passphrase, verify SQLite checksum/manifest and open as **isolated** restore only. Test offline and credential-revocation errors. Review residual 128 MiB bound, storage quotas and lack of customer-facing cloud Restore UI.

**DO NOT perform step 4/5 on owner customer data.** An additional owner-facing direct Drive Restore UX may be necessary before representing Drive as disaster recovery; C03 currently implements encrypted backup upload, not end-user download/restore.

### Current gate

Status: **C01/C03 source + synthetic HTTP protocol acceptance verified; LIVE CLOUD TEST BLOCKED by missing owner sandbox OAuth/app/account setup.** First next action: owner provisions a dedicated Google Cloud **Desktop OAuth test client and authorized synthetic test user**, without sharing passwords or tokens in chat. Only then can the real consent/upload/download roundtrip run safely.

Official references:

- https://developers.google.com/workspace/drive/api/quickstart/go
- https://developers.google.com/identity/protocols/oauth2/native-app
- https://developers.google.com/workspace/drive/api/guides/manage-uploads
- https://developers.google.com/workspace/drive/api/reference/rest/v3/files/get
