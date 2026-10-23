//! C01 Google Drive desktop OAuth. No background uploads, and never store tokens in SQLite.
//! Only enabled after a person explicitly clicks Connect and completes Google's consent.
#![cfg(windows)]
use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine as _};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{
    io::{Read, Write},
    net::TcpListener,
    sync::Mutex,
    time::{Duration, Instant},
};
use url::Url;
use uuid::Uuid;
use windows::{
    core::{PCWSTR, PWSTR},
    Win32::{
        Networking::WinHttp::*,
        Security::Credentials::*,
        UI::{Shell::ShellExecuteW, WindowsAndMessaging::SW_SHOWNORMAL},
    },
};

const SCOPE: &str = "https://www.googleapis.com/auth/drive.file";
const TARGET: &str = "XL-Billing-Desktop.Google-Drive.OAuth.v1";
const TOKEN_HOST: &str = "oauth2.googleapis.com";
const DRIVE_HOST: &str = "www.googleapis.com";
const AGENT: &str = "XL Billing Desktop/0.1";
const MESSAGE: &str = "<html><body><h2>XL Billing authorization received</h2><p>Return to XL Billing to continue.</p></body></html>";

#[derive(Default)]
pub struct DriveConnection {
    operation: Mutex<()>,
}
#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DriveStatus {
    pub connected: bool,
    pub email: Option<String>,
    pub name: Option<String>,
    pub scope: String,
    pub online_verified: bool,
    pub client_configured: bool,
}
#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DriveDisconnect {
    pub locally_removed: bool,
    pub remote_revoked: bool,
}
#[derive(Clone, Deserialize, Serialize)]
struct Stored {
    client_id: String,
    client_secret: String,
    refresh_token: String,
    email: String,
    name: String,
}
#[derive(Deserialize)]
struct Token {
    access_token: String,
    refresh_token: Option<String>,
    scope: Option<String>,
    token_type: String,
}
#[derive(Deserialize)]
struct About {
    user: Option<DriveUser>,
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct DriveUser {
    email_address: Option<String>,
    display_name: Option<String>,
}
pub(crate) fn winhttp_header_chars(header: &str) -> Vec<u16> {
    // windows-rs passes &[u16] with an explicit length, NOT PCWSTR.
    // A counted terminator makes WinHttpSendRequest fail with ERROR_INVALID_PARAMETER (87).
    header.encode_utf16().collect()
}
fn utf16(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(Some(0)).collect()
}
fn configured_client() -> Option<&'static str> {
    option_env!("XL_GOOGLE_OAUTH_CLIENT_ID").filter(|value| validate_client_id(value).is_ok())
}
fn empty_status() -> DriveStatus {
    DriveStatus {
        connected: false,
        email: None,
        name: None,
        scope: SCOPE.into(),
        online_verified: false,
        client_configured: configured_client().is_some(),
    }
}
fn stored_status(v: Stored, online_verified: bool) -> DriveStatus {
    DriveStatus {
        connected: true,
        email: Some(v.email),
        name: Some(v.name),
        scope: SCOPE.into(),
        online_verified,
        client_configured: configured_client().is_some(),
    }
}
fn validate_client_id(s: &str) -> Result<(), String> {
    if s.len() < 35
        || s.len() > 256
        || !s.ends_with(".apps.googleusercontent.com")
        || !s
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || c == b'-' || c == b'.')
    {
        return Err("Enter a valid Google Cloud OAuth Desktop client ID".into());
    }
    Ok(())
}
fn validate_secret(s: &str) -> Result<(), String> {
    if s.len() > 256 || s.chars().any(char::is_whitespace) {
        return Err("Google OAuth client secret must not contain whitespace".into());
    }
    Ok(())
}
fn authorization_url(client_id: &str, redirect: &str, state: &str, challenge: &str) -> String {
    let mut url = Url::parse("https://accounts.google.com/o/oauth2/v2/auth").unwrap();
    url.query_pairs_mut()
        .append_pair("client_id", client_id)
        .append_pair("redirect_uri", redirect)
        .append_pair("response_type", "code")
        .append_pair("scope", SCOPE)
        .append_pair("access_type", "offline")
        .append_pair("prompt", "consent")
        .append_pair("state", state)
        .append_pair("code_challenge", challenge)
        .append_pair("code_challenge_method", "S256");
    url.to_string()
}
fn pkce() -> (String, String, String) {
    let verifier = format!(
        "{}{}{}",
        Uuid::new_v4().simple(),
        Uuid::new_v4().simple(),
        Uuid::new_v4().simple()
    );
    let challenge = URL_SAFE_NO_PAD.encode(Sha256::digest(verifier.as_bytes()));
    let state = format!("{}{}", Uuid::new_v4().simple(), Uuid::new_v4().simple());
    (verifier, challenge, state)
}
fn target_name() -> Vec<u16> {
    utf16(TARGET)
}
fn credential_read() -> Result<Option<Stored>, String> {
    let target = target_name();
    let mut result = std::ptr::null_mut();
    let response = unsafe {
        CredReadW(
            PCWSTR(target.as_ptr()),
            CRED_TYPE_GENERIC,
            None,
            &mut result,
        )
    };
    match response {
        Err(err) if err.code().0 == 0x80070490_u32 as i32 => Ok(None),
        Err(_) => Err("Windows Credential Manager could not read Google connection".into()),
        Ok(_) => {
            if result.is_null() {
                return Err("Windows Credential Manager returned an empty record".into());
            }
            let credential = unsafe { &*result };
            if credential.CredentialBlob.is_null()
                || credential.CredentialBlobSize == 0
                || credential.CredentialBlobSize > 5120
            {
                unsafe { CredFree(result.cast()) };
                return Err("Stored Google authorization is empty or oversized".into());
            }
            let bytes = unsafe {
                std::slice::from_raw_parts(
                    credential.CredentialBlob,
                    credential.CredentialBlobSize as usize,
                )
            };
            let parsed = serde_json::from_slice(bytes)
                .map_err(|_| "Stored Google connection cannot be decoded".to_string());
            unsafe { CredFree(result.cast()) };
            parsed.map(Some)
        }
    }
}
fn credential_write(v: &Stored) -> Result<(), String> {
    let mut blob = serde_json::to_vec(v).map_err(|_| "Cannot encode Google connection")?;
    let mut target = target_name();
    let mut user = utf16("XL Billing Google Drive");
    let credential = CREDENTIALW {
        Type: CRED_TYPE_GENERIC,
        TargetName: PWSTR(target.as_mut_ptr()),
        CredentialBlobSize: u32::try_from(blob.len()).map_err(|_| "Google connection too large")?,
        CredentialBlob: blob.as_mut_ptr(),
        Persist: CRED_PERSIST_LOCAL_MACHINE,
        UserName: PWSTR(user.as_mut_ptr()),
        ..Default::default()
    };
    let result = unsafe { CredWriteW(&credential, 0) };
    blob.fill(0);
    result.map_err(|_| "Windows Credential Manager rejected the Google connection".into())
}
fn credential_delete() -> Result<bool, String> {
    if credential_read()?.is_none() {
        return Ok(false);
    }
    let target = target_name();
    unsafe { CredDeleteW(PCWSTR(target.as_ptr()), CRED_TYPE_GENERIC, None) }
        .map_err(|_| "Windows could not erase the Google connection".to_string())?;
    Ok(true)
}

struct HttpHandle(*mut core::ffi::c_void);
impl Drop for HttpHandle {
    fn drop(&mut self) {
        if !self.0.is_null() {
            let _ = unsafe { WinHttpCloseHandle(self.0) };
        }
    }
}
fn google_http_error(status: u32, body: &[u8]) -> String {
    // Never surface Google's response body, error_description, code or tokens in UI/logs.
    let category = serde_json::from_slice::<serde_json::Value>(body)
        .ok()
        .and_then(|value| {
            value
                .get("error")
                .and_then(|v| v.as_str())
                .map(str::to_owned)
        })
        .unwrap_or_default();
    match (status, category.as_str()) {
        (400 | 401, "invalid_client") => "Google OAuth invalid_client: check the Desktop OAuth client configuration and optional client secret locally".into(),
        (400 | 401, "invalid_grant") => "Google OAuth invalid_grant: authorization code expired, reused or rejected; reconnect in the browser".into(),
        (400 | 401, "invalid_request") => "Google OAuth invalid_request: Desktop token request rejected; check OAuth settings".into(),
        (400 | 401, "unauthorized_client") => "Google OAuth unauthorized_client: this Desktop client is not authorized for this flow".into(),
        (400 | 401 | 403, "access_denied") => "Google OAuth access_denied: this account did not grant access".into(),
        (403, _) => "Google Drive API permission was denied; check enabled API, OAuth audience and drive.file scope".into(),
        (400 | 401, _) => format!("Google OAuth request rejected (HTTP {status}); reconnect and check Desktop client credentials"),
        _ => format!("Google HTTPS returned status {status}; retry later"),
    }
}
fn https(
    host: &str,
    path: &str,
    method: &str,
    content_type: Option<&str>,
    authorization: Option<&str>,
    payload: &[u8],
) -> Result<Vec<u8>, String> {
    let agent = utf16(AGENT);
    let session = HttpHandle(unsafe {
        WinHttpOpen(
            PCWSTR(agent.as_ptr()),
            WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY,
            PCWSTR::null(),
            PCWSTR::null(),
            0,
        )
    });
    if session.0.is_null() {
        return Err("Windows HTTPS is unavailable".into());
    }
    unsafe { WinHttpSetTimeouts(session.0, 5000, 6000, 6000, 8000) }
        .map_err(|_| "Cannot configure HTTPS timeouts".to_string())?;
    let host16 = utf16(host);
    let connected =
        HttpHandle(unsafe { WinHttpConnect(session.0, PCWSTR(host16.as_ptr()), 443, 0) });
    if connected.0.is_null() {
        return Err("Cannot connect to Google HTTPS".into());
    }
    let method16 = utf16(method);
    let path16 = utf16(path);
    let request = HttpHandle(unsafe {
        WinHttpOpenRequest(
            connected.0,
            PCWSTR(method16.as_ptr()),
            PCWSTR(path16.as_ptr()),
            PCWSTR::null(),
            PCWSTR::null(),
            std::ptr::null(),
            WINHTTP_FLAG_SECURE,
        )
    });
    if request.0.is_null() {
        return Err("Cannot open secure Google HTTPS request".into());
    }
    // A redirect must never forward bearer tokens or authorization POST data.
    let disabled = (WINHTTP_DISABLE_REDIRECTS | WINHTTP_DISABLE_COOKIES).to_ne_bytes();
    unsafe {
        WinHttpSetOption(
            Some(request.0.cast()),
            WINHTTP_OPTION_DISABLE_FEATURE,
            Some(&disabled),
        )
    }
    .map_err(|_| "Cannot secure Google HTTPS request".to_string())?;
    let mut headers = String::new();
    if let Some(kind) = content_type {
        headers.push_str("Content-Type: ");
        headers.push_str(kind);
        headers.push_str("\r\n");
    }
    if let Some(token) = authorization {
        headers.push_str("Authorization: Bearer ");
        headers.push_str(token);
        headers.push_str("\r\n");
    }
    let header16 = if headers.is_empty() {
        None
    } else {
        Some(winhttp_header_chars(&headers))
    };
    let payload_len = u32::try_from(payload.len()).map_err(|_| "OAuth payload too large")?;
    unsafe {
        WinHttpSendRequest(
            request.0,
            header16.as_deref(),
            (!payload.is_empty()).then(|| payload.as_ptr().cast()),
            payload_len,
            payload_len,
            0,
        )
        .map_err(|e| {
            format!(
                "Google HTTPS connection failed (Windows code {}). Check your network or proxy.",
                e.code().0
            )
        })?;
        WinHttpReceiveResponse(request.0, std::ptr::null_mut()).map_err(|e| {
            format!(
                "Google HTTPS response failed (Windows code {}). Check your network or proxy.",
                e.code().0
            )
        })?;
        let mut status = 0u32;
        let mut size = 4u32;
        let mut index = 0u32;
        WinHttpQueryHeaders(
            request.0,
            WINHTTP_QUERY_STATUS_CODE | WINHTTP_QUERY_FLAG_NUMBER,
            PCWSTR::null(),
            Some((&mut status as *mut u32).cast()),
            &mut size,
            &mut index,
        )
        .map_err(|_| "Cannot validate Google HTTPS response".to_string())?;
        let mut response = Vec::new();
        loop {
            let mut buffer = [0u8; 4096];
            let mut read = 0u32;
            WinHttpReadData(request.0, buffer.as_mut_ptr().cast(), 4096, &mut read)
                .map_err(|_| "Cannot read Google HTTPS response".to_string())?;
            if read == 0 {
                break;
            }
            if response.len() + read as usize > 65536 {
                return Err("Google HTTPS response exceeded safe size".into());
            }
            response.extend_from_slice(&buffer[..read as usize]);
        }
        if status != 200 {
            return Err(google_http_error(status, &response));
        }
        Ok(response)
    }
}
fn exchange(
    client_id: &str,
    client_secret: &str,
    code: &str,
    redirect: &str,
    verifier: &str,
) -> Result<Token, String> {
    let mut params = url::form_urlencoded::Serializer::new(String::new());
    params
        .append_pair("client_id", client_id)
        .append_pair("code", code)
        .append_pair("code_verifier", verifier)
        .append_pair("redirect_uri", redirect)
        .append_pair("grant_type", "authorization_code");
    if !client_secret.is_empty() {
        params.append_pair("client_secret", client_secret);
    }
    let response = https(
        TOKEN_HOST,
        "/token",
        "POST",
        Some("application/x-www-form-urlencoded"),
        None,
        params.finish().as_bytes(),
    )?;
    let result: Token = serde_json::from_slice(&response)
        .map_err(|_| "Google returned an invalid OAuth response".to_string())?;
    if result.token_type != "Bearer"
        || result.access_token.is_empty()
        || result.refresh_token.as_deref().unwrap_or("").is_empty()
        || !result
            .scope
            .as_deref()
            .unwrap_or("")
            .split(' ')
            .any(|x| x == SCOPE)
    {
        return Err("Google did not grant an offline Drive-file connection".into());
    }
    Ok(result)
}
fn account(access: &str) -> Result<(String, String), String> {
    let bytes = https(
        DRIVE_HOST,
        "/drive/v3/about?fields=user(emailAddress,displayName)",
        "GET",
        None,
        Some(access),
        &[],
    )?;
    let details: About = serde_json::from_slice(&bytes)
        .map_err(|_| "Google Drive account details are unreadable".to_string())?;
    let who = details
        .user
        .ok_or("Google Drive returned no account identity")?;
    let email = who
        .email_address
        .filter(|v| v.len() < 254 && v.contains('@'))
        .ok_or("Google Drive account email is unavailable")?;
    Ok((email, who.display_name.unwrap_or_default()))
}
fn launch(url: &str) -> Result<(), String> {
    let url16 = utf16(url);
    let open = utf16("open");
    let handle = unsafe {
        ShellExecuteW(
            None,
            PCWSTR(open.as_ptr()),
            PCWSTR(url16.as_ptr()),
            PCWSTR::null(),
            PCWSTR::null(),
            SW_SHOWNORMAL,
        )
    };
    if (handle.0 as isize) <= 32 {
        return Err("Unable to open Google consent in the default Windows browser".into());
    }
    Ok(())
}
fn callback(listener: TcpListener, port: u16, state: &str) -> Result<String, String> {
    listener
        .set_nonblocking(true)
        .map_err(|_| "Cannot listen for secure OAuth callback")?;
    let started = Instant::now();
    while started.elapsed() < Duration::from_secs(150) {
        match listener.accept() {
            Ok((mut stream, address)) => {
                if !address.ip().is_loopback() {
                    continue;
                }
                let _ = stream.set_read_timeout(Some(Duration::from_secs(3)));
                let mut buffer = [0u8; 8192];
                let len = stream.read(&mut buffer).unwrap_or(0);
                let request = match std::str::from_utf8(&buffer[..len]) {
                    Ok(v) => v,
                    Err(_) => continue,
                };
                let first = request.lines().next().unwrap_or("");
                let path = match first
                    .strip_prefix("GET ")
                    .and_then(|v| v.strip_suffix(" HTTP/1.1"))
                {
                    Some(v) if v.starts_with("/callback?") && v.len() < 3000 => v,
                    _ => continue,
                };
                let host = format!("Host: 127.0.0.1:{port}");
                if !request.lines().any(|v| v.trim_end_matches('\r') == host) {
                    continue;
                }
                let parsed = match Url::parse(&format!("http://127.0.0.1{path}")) {
                    Ok(v) => v,
                    Err(_) => continue,
                };
                let found = parsed
                    .query_pairs()
                    .find(|(k, _)| k == "state")
                    .map(|(_, v)| v.into_owned());
                if found.as_deref() != Some(state) {
                    continue;
                }
                let code = parsed
                    .query_pairs()
                    .find(|(k, _)| k == "code")
                    .map(|(_, v)| v.into_owned());
                let error = parsed
                    .query_pairs()
                    .find(|(k, _)| k == "error")
                    .map(|(_, v)| v.into_owned());
                let body = MESSAGE;
                let response = format!("HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nCache-Control: no-store\r\nContent-Security-Policy: default-src 'none'; style-src 'none'\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}", body.len());
                let _ = stream.write_all(response.as_bytes());
                if error.is_some() {
                    return Err("Google authorization was cancelled or declined".into());
                }
                return code
                    .filter(|v| !v.is_empty() && v.len() < 3000)
                    .ok_or("Google callback contained no authorization code".into());
            }
            Err(e) if e.kind() == std::io::ErrorKind::WouldBlock => {
                std::thread::sleep(Duration::from_millis(100))
            }
            Err(_) => return Err("Google callback listener stopped unexpectedly".into()),
        }
    }
    Err("Google authorization timed out. Retry Connect; no account was changed".into())
}
impl DriveConnection {
    // C03: the bearer token never crosses the Rust/React boundary.
    pub(crate) fn with_verified_access<R>(
        &self,
        work: impl FnOnce(&str, &str) -> Result<R, String>,
    ) -> Result<R, String> {
        let _guard = self
            .operation
            .lock()
            .map_err(|_| "Google connection busy")?;
        let mut saved =
            credential_read()?.ok_or("Connect Google Drive before uploading a backup")?;
        let mut form = url::form_urlencoded::Serializer::new(String::new());
        form.append_pair("client_id", &saved.client_id)
            .append_pair("refresh_token", &saved.refresh_token)
            .append_pair("grant_type", "refresh_token");
        if !saved.client_secret.is_empty() {
            form.append_pair("client_secret", &saved.client_secret);
        }
        let bytes = https(
            TOKEN_HOST,
            "/token",
            "POST",
            Some("application/x-www-form-urlencoded"),
            None,
            form.finish().as_bytes(),
        )?;
        let token: Token = serde_json::from_slice(&bytes)
            .map_err(|_| "Google returned an invalid token refresh response")?;
        if token.token_type != "Bearer"
            || token.access_token.is_empty()
            || token
                .scope
                .as_deref()
                .is_some_and(|v| !v.split(' ').any(|s| s == SCOPE))
        {
            return Err("Google Drive-file authorization is missing or expired".into());
        }
        let (email, _) = account(&token.access_token)?;
        if !email.eq_ignore_ascii_case(&saved.email) {
            return Err("Connected Google identity changed; no backup was uploaded".into());
        }
        if let Some(rotated) = token.refresh_token {
            saved.refresh_token = rotated;
            credential_write(&saved)?;
        }
        work(&token.access_token, &email)
    }
    pub fn status(&self) -> Result<DriveStatus, String> {
        let _guard = self
            .operation
            .lock()
            .map_err(|_| "Google connection busy")?;
        Ok(credential_read()?
            .map(|x| stored_status(x, false))
            .unwrap_or_else(empty_status))
    }
    pub fn connect(&self, client_id: String, client_secret: String) -> Result<DriveStatus, String> {
        let client_id = if client_id.trim().is_empty() {
            configured_client()
                .ok_or("Google Desktop OAuth Client ID has not been configured")?
                .to_string()
        } else {
            client_id
        };
        let client_secret = if client_secret.is_empty() {
            option_env!("XL_GOOGLE_OAUTH_CLIENT_SECRET")
                .unwrap_or("")
                .to_string()
        } else {
            client_secret
        };
        validate_client_id(&client_id)?;
        validate_secret(&client_secret)?;
        let _guard = self
            .operation
            .lock()
            .map_err(|_| "Google connection busy")?;
        if credential_read()?.is_some() {
            return Err("A Google account is already connected. Disconnect it first".into());
        }
        let listener = TcpListener::bind("127.0.0.1:0")
            .map_err(|_| "Cannot open the local Google consent callback port".to_string())?;
        let port = listener
            .local_addr()
            .map_err(|_| "Cannot determine local consent port")?
            .port();
        let redirect = format!("http://127.0.0.1:{port}/callback");
        let (verifier, challenge, state) = pkce();
        launch(&authorization_url(
            &client_id, &redirect, &state, &challenge,
        ))?;
        let code = callback(listener, port, &state)?;
        let token = exchange(&client_id, &client_secret, &code, &redirect, &verifier)?;
        let (email, name) = account(&token.access_token)?;
        let saved = Stored {
            client_id,
            client_secret,
            refresh_token: token
                .refresh_token
                .ok_or("Google did not return a refresh token")?,
            email,
            name,
        };
        credential_write(&saved)?;
        Ok(stored_status(saved, true))
    }
    pub fn check(&self) -> Result<DriveStatus, String> {
        let _guard = self
            .operation
            .lock()
            .map_err(|_| "Google connection busy")?;
        let mut saved = credential_read()?.ok_or("Connect your Google account first")?;
        let mut form = url::form_urlencoded::Serializer::new(String::new());
        form.append_pair("client_id", &saved.client_id)
            .append_pair("refresh_token", &saved.refresh_token)
            .append_pair("grant_type", "refresh_token");
        if !saved.client_secret.is_empty() {
            form.append_pair("client_secret", &saved.client_secret);
        }
        let response = https(
            TOKEN_HOST,
            "/token",
            "POST",
            Some("application/x-www-form-urlencoded"),
            None,
            form.finish().as_bytes(),
        )?;
        let token: Token = serde_json::from_slice(&response)
            .map_err(|_| "Google returned an invalid refresh response")?;
        if token.token_type != "Bearer"
            || token.access_token.is_empty()
            || token
                .scope
                .as_deref()
                .is_some_and(|scopes| !scopes.split(' ').any(|scope| scope == SCOPE))
        {
            return Err("Google Drive-file permission is missing. Reconnect the account".into());
        }
        let (email, name) = account(&token.access_token)?;
        if !email.eq_ignore_ascii_case(&saved.email) {
            return Err("Google account identity changed; disconnect and reconnect".into());
        }
        saved.name = name;
        if let Some(refresh) = token.refresh_token {
            saved.refresh_token = refresh;
        }
        credential_write(&saved)?;
        Ok(stored_status(saved, true))
    }
    pub fn disconnect(&self) -> Result<DriveDisconnect, String> {
        let _guard = self
            .operation
            .lock()
            .map_err(|_| "Google connection busy")?;
        let old = credential_read()?;
        let deleted = credential_delete()?;
        // Revoke after local deletion, so offline failures do not leave access saved.
        let revoked = old
            .and_then(|data| {
                let mut params = url::form_urlencoded::Serializer::new(String::new());
                params.append_pair("token", &data.refresh_token);
                https(
                    TOKEN_HOST,
                    "/revoke",
                    "POST",
                    Some("application/x-www-form-urlencoded"),
                    None,
                    params.finish().as_bytes(),
                )
                .ok()
            })
            .is_some();
        Ok(DriveDisconnect {
            locally_removed: deleted,
            remote_revoked: revoked,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn provider_error_returns_safe_code_without_leaking_server_description() {
        let body = br#"{"error":"invalid_client","error_description":"sensitive token test should never leak"}"#;
        let message = google_http_error(400, body);
        assert!(message.contains("invalid_client"));
        assert!(!message.contains("sensitive token"));
        assert_eq!(
            google_http_error(400, br#"{"error":"invalid_grant"}"#).contains("invalid_grant"),
            true
        );
    }
    #[test]
    fn winhttp_headers_use_counted_utf16_without_null_terminator() {
        let value = winhttp_header_chars("Content-Type: application/json\r\n");
        assert!(!value.contains(&0));
        assert_eq!(value.len(), "Content-Type: application/json\r\n".len());
    }
    #[test]
    fn consent_uses_only_drive_file_pkce_state_and_offline_access() {
        let (verifier, challenge, state) = pkce();
        assert_eq!(verifier.len(), 96);
        assert_eq!(state.len(), 64);
        assert_eq!(
            challenge,
            URL_SAFE_NO_PAD.encode(Sha256::digest(verifier.as_bytes()))
        );
        let url = Url::parse(&authorization_url(
            "123.apps.googleusercontent.com",
            "http://127.0.0.1:5555/callback",
            &state,
            &challenge,
        ))
        .unwrap();
        assert_eq!(url.scheme(), "https");
        let pairs = url
            .query_pairs()
            .collect::<std::collections::HashMap<_, _>>();
        assert_eq!(pairs["scope"], SCOPE);
        assert_eq!(pairs["state"], state);
        assert_eq!(pairs["access_type"], "offline");
        assert_eq!(pairs["code_challenge_method"], "S256");
    }
    #[test]
    fn validates_client_without_accepting_urls_or_another_google_scope() {
        assert!(validate_client_id("123456789012345678901.apps.googleusercontent.com").is_ok());
        assert!(validate_client_id("https://evil.apps.googleusercontent.com").is_err());
        assert!(validate_client_id("random").is_err());
        assert!(validate_secret("token with spaces").is_err());
    }

    #[test]
    fn loopback_requires_correct_host_and_random_state_and_never_displays_code() {
        use std::net::TcpStream;
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();
        let worker = std::thread::spawn(move || callback(listener, port, "expected-state"));
        let mut invalid = TcpStream::connect(("127.0.0.1", port)).unwrap();
        invalid
            .write_all(
                format!(
                    "GET /callback?code=bad&state=wrong HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\n\r\n"
                )
                .as_bytes(),
            )
            .unwrap();
        drop(invalid);
        let mut valid = TcpStream::connect(("127.0.0.1", port)).unwrap();
        valid.write_all(format!("GET /callback?code=synthetic-secret-code&state=expected-state HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\n\r\n").as_bytes()).unwrap();
        let mut response = String::new();
        valid.read_to_string(&mut response).unwrap();
        assert!(response.contains("Cache-Control: no-store"));
        assert!(!response.contains("synthetic-secret-code"));
        assert_eq!(worker.join().unwrap().unwrap(), "synthetic-secret-code");
    }
    #[test]
    fn status_contains_no_refresh_token_or_client_secret() {
        let v = Stored {
            client_id: "public".into(),
            client_secret: "sensitive_secret".into(),
            refresh_token: "refresh_secret".into(),
            email: "example@example.org".into(),
            name: "Synthetic Only".into(),
        };
        let encoded = serde_json::to_string(&stored_status(v, false)).unwrap();
        assert!(!encoded.contains("refresh_secret"));
        assert!(!encoded.contains("sensitive_secret"));
        assert!(encoded.contains("example@example.org"));
        assert!(encoded.contains("\"onlineVerified\":false"));
    }
}
