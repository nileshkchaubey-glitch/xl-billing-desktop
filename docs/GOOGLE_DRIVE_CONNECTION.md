# Optional Google Drive connection

Billing works offline. Authorize a Google account or customer upload only with explicit owner consent. See [encrypted backup](GOOGLE_DRIVE_BACKUP.md) for transfer and [Issue #15](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/15) for binding.

## Google Cloud owner setup

1. Enable Drive API in an owner-controlled Google project. Configure its consent audience and create a Desktop OAuth client.
2. For an approved build, supply `XL_GOOGLE_OAUTH_CLIENT_ID` and optional `XL_GOOGLE_OAUTH_CLIENT_SECRET` privately. Settings has owner development fallback. Keep identifiers and credentials outside Git.
3. Use Settings → Google Drive → Connect. The system browser uses an ephemeral `127.0.0.1` loopback, state and S256 PKCE over TLS. The sole Drive scope is `drive.file`. `about.get` verifies identity.
4. Native refresh credentials live in Windows Credential Manager under the Windows user. React receives status rather than credentials. Use Check Connection to verify online state.
5. Confirm Disconnect to remove local credentials first. Verify Google revocation independently if offline or unsuccessful.

## Critical limitations / acceptance

Current evidence covers offline/synthetic checks. Separately verify Windows credentials, browser round trip, consent, account switching, expiration and revocation. [Google native OAuth](https://developers.google.com/identity/protocols/oauth2/native-app).
