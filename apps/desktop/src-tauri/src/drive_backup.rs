//! C03: opt-in verified SQLite snapshot -> portable encrypted package -> Drive.
//! No real customer profile is opened by tests. Never upload live DB/WAL files.
#![cfg(windows)]
use crate::{
    application::backups::BackupManifest,
    drive_crypto::{self, MAX_PLAINTEXT},
    google_drive_auth::DriveConnection,
    workspace::Workspace,
};
use serde::{Deserialize, Serialize};
use std::{
    fs,
    path::{Path, PathBuf},
    sync::Arc,
};
use tauri::{AppHandle, Manager};
use uuid::Uuid;
use windows::{core::PCWSTR, Win32::Networking::WinHttp::*};

const AGENT: &str = "XL Billing C03 Backup/0.1";
const HOST: &str = "www.googleapis.com";
const MIME: &str = "application/octet-stream";
const DATABASE: &str = "xl-billing-test-profile.sqlite3";
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DriveBackupResult {
    pub file_id: String,
    pub file_name: String,
    pub google_account: String,
    pub encrypted_bytes: usize,
    pub ciphertext_sha256: String,
    pub database_sha256: String,
    pub verified: bool,
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct DriveFile {
    id: String,
    name: String,
    size: Option<String>,
    mime_type: Option<String>,
    trashed: Option<bool>,
}
fn validate_passphrase(v: &str) -> Result<(), String> {
    if v.chars().count() < 14 || v.as_bytes().len() > 256 {
        return Err(
            "Use a strong 14–256 character recovery passphrase; it is needed on another PC".into(),
        );
    }
    Ok(())
}
pub fn package_snapshot(manifest: &BackupManifest, bytes: &[u8]) -> Result<Vec<u8>, String> {
    if manifest.database_bytes != bytes.len() as u64
        || manifest.database_sha256 != drive_crypto::sha256(bytes)
    {
        return Err("Verified SQLite snapshot changed before encryption; nothing uploaded".into());
    }
    let meta = serde_json::to_vec(manifest).map_err(|_| "Could not package verified manifest")?;
    let size = u32::try_from(meta.len()).map_err(|_| "Backup manifest too large")?;
    if meta.len() + bytes.len() + 4 > MAX_PLAINTEXT {
        return Err(
            "Verified database exceeds 128 MiB secure cloud backup limit; use local/USB backup"
                .into(),
        );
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
        || manifest.database_sha256 != drive_crypto::sha256(&database)
    {
        return Err("Decrypted backup checksum mismatch".into());
    }
    Ok((manifest, database))
}
struct TempSnapshot(PathBuf);
impl Drop for TempSnapshot {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}
fn temporary_snapshot(db: &Workspace, cache: &Path) -> Result<(BackupManifest, Vec<u8>), String> {
    fs::create_dir_all(cache).map_err(|_| "Cannot access private backup cache")?;
    let root = cache.join(format!("c03-private-{}", Uuid::new_v4()));
    fs::create_dir(&root).map_err(|_| "Cannot create private temporary snapshot folder")?;
    let _guard = TempSnapshot(root.clone());
    let dest = root.join("verified");
    let result =
        db.with_backend(|backend| backend.create_backup(dest.to_string_lossy().into_owned()))?;
    let verified = db.with_backend(|backend| backend.validate_backup(result.directory.clone()))?;
    if verified.database_sha256 != result.manifest.database_sha256 {
        return Err("Backup verification changed during staging".into());
    }
    let file = Path::new(&result.directory).join(DATABASE);
    let info = fs::metadata(&file).map_err(|_| "Verified SQLite snapshot disappeared")?;
    if info.len() > MAX_PLAINTEXT as u64 {
        return Err("Backup exceeds 128 MiB maximum; use local/USB backup".into());
    }
    let bytes = fs::read(file).map_err(|_| "Cannot read isolated verified SQLite snapshot")?;
    let packed = package_snapshot(&verified, &bytes)?;
    Ok((verified, packed))
}
fn wide(text: &str) -> Vec<u16> {
    text.encode_utf16().chain(Some(0)).collect()
}
struct Handle(*mut core::ffi::c_void);
impl Drop for Handle {
    fn drop(&mut self) {
        if !self.0.is_null() {
            let _ = unsafe { WinHttpCloseHandle(self.0) };
        }
    }
}
struct Response {
    status: u32,
    body: Vec<u8>,
    location: Option<String>,
}
fn response(
    request: *mut core::ffi::c_void,
    include_location: bool,
    max: usize,
) -> Result<Response, String> {
    unsafe {
        WinHttpReceiveResponse(request, std::ptr::null_mut())
            .map_err(|_| "Google Drive did not respond")?;
        let mut status = 0u32;
        let mut bytes = 4u32;
        let mut index = 0u32;
        WinHttpQueryHeaders(
            request,
            WINHTTP_QUERY_STATUS_CODE | WINHTTP_QUERY_FLAG_NUMBER,
            PCWSTR::null(),
            Some((&mut status as *mut u32).cast()),
            &mut bytes,
            &mut index,
        )
        .map_err(|_| "Could not check Google Drive HTTP status")?;
        if !(200..300).contains(&status) {
            return Err(format!(
                "Google Drive rejected upload or verification (HTTP {status}); no success recorded"
            ));
        }
        let location = if include_location {
            let mut storage = [0u16; 4096];
            let mut length = (storage.len() * 2) as u32;
            let mut idx = 0u32;
            WinHttpQueryHeaders(
                request,
                WINHTTP_QUERY_LOCATION,
                PCWSTR::null(),
                Some(storage.as_mut_ptr().cast()),
                &mut length,
                &mut idx,
            )
            .map_err(|_| "Google Drive did not return a resumable upload endpoint")?;
            let text =
                String::from_utf16_lossy(&storage[..((length as usize) / 2).min(storage.len())]);
            Some(text.trim_matches('\0').to_string())
        } else {
            None
        };
        let mut body = Vec::new();
        loop {
            let mut chunk = [0u8; 65536];
            let mut got = 0u32;
            WinHttpReadData(
                request,
                chunk.as_mut_ptr().cast(),
                chunk.len() as u32,
                &mut got,
            )
            .map_err(|_| "Google Drive response could not be verified")?;
            if got == 0 {
                break;
            }
            if body.len() + got as usize > max {
                return Err("Google Drive verification response exceeded safe size".into());
            }
            body.extend_from_slice(&chunk[..got as usize]);
        }
        Ok(Response {
            status,
            body,
            location,
        })
    }
}
fn request(
    method: &str,
    path: &str,
    token: &str,
    body: &[u8],
    headers: &str,
    download_limit: usize,
    location: bool,
) -> Result<Response, String> {
    let agent = wide(AGENT);
    let host = wide(HOST);
    let verb = wide(method);
    let route = wide(path);
    let session = Handle(unsafe {
        WinHttpOpen(
            PCWSTR(agent.as_ptr()),
            WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY,
            PCWSTR::null(),
            PCWSTR::null(),
            0,
        )
    });
    if session.0.is_null() {
        return Err("Windows HTTPS unavailable".into());
    }
    unsafe { WinHttpSetTimeouts(session.0, 6000, 9000, 60000, 60000) }
        .map_err(|_| "Cannot set secure upload timeout")?;
    let connection = Handle(unsafe { WinHttpConnect(session.0, PCWSTR(host.as_ptr()), 443, 0) });
    if connection.0.is_null() {
        return Err("Google HTTPS connection failed".into());
    }
    let call = Handle(unsafe {
        WinHttpOpenRequest(
            connection.0,
            PCWSTR(verb.as_ptr()),
            PCWSTR(route.as_ptr()),
            PCWSTR::null(),
            PCWSTR::null(),
            std::ptr::null(),
            WINHTTP_FLAG_SECURE,
        )
    });
    if call.0.is_null() {
        return Err("Could not open Google HTTPS upload".into());
    }
    let disabled = (WINHTTP_DISABLE_REDIRECTS | WINHTTP_DISABLE_COOKIES).to_ne_bytes();
    unsafe {
        WinHttpSetOption(
            Some(call.0.cast()),
            WINHTTP_OPTION_DISABLE_FEATURE,
            Some(&disabled),
        )
    }
    .map_err(|_| "Cannot disable Google upload redirects".to_string())?;
    if token.is_empty() || token.contains(['\r', '\n']) {
        return Err("Invalid Google Drive authorization".into());
    }
    let header = crate::google_drive_auth::winhttp_header_chars(&format!(
        "Authorization: Bearer {token}\r\n{headers}"
    ));
    let len = u32::try_from(body.len()).map_err(|_| "Encrypted backup too large to upload")?;
    unsafe {
        WinHttpSendRequest(
            call.0,
            Some(&header),
            (!body.is_empty()).then(|| body.as_ptr().cast()),
            len,
            len,
            0,
        )
        .map_err(|e| {
            format!(
                "Google Drive HTTPS upload failed (Windows code {}). Check network or proxy.",
                e.code().0
            )
        })?;
    }
    response(call.0, location, download_limit)
}
fn upload(data: &[u8], token: &str, stamp: &str) -> Result<(String, String), String> {
    upload_with(data, token, stamp, request)
}
fn upload_with<F>(
    data: &[u8],
    token: &str,
    stamp: &str,
    mut send: F,
) -> Result<(String, String), String>
where
    F: FnMut(&str, &str, &str, &[u8], &str, usize, bool) -> Result<Response, String>,
{
    let name = format!(
        "XL-Billing-Encrypted-{}-{}.xlbenc",
        stamp,
        Uuid::new_v4().simple()
    );
    let meta = serde_json::json!({
        "name":name,"mimeType":MIME,
        "description":"XL Billing encrypted SQLite snapshot. Recovery passphrase required."
    })
    .to_string();
    let headers=format!("Content-Type: application/json; charset=UTF-8\r\nX-Upload-Content-Type: {MIME}\r\nX-Upload-Content-Length: {}\r\n",data.len());
    let initiate = send(
        "POST",
        "/upload/drive/v3/files?uploadType=resumable&fields=id,name,size,mimeType,trashed",
        token,
        meta.as_bytes(),
        &headers,
        32768,
        true,
    )?;
    if initiate.status != 200 {
        return Err("Google Drive did not initiate a resumable upload".into());
    }
    let location = initiate.location.ok_or("Google upload URL unavailable")?;
    let url = url::Url::parse(&location).map_err(|_| "Invalid Google upload endpoint")?;
    if url.scheme() != "https"
        || url.host_str() != Some(HOST)
        || !url.path().starts_with("/upload/drive/v3/files")
    {
        return Err("Google upload location is not an approved HTTPS endpoint".into());
    }
    let route = format!("{}?{}", url.path(), url.query().unwrap_or(""));
    let headers = format!(
        "Content-Type: {MIME}\r\nContent-Range: bytes 0-{}/{}\r\n",
        data.len() - 1,
        data.len()
    );
    let uploaded = send("PUT", &route, token, data, &headers, 32768, false).map_err(|e| {
        format!("{e}. A remote incomplete/duplicate file may exist; no backup verified")
    })?;
    let file: DriveFile = serde_json::from_slice(&uploaded.body)
        .map_err(|_| "Google Drive upload response is unreadable")?;
    validate_file(&file, &name, data.len())?;
    // Verify actual remote encrypted bytes, not a filename or upload success message.
    let remote = send(
        "GET",
        &format!("/drive/v3/files/{}?alt=media", file.id),
        token,
        &[],
        "",
        MAX_PLAINTEXT + 128,
        false,
    )?;
    if remote.body.len() != data.len()
        || drive_crypto::sha256(&remote.body) != drive_crypto::sha256(data)
    {
        return Err(
            "Remote encrypted backup SHA-256 verification failed; no backup success recorded"
                .into(),
        );
    }
    let meta = send(
        "GET",
        &format!(
            "/drive/v3/files/{}?fields=id,name,size,mimeType,trashed",
            file.id
        ),
        token,
        &[],
        "",
        32768,
        false,
    )?;
    let checked: DriveFile = serde_json::from_slice(&meta.body)
        .map_err(|_| "Remote Google backup metadata unreadable")?;
    validate_file(&checked, &name, data.len())?;
    if checked.id != file.id {
        return Err("Google Drive file identity changed".into());
    }
    Ok((file.id, name))
}
fn validate_file(file: &DriveFile, name: &str, expected: usize) -> Result<(), String> {
    if file.id.is_empty()
        || file.id.len() > 200
        || !file
            .id
            .bytes()
            .all(|x| x.is_ascii_alphanumeric() || x == b'-' || x == b'_')
        || file.name != name
        || file.mime_type.as_deref() != Some(MIME)
        || file.size.as_deref() != Some(expected.to_string().as_str())
        || file.trashed == Some(true)
    {
        return Err(
            "Google Drive encrypted backup metadata does not match the uploaded file".into(),
        );
    }
    Ok(())
}
pub fn create(
    app: AppHandle,
    workspace: Arc<Workspace>,
    auth: Arc<DriveConnection>,
    passphrase: String,
    confirmed: bool,
) -> Result<DriveBackupResult, String> {
    if !confirmed {
        return Err("Review and approve encrypted Google Drive backup first".into());
    }
    validate_passphrase(&passphrase)?;
    // OAuth/account is verified BEFORE generating the private SQLite snapshot.
    auth.with_verified_access(|access, email| {
        let cache = app
            .path()
            .app_cache_dir()
            .map_err(|_| "Private backup workspace unavailable")?;
        let (manifest, plain) = temporary_snapshot(&workspace, &cache)?;
        let encoded = drive_crypto::encrypt(&plain, &passphrase)?;
        let sha = drive_crypto::sha256(&encoded);
        let stamp = chrono::Utc::now().format("%Y-%m-%d").to_string();
        let (id, name) = upload(&encoded, access, &stamp)?;
        Ok(DriveBackupResult {
            file_id: id,
            file_name: name,
            google_account: email.into(),
            encrypted_bytes: encoded.len(),
            ciphertext_sha256: sha,
            database_sha256: manifest.database_sha256,
            verified: true,
        })
    })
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
            database_sha256: drive_crypto::sha256(db),
            database_bytes: db.len() as u64,
        };
        let packaged = package_snapshot(&m, db).unwrap();
        let encrypted =
            drive_crypto::encrypt(&packaged, "Synthetic passphrase for C03 recovery").unwrap();
        let decoded =
            drive_crypto::decrypt(&encrypted, "Synthetic passphrase for C03 recovery").unwrap();
        let (verified, restored) = unpack_snapshot(&decoded).unwrap();
        assert_eq!(verified.database_sha256, m.database_sha256);
        assert_eq!(restored, db);
        assert!(package_snapshot(&m, b"tampered").is_err());
        assert!(unpack_snapshot(b"bad").is_err());
    }
    #[test]
    fn uses_a_fresh_verified_sqlite_snapshot_in_isolated_temp_directory() {
        use crate::{contracts::BusinessInput, Backend};
        let temp = tempfile::tempdir().unwrap();
        let database = temp.path().join("synthetic.sqlite3");
        let backend = Backend::open(database).unwrap();
        backend
            .save_business(BusinessInput {
                name: "Synthetic Only".into(),
                address: "".into(),
                phone: "".into(),
            })
            .unwrap();
        let workspace = Workspace::new(backend, temp.path().join("selection"));
        let cache = temp.path().join("private-cache");
        let (manifest, plaintext) = temporary_snapshot(&workspace, &cache).unwrap();
        let (decoded, sqlite) = unpack_snapshot(&plaintext).unwrap();
        assert_eq!(decoded.database_sha256, manifest.database_sha256);
        assert_eq!(&sqlite[..16], b"SQLite format 3\0");
        assert!(fs::read_dir(cache).unwrap().next().is_none());
    }
    #[test]
    fn synthetic_google_protocol_roundtrip_verifies_ciphertext_and_identity() {
        // No Google account/network: inject a local scripted transport.
        let data = crate::drive_crypto::encrypt(
            b"Synthetic-only test payload",
            "Synthetic test recovery passphrase 2026",
        )
        .unwrap();
        let mut step = 0usize;
        let mut name = String::new();
        let (id, returned_name) = upload_with(
            &data, "synthetic-token", "2026-10-23",
            |method, path, bearer, body, headers, bound, location| {
                assert_eq!(bearer, "synthetic-token");
                step += 1;
                match step {
                    1 => {
                        assert_eq!(method, "POST");
                        assert!(path.starts_with("/upload/drive/v3/files?uploadType=resumable"));
                        assert!(headers.contains("X-Upload-Content-Type: application/octet-stream"));
                        assert!(location);
                        assert_eq!(bound, 32768);
                        let parsed: serde_json::Value = serde_json::from_slice(body).unwrap();
                        name = parsed["name"].as_str().unwrap().to_owned();
                        assert!(name.starts_with("XL-Billing-Encrypted-2026-10-23-"));
                        assert!(!name.contains("Synthetic-only"));
                        Ok(Response {
                            status: 200, body: vec![],
                            location: Some("https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&upload_id=synthetic-123".into()),
                        })
                    }
                    2 => {
                        assert_eq!(method, "PUT");
                        assert!(path.contains("upload_id=synthetic-123"));
                        assert_eq!(body, &data);
                        assert!(headers.contains(&format!("Content-Range: bytes 0-{}/{}", data.len()-1, data.len())));
                        assert!(!location);
                        let info = serde_json::json!({
                            "id":"SYNTHETIC123","name":name,"size":data.len().to_string(),
                            "mimeType":MIME,"trashed":false
                        });
                        Ok(Response { status: 200, body: serde_json::to_vec(&info).unwrap(), location:None })
                    }
                    3 => {
                        assert_eq!(method, "GET");
                        assert_eq!(path, "/drive/v3/files/SYNTHETIC123?alt=media");
                        assert!(body.is_empty());
                        assert!(bound >= data.len());
                        Ok(Response { status: 200, body:data.clone(), location:None })
                    }
                    4 => {
                        assert_eq!(method, "GET");
                        assert!(path.contains("fields=id,name,size,mimeType,trashed"));
                        let info=serde_json::json!({
                            "id":"SYNTHETIC123","name":name,"size":data.len().to_string(),
                            "mimeType":MIME,"trashed":false
                        });
                        Ok(Response {status:200,body:serde_json::to_vec(&info).unwrap(),location:None})
                    }
                    _ => panic!("Unexpected additional request"),
                }
            },
        ).unwrap();
        assert_eq!(step, 4);
        assert_eq!(id, "SYNTHETIC123");
        assert_eq!(returned_name, name);
    }

    #[test]
    fn synthetic_remote_download_checksum_failure_never_reports_success() {
        let data =
            crate::drive_crypto::encrypt(b"Synthetic only", "Synthetic recovery phrase 2026")
                .unwrap();
        let mut step = 0usize;
        let mut name = String::new();
        let result = upload_with(
            &data,
            "synthetic-token",
            "2026-10-23",
            |method, _path, _token, body, _headers, _bound, _location| {
                step += 1;
                match step {
                    1 => {
                        assert_eq!(method, "POST");
                        name = serde_json::from_slice::<serde_json::Value>(body).unwrap()["name"]
                            .as_str()
                            .unwrap()
                            .to_string();
                        Ok(Response{status:200,body:vec![],
                            location:Some("https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&upload_id=test".into())})
                    }
                    2 => {
                        assert_eq!(method, "PUT");
                        let info = serde_json::json!({
                            "id":"SYNTHETIC123","name":name,"size":data.len().to_string(),
                            "mimeType":MIME,"trashed":false
                        });
                        Ok(Response {
                            status: 200,
                            body: serde_json::to_vec(&info).unwrap(),
                            location: None,
                        })
                    }
                    3 => {
                        assert_eq!(method, "GET");
                        let mut corrupted = data.clone();
                        *corrupted.last_mut().unwrap() ^= 1;
                        Ok(Response {
                            status: 200,
                            body: corrupted,
                            location: None,
                        })
                    }
                    _ => panic!("Metadata must not be trusted after bad bytes"),
                }
            },
        );
        assert!(result.unwrap_err().contains("SHA-256 verification failed"));
        assert_eq!(step, 3);
    }

    #[test]
    fn synthetic_untrusted_resumable_location_is_rejected_before_upload() {
        let data =
            crate::drive_crypto::encrypt(b"Synthetic only", "Synthetic recovery phrase 2026")
                .unwrap();
        let mut count = 0usize;
        let result = upload_with(
            &data,
            "synthetic-token",
            "2026-10-23",
            |_method, _path, _token, _body, _headers, _bound, _location| {
                count += 1;
                Ok(Response {
                    status: 200,
                    body: vec![],
                    location: Some(
                        "https://untrusted.example/upload/drive/v3/files?upload_id=evil".into(),
                    ),
                })
            },
        );
        assert!(result
            .unwrap_err()
            .contains("not an approved HTTPS endpoint"));
        assert_eq!(count, 1);
    }

    #[test]
    fn rejects_suspicious_google_file_metadata() {
        let ok = DriveFile {
            id: "GoogleFile123".into(),
            name: "safe.xlbenc".into(),
            size: Some("100".into()),
            mime_type: Some(MIME.into()),
            trashed: Some(false),
        };
        assert!(validate_file(&ok, "safe.xlbenc", 100).is_ok());
        assert!(validate_file(
            &DriveFile {
                trashed: Some(true),
                ..ok
            },
            "safe.xlbenc",
            100
        )
        .is_err());
    }
}
