use super::{
    files::{wide, PinnedFile},
    ApprovedPublisher,
    IdentityError::{self, PublisherMismatch, PublisherUntrusted},
};
use sha2::{Digest, Sha256};
use std::ffi::c_void;
use windows::{
    core::{BOOL, PCWSTR},
    Win32::{
        Foundation::{HANDLE, HWND},
        Security::WinTrust::{
            WTHelperGetProvCertFromChain, WinVerifyTrust, CRYPT_PROVIDER_SGNR,
            WINTRUST_ACTION_GENERIC_VERIFY_V2, WINTRUST_DATA, WINTRUST_DATA_0, WINTRUST_FILE_INFO,
            WINTRUST_SIGNATURE_SETTINGS, WSS_GET_SECONDARY_SIG_COUNT, WSS_VERIFY_SPECIFIC,
            WTD_CACHE_ONLY_URL_RETRIEVAL, WTD_CHOICE_FILE, WTD_DISABLE_MD2_MD4,
            WTD_REVOCATION_CHECK_CHAIN_EXCLUDE_ROOT, WTD_REVOKE_WHOLECHAIN, WTD_STATEACTION_CLOSE,
            WTD_STATEACTION_VERIFY, WTD_UICONTEXT_INSTALL, WTD_UI_NONE,
        },
    },
};

// The generated bindings expose CRYPT_PROVIDER_DATA only with the catalog
// and SIP features. The provider pointer is opaque here.
#[link(name = "wintrust")]
extern "system" {
    fn WTHelperProvDataFromStateData(state: HANDLE) -> *mut c_void;
    fn WTHelperGetProvSignerFromChain(
        provider: *mut c_void,
        signer: u32,
        countersigner: BOOL,
        countersigner_index: u32,
    ) -> *mut CRYPT_PROVIDER_SGNR;
}

pub(super) fn trusted_leaf(file: &PinnedFile) -> Result<[u8; 32], IdentityError> {
    let name = wide(file.path());
    let mut file_info = WINTRUST_FILE_INFO {
        cbStruct: size_of::<WINTRUST_FILE_INFO>() as u32,
        pcwszFilePath: PCWSTR(name.as_ptr()),
        hFile: file.handle(),
        ..Default::default()
    };
    let mut signatures = WINTRUST_SIGNATURE_SETTINGS {
        cbStruct: size_of::<WINTRUST_SIGNATURE_SETTINGS>() as u32,
        dwFlags: WSS_GET_SECONDARY_SIG_COUNT | WSS_VERIFY_SPECIFIC,
        ..Default::default()
    };
    let mut trust = WINTRUST_DATA {
        cbStruct: size_of::<WINTRUST_DATA>() as u32,
        dwUIChoice: WTD_UI_NONE,
        fdwRevocationChecks: WTD_REVOKE_WHOLECHAIN,
        dwUnionChoice: WTD_CHOICE_FILE,
        Anonymous: WINTRUST_DATA_0 {
            pFile: &mut file_info,
        },
        dwStateAction: WTD_STATEACTION_VERIFY,
        dwProvFlags: WTD_CACHE_ONLY_URL_RETRIEVAL
            | WTD_REVOCATION_CHECK_CHAIN_EXCLUDE_ROOT
            | WTD_DISABLE_MD2_MD4,
        dwUIContext: WTD_UICONTEXT_INSTALL,
        pSignatureSettings: &mut signatures,
        ..Default::default()
    };
    // The held file and its full path name the same immutable bytes. No
    // catalog fallback, UI or network retrieval is requested.
    let result = trust_call(&mut trust);
    let leaf =
        if result == 0 && signatures.cSecondarySigs == 0 && signatures.dwVerifiedSigIndex == 0 {
            leaf_certificate_digest(trust.hWVTStateData)
        } else {
            Err(PublisherUntrusted)
        };
    // Release provider state on both success and failure.
    trust.dwStateAction = WTD_STATEACTION_CLOSE;
    if trust_call(&mut trust) != 0 {
        return Err(PublisherUntrusted);
    }
    leaf
}

fn trust_call(trust: &mut WINTRUST_DATA) -> i32 {
    let mut action = WINTRUST_ACTION_GENERIC_VERIFY_V2;
    // Pointers in trust refer to live input and output structures for both calls.
    // WinVerifyTrust returns a LONG; only exactly zero is success.
    unsafe {
        WinVerifyTrust(
            HWND::default(),
            &mut action,
            (trust as *mut WINTRUST_DATA).cast(),
        )
    }
}

fn leaf_certificate_digest(state: HANDLE) -> Result<[u8; 32], IdentityError> {
    if state.is_invalid() {
        return Err(PublisherUntrusted);
    }
    // These Windows-owned structures and certificate bytes live until CLOSE.
    // Read the selected code signer, never a timestamp countersigner.
    unsafe {
        let provider = WTHelperProvDataFromStateData(state);
        if provider.is_null() {
            return Err(PublisherUntrusted);
        }
        let signer = WTHelperGetProvSignerFromChain(provider, 0, false.into(), 0);
        if signer.is_null()
            || (*signer).dwError != 0
            || !WTHelperGetProvSignerFromChain(provider, 1, false.into(), 0).is_null()
        {
            return Err(PublisherUntrusted);
        }
        let leaf = WTHelperGetProvCertFromChain(signer, 0);
        let leaf = leaf.as_ref().ok_or(PublisherUntrusted)?;
        let cert = leaf.pCert.as_ref().ok_or(PublisherUntrusted)?;
        if leaf.dwError != 0
            || leaf.fTestCert.as_bool()
            || leaf.fSelfSigned.as_bool()
            || cert.pbCertEncoded.is_null()
            || !(1..=65_536).contains(&cert.cbCertEncoded)
        {
            return Err(PublisherUntrusted);
        }
        let der = std::slice::from_raw_parts(cert.pbCertEncoded, cert.cbCertEncoded as usize);
        Ok(Sha256::digest(der).into())
    }
}

pub(super) fn check_pin(
    actual: [u8; 32],
    approved: &ApprovedPublisher,
) -> Result<(), IdentityError> {
    if actual != approved.certificate_sha256 {
        return Err(PublisherMismatch);
    }
    Ok(())
}
