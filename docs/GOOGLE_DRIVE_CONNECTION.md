# C01 — Google Drive account connection (source integration)

## Purpose and safety boundary

Windows XL Billing can **optionally** connect to Google Drive with **user-initiated** OAuth 2.0 Desktop App authorization. Offline billing remains fully usable without Google. **No Google Drive backups, uploads, downloads, Sheets sync, file listing, telemetry or background network work** are implemented in C01. C03 encrypted verified backups are a separate task requiring a new owner approval.

## Google Cloud owner setup (required for a live connection)

1. In Google Cloud Console create or select an owner-controlled project. Enable **Google Drive API** and configure OAuth consent branding/audience/test users as required by Google.
2. Under Credentials, create an **OAuth Client ID → Desktop app**. Use the **system browser with 127.0.0.1 loopback redirect**; never an embedded WebView, password form, OOB pasted authorization code or service-account shared secrets.
3. During a trusted **future final installer build**, set `XL_GOOGLE_OAUTH_CLIENT_ID` in the _build environment_ to the Desktop Client ID, and `XL_GOOGLE_OAUTH_CLIENT_SECRET` if Google issued/needs one. Do not commit .env files or owner identifiers. Desktop apps are public OAuth clients; the Google client secret is not a durable confidential boundary. The customer can then press **Settings → Google Drive → Connect Google Drive** with no technical inputs. Until this is configured, Settings offers a manual Desktop ID/optional secret fallback for owner development/testing.
4. The person chooses their Google account in the **system browser**, sees Google's consent, and grants the minimal `https://www.googleapis.com/auth/drive.file` scope. The app opens a random ephemeral listener bound to `127.0.0.1`; requires matching Host, route and cryptographic state; exchanges authorization code with a per-request S256 PKCE verifier over TLS.
5. Only on successful Google consent, token exchange and Drive `about.get` account identity verification does XL Billing persist the refresh token, Desktop client identifier/optional client secret, email and name in **Windows Credential Manager**, not SQLite, Git, logs, browser storage or app configuration. OAuth access token remains in memory. Current app's native `Check Connection` refreshes only when pressed. Settings distinguishes **Connected locally** from **Verified online**.
6. To disconnect, check the confirmation box and choose **Disconnect Google**. The app deletes local Windows Credential Manager credentials _first_, then attempts Google revocation. On network failure local credentials remain removed, with explicit guidance to manually revoke XL Billing access from Google Account permissions. No false online revocation claim.

## Critical limitations / acceptance

- This source milestone was tested with **synthetic/offline unit tests only**. The owner has not supplied a Google Cloud Desktop Client ID, so **no real Google account was connected or authorized**. Do not claim live OAuth E2E or Drive backup availability.
- A Google Cloud OAuth consent screen in test mode can require test-user approval, and Google's OAuth publishing/verification policies apply. No activation or paid services are authorized implicitly.
- Windows native Credential Manager is tied to the signed-in Windows user, not a given SQLite business profile. C03 must explicitly bind destination/backup policy and verify remote ownership before uploading any customer data. Access credentials are not to be sent over IPC to React.
- The Rust connection code uses WinHTTP system TLS and Windows Credential Manager, rejects redirects/cookies, bounds network calls and callback sizes, and deliberately **does not operate at app startup** other than a local Credential Manager status read. The user's business data stays local unless C03 is separately approved and enabled.
- Acceptance still needed at the final Windows installer gate: actual Windows Credential Manager behavior, system-browser PKCE round trip, Google Cloud client configuration, account switching/expired token/offline mode, Windows display-scaling UI, and verified account revocation. Never perform a live login with a customer account without their separate authorization.

## References (outside repository)

- https://developers.google.com/identity/protocols/oauth2/native-app
- https://developers.google.com/workspace/drive/api/guides/api-specific-auth
- https://developers.google.com/workspace/drive/api/reference/rest/v3/about/get
