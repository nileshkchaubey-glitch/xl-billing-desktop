//! Portable authenticated backup container: AES-256-GCM, PBKDF2-HMAC-SHA256.
//! Recovery requires the owner's passphrase. The app does not store it.
#![cfg(windows)]
use sha2::{Digest, Sha256};
use windows::{core::PCWSTR, Win32::Security::Cryptography::*};

pub const MAGIC: &[u8; 8] = b"XLBKENC1";
pub const MAX_PLAINTEXT: usize = 128 * 1024 * 1024;
/// Also for a password that is too short: every backup has a longer one.
pub const WRONG_PASSWORD: &str = "Wrong password, or the file is damaged.";
const KDF_ROUNDS: u64 = 350_000;
const SALT: usize = 16;
const NONCE: usize = 12;
const TAG: usize = 16;
const HEADER: usize = 8 + SALT + NONCE + TAG;
struct Algorithm(BCRYPT_ALG_HANDLE);
impl Drop for Algorithm {
    fn drop(&mut self) {
        unsafe {
            let _ = BCryptCloseAlgorithmProvider(self.0, 0);
        }
    }
}
struct Key(BCRYPT_KEY_HANDLE);
impl Drop for Key {
    fn drop(&mut self) {
        unsafe {
            let _ = BCryptDestroyKey(self.0);
        }
    }
}
fn ok(status: windows::Win32::Foundation::NTSTATUS, what: &str) -> Result<(), String> {
    if status.0 >= 0 {
        Ok(())
    } else {
        Err(format!("Windows encryption provider rejected {what}"))
    }
}
fn random(buf: &mut [u8]) -> Result<(), String> {
    ok(
        unsafe { BCryptGenRandom(None, buf, BCRYPT_USE_SYSTEM_PREFERRED_RNG) },
        "secure random bytes",
    )
}
fn algorithm(name: PCWSTR, hmac: bool) -> Result<Algorithm, String> {
    let mut h = BCRYPT_ALG_HANDLE::default();
    ok(
        unsafe {
            BCryptOpenAlgorithmProvider(
                &mut h,
                name,
                PCWSTR::null(),
                if hmac {
                    BCRYPT_ALG_HANDLE_HMAC_FLAG
                } else {
                    BCRYPT_OPEN_ALGORITHM_PROVIDER_FLAGS(0)
                },
            )
        },
        "algorithm",
    )?;
    Ok(Algorithm(h))
}
fn passphrase_fits(password: &str) -> bool {
    password.chars().count() >= 14 && password.len() <= 256
}
fn derive(password: &str, salt: &[u8]) -> Result<[u8; 32], String> {
    if !passphrase_fits(password) {
        return Err("Backup recovery passphrase must have 14–256 characters".into());
    }
    let h = algorithm(BCRYPT_SHA256_ALGORITHM, true)?;
    let mut key = [0u8; 32];
    ok(
        unsafe {
            BCryptDeriveKeyPBKDF2(
                h.0,
                Some(password.as_bytes()),
                Some(salt),
                KDF_ROUNDS,
                &mut key,
                0,
            )
        },
        "PBKDF2",
    )?;
    Ok(key)
}
fn aes(key: &[u8; 32]) -> Result<(Algorithm, Key), String> {
    let h = algorithm(BCRYPT_AES_ALGORITHM, false)?;
    let wide: Vec<u16> = "ChainingModeGCM".encode_utf16().chain(Some(0)).collect();
    let bytes = unsafe { std::slice::from_raw_parts(wide.as_ptr().cast::<u8>(), wide.len() * 2) };
    ok(
        unsafe { BCryptSetProperty(BCRYPT_HANDLE(h.0 .0), BCRYPT_CHAINING_MODE, bytes, 0) },
        "AES GCM mode",
    )?;
    let mut handle = BCRYPT_KEY_HANDLE::default();
    ok(
        unsafe { BCryptGenerateSymmetricKey(h.0, &mut handle, None, key, 0) },
        "AES key",
    )?;
    Ok((h, Key(handle)))
}
fn cipher(
    password: &str,
    salt: &[u8],
    nonce: &mut [u8; NONCE],
    tag: &mut [u8; TAG],
    body: &[u8],
    decrypt: bool,
) -> Result<Vec<u8>, String> {
    let mut key = derive(password, salt)?;
    let (_h, handle) = aes(&key)?;
    key.fill(0);
    let mut info = BCRYPT_AUTHENTICATED_CIPHER_MODE_INFO {
        cbSize: std::mem::size_of::<BCRYPT_AUTHENTICATED_CIPHER_MODE_INFO>() as u32,
        dwInfoVersion: BCRYPT_AUTHENTICATED_CIPHER_MODE_INFO_VERSION,
        pbNonce: nonce.as_mut_ptr(),
        cbNonce: NONCE as u32,
        pbTag: tag.as_mut_ptr(),
        cbTag: TAG as u32,
        ..Default::default()
    };
    let mut output = vec![0u8; body.len()];
    let mut count = 0u32;
    let status = if decrypt {
        unsafe {
            BCryptDecrypt(
                handle.0,
                Some(body),
                Some((&mut info as *mut BCRYPT_AUTHENTICATED_CIPHER_MODE_INFO).cast()),
                None,
                Some(&mut output),
                &mut count,
                BCRYPT_FLAGS(0),
            )
        }
    } else {
        unsafe {
            BCryptEncrypt(
                handle.0,
                Some(body),
                Some((&mut info as *mut BCRYPT_AUTHENTICATED_CIPHER_MODE_INFO).cast()),
                None,
                Some(&mut output),
                &mut count,
                BCRYPT_FLAGS(0),
            )
        }
    };
    if decrypt && status.0 < 0 {
        return Err(WRONG_PASSWORD.into());
    }
    ok(status, "authenticated encryption")?;
    if count as usize != body.len() {
        return Err("Encrypted length verification failed".into());
    }
    Ok(output)
}
pub fn encrypt(body: &[u8], passphrase: &str) -> Result<Vec<u8>, String> {
    if body.len() > MAX_PLAINTEXT {
        return Err("Verified backup is above 128 MiB; use local/USB backup".into());
    }
    let mut salt = [0u8; SALT];
    let mut nonce = [0u8; NONCE];
    let mut tag = [0u8; TAG];
    random(&mut salt)?;
    random(&mut nonce)?;
    let encrypted = cipher(passphrase, &salt, &mut nonce, &mut tag, body, false)?;
    let mut package = Vec::with_capacity(HEADER + encrypted.len());
    package.extend_from_slice(MAGIC);
    package.extend_from_slice(&salt);
    package.extend_from_slice(&nonce);
    package.extend_from_slice(&tag);
    package.extend_from_slice(&encrypted);
    Ok(package)
}
pub fn decrypt(package: &[u8], passphrase: &str) -> Result<Vec<u8>, String> {
    if package.len() < HEADER
        || package.len() > MAX_PLAINTEXT + HEADER
        || package.get(..8) != Some(MAGIC.as_slice())
    {
        return Err("Invalid XL Billing encrypted backup header".into());
    }
    if !passphrase_fits(passphrase) {
        return Err(WRONG_PASSWORD.into());
    }
    let mut nonce = [0u8; NONCE];
    let mut tag = [0u8; TAG];
    nonce.copy_from_slice(&package[24..36]);
    tag.copy_from_slice(&package[36..52]);
    cipher(
        passphrase,
        &package[8..24],
        &mut nonce,
        &mut tag,
        &package[52..],
        true,
    )
}
pub fn sha256(bytes: &[u8]) -> String {
    format!("{:x}", Sha256::digest(bytes))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn authenticated_encryption_is_portable_and_tampering_fails() {
        let body = b"SQLite synthetic only - Never live customer data";
        let encrypted = encrypt(body, "An 18+ character synthetic recovery phrase").unwrap();
        assert_eq!(&encrypted[..8], MAGIC);
        assert_ne!(&encrypted[52..], body);
        assert_eq!(
            decrypt(&encrypted, "An 18+ character synthetic recovery phrase").unwrap(),
            body
        );
        for wrong in ["An 18+ character wrong recovery phrase", "short"] {
            assert_eq!(decrypt(&encrypted, wrong).unwrap_err(), WRONG_PASSWORD);
        }
        let mut tampered = encrypted.clone();
        *tampered.last_mut().unwrap() ^= 1;
        assert_eq!(
            decrypt(&tampered, "An 18+ character synthetic recovery phrase").unwrap_err(),
            WRONG_PASSWORD
        );
    }
    #[test]
    fn rejects_short_or_malformed_ciphertexts() {
        assert!(encrypt(b"synthetic", "short").is_err());
        assert!(decrypt(b"not a backup", "long enough passphrase").is_err());
        assert_ne!(
            encrypt(b"same payload", "long enough passphrase").unwrap(),
            encrypt(b"same payload", "long enough passphrase").unwrap()
        );
    }
}
