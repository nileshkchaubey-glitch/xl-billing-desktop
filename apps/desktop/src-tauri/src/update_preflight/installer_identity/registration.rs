use super::{
    files::User,
    IdentityError::{
        self, AmbiguousRegistration, InvalidRegistration, MissingRegistration,
        UnsupportedInstallation,
    },
    EXECUTABLE, PRODUCT, UNINSTALLER,
};
use std::{
    ffi::{OsStr, OsString},
    os::windows::ffi::OsStringExt,
    path::{Path, PathBuf},
};
use windows::{
    core::{w, PCWSTR},
    Win32::{
        Foundation::{
            ERROR_FILE_NOT_FOUND, ERROR_NO_MORE_ITEMS, ERROR_PATH_NOT_FOUND, ERROR_SUCCESS, HANDLE,
        },
        Security::Authorization::SE_REGISTRY_KEY,
        System::Registry::{
            RegCloseKey, RegEnumKeyExW, RegOpenCurrentUser, RegOpenKeyExW, RegQueryValueExW, HKEY,
            HKEY_LOCAL_MACHINE, KEY_READ, KEY_WOW64_32KEY, KEY_WOW64_64KEY, REG_OPTION_OPEN_LINK,
            REG_SAM_FLAGS, REG_SZ, REG_VALUE_TYPE,
        },
    },
};

// The pinned Tauri NSIS template keys by product and manufacturer. The
// bundle identifier is used elsewhere, including app data, not as the key.
const UNINSTALL_PARENT: PCWSTR = w!(r"Software\Microsoft\Windows\CurrentVersion\Uninstall");
const UNINSTALL_KEY: PCWSTR = w!(r"Software\Microsoft\Windows\CurrentVersion\Uninstall\XL Billing");
const DESTINATION_KEY: PCWSTR = w!(r"Software\xlbilling\XL Billing");

struct Key(HKEY);

impl Drop for Key {
    fn drop(&mut self) {
        let _ = unsafe { RegCloseKey(self.0) };
    }
}

// Tauri also searches machine uninstall records for an earlier WiX package
// under a GUID. Refuse any competing uninstall record for this product.
fn reject_other_entries(
    root: HKEY,
    view: REG_SAM_FLAGS,
    allow_current_product_key: bool,
) -> Result<(), IdentityError> {
    let Some(parent) = Key::open(root, UNINSTALL_PARENT, view)? else {
        return Ok(());
    };
    for index in 0..4096 {
        let mut name = [0u16; 256];
        let mut length = name.len() as u32;
        match unsafe {
            RegEnumKeyExW(
                parent.0,
                index,
                Some(windows::core::PWSTR(name.as_mut_ptr())),
                &mut length,
                None,
                None,
                None,
                None,
            )
        } {
            ERROR_NO_MORE_ITEMS => return Ok(()),
            ERROR_SUCCESS if (length as usize) < name.len() => {}
            _ => return Err(InvalidRegistration),
        }
        if allow_current_product_key
            && String::from_utf16_lossy(&name[..length as usize]).eq_ignore_ascii_case(PRODUCT)
        {
            continue;
        }
        let child = Key::open(parent.0, PCWSTR(name.as_ptr()), view)?.ok_or(InvalidRegistration)?;
        if child.has_value(w!("SymbolicLinkValue"))? {
            return Err(InvalidRegistration);
        }
        if child.has_value(w!("DisplayName"))?
            && child
                .value(w!("DisplayName"))?
                .to_string_lossy()
                .eq_ignore_ascii_case(PRODUCT)
        {
            return Err(AmbiguousRegistration);
        }
    }
    Err(InvalidRegistration)
}

impl Key {
    fn open(root: HKEY, name: PCWSTR, view: REG_SAM_FLAGS) -> Result<Option<Self>, IdentityError> {
        let mut key = HKEY::default();
        // Open the named key itself so a final registry link cannot stand in for it.
        match unsafe {
            RegOpenKeyExW(
                root,
                name,
                Some(REG_OPTION_OPEN_LINK.0),
                KEY_READ | view,
                &mut key,
            )
        } {
            ERROR_SUCCESS => Ok(Some(Self(key))),
            ERROR_FILE_NOT_FOUND | ERROR_PATH_NOT_FOUND => Ok(None),
            _ => Err(InvalidRegistration),
        }
    }

    fn current_user() -> Result<Self, IdentityError> {
        let mut key = HKEY::default();
        unsafe { RegOpenCurrentUser(KEY_READ.0, &mut key) }
            .ok()
            .map_err(|_| InvalidRegistration)?;
        Ok(Self(key))
    }

    fn value(&self, name: PCWSTR) -> Result<OsString, IdentityError> {
        // RegQueryValueExW preserves the actual registry type and bytes,
        // including a malformed or missing terminator.
        let mut kind = REG_VALUE_TYPE::default();
        let mut buffer = vec![0u16; 32_768];
        let mut bytes = size_of_val(buffer.as_slice()) as u32;
        unsafe {
            RegQueryValueExW(
                self.0,
                name,
                None,
                Some(&mut kind),
                Some(buffer.as_mut_ptr().cast()),
                Some(&mut bytes),
            )
        }
        .ok()
        .map_err(|_| InvalidRegistration)?;
        decode_value(kind, bytes, &buffer)
    }

    fn has_value(&self, name: PCWSTR) -> Result<bool, IdentityError> {
        let mut bytes = 0;
        match unsafe { RegQueryValueExW(self.0, name, None, None, None, Some(&mut bytes)) } {
            ERROR_SUCCESS => Ok(true),
            ERROR_FILE_NOT_FOUND => Ok(false),
            _ => Err(InvalidRegistration),
        }
    }
}

fn decode_value(
    kind: REG_VALUE_TYPE,
    bytes: u32,
    value: &[u16],
) -> Result<OsString, IdentityError> {
    if kind != REG_SZ || bytes % 2 != 0 {
        return Err(InvalidRegistration);
    }
    let payload = value.get(..bytes as usize / 2).ok_or(InvalidRegistration)?;
    match payload.split_last() {
        Some((&0, text)) if !text.is_empty() && !text.contains(&0) => Ok(OsString::from_wide(text)),
        _ => Err(InvalidRegistration),
    }
}

pub(super) struct Registration {
    pub(super) saved_directory: PathBuf,
    pub(super) install_location: OsString,
    pub(super) display_icon: OsString,
    pub(super) uninstall_string: OsString,
    pub(super) binary: OsString,
    pub(super) name: OsString,
    pub(super) version: OsString,
    pub(super) publisher_label: OsString,
}

impl Registration {
    pub(super) fn read(user: &User) -> Result<Self, IdentityError> {
        for view in [KEY_WOW64_64KEY, KEY_WOW64_32KEY] {
            for key in [UNINSTALL_KEY, DESTINATION_KEY] {
                if Key::open(HKEY_LOCAL_MACHINE, key, view)?.is_some() {
                    return Err(AmbiguousRegistration);
                }
            }
            reject_other_entries(HKEY_LOCAL_MACHINE, view, false)?;
        }
        let current = Key::current_user()?;
        // HKCU\Software is shared across registry views for these keys.
        let uninstall =
            Key::open(current.0, UNINSTALL_KEY, KEY_WOW64_64KEY)?.ok_or(MissingRegistration)?;
        let destination =
            Key::open(current.0, DESTINATION_KEY, KEY_WOW64_64KEY)?.ok_or(MissingRegistration)?;
        reject_other_entries(current.0, KEY_WOW64_64KEY, true)?;
        for key in [&uninstall, &destination] {
            if key.has_value(w!("SymbolicLinkValue"))? {
                return Err(InvalidRegistration);
            }
            user.check_owner(HANDLE(key.0 .0), SE_REGISTRY_KEY)?;
        }
        // "both" writes a MultiUser mode flag. It is outside this scope.
        if uninstall.has_value(w!("CurrentUser"))? || uninstall.has_value(w!("AllUsers"))? {
            return Err(AmbiguousRegistration);
        }
        Ok(Self {
            saved_directory: destination.value(PCWSTR::null())?.into(),
            install_location: uninstall.value(w!("InstallLocation"))?,
            display_icon: uninstall.value(w!("DisplayIcon"))?,
            uninstall_string: uninstall.value(w!("UninstallString"))?,
            binary: uninstall.value(w!("MainBinaryName"))?,
            name: uninstall.value(w!("DisplayName"))?,
            version: uninstall.value(w!("DisplayVersion"))?,
            publisher_label: uninstall.value(w!("Publisher"))?,
        })
    }

    pub(super) fn check(&self, supported: &Path, running: &Path) -> Result<(), IdentityError> {
        if self.saved_directory.as_os_str() != supported.as_os_str()
            || running.as_os_str() != supported.join(EXECUTABLE).as_os_str()
        {
            return Err(UnsupportedInstallation);
        }
        if self.install_location != quoted(supported.as_os_str())
            || self.display_icon != quoted(running.as_os_str())
            || self.uninstall_string != quoted(supported.join(UNINSTALLER).as_os_str())
            || self.binary != EXECUTABLE
            || self.name != PRODUCT
            || self.version != env!("CARGO_PKG_VERSION")
            || self.publisher_label != "xlbilling"
        {
            return Err(InvalidRegistration);
        }
        Ok(())
    }
}

fn quoted(path: &OsStr) -> OsString {
    let mut quoted = OsString::from("\"");
    quoted.push(path);
    quoted.push("\"");
    quoted
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::update_preflight::installer_identity::files::wide;
    use windows::Win32::System::Registry::REG_EXPAND_SZ;

    #[test]
    fn registry_reads_current_user_and_refuses_missing_key() {
        let registry = Key::current_user().unwrap();
        let missing = wide(format!(
            r"Software\XL-Authority-Test-{}",
            uuid::Uuid::new_v4()
        ));
        assert!(
            Key::open(registry.0, PCWSTR(missing.as_ptr()), KEY_WOW64_64KEY)
                .unwrap()
                .is_none()
        );
    }

    #[test]
    fn registry_strings_require_exact_type_and_nul() {
        let text = wide("installation");
        let size = size_of_val(text.as_slice()) as u32;
        assert_eq!(decode_value(REG_SZ, size, &text).unwrap(), "installation");
        assert_eq!(
            decode_value(REG_EXPAND_SZ, size, &text),
            Err(InvalidRegistration)
        );
        assert_eq!(
            decode_value(REG_SZ, size - 2, &text),
            Err(InvalidRegistration)
        );
        assert_eq!(
            decode_value(REG_SZ, size - 1, &text),
            Err(InvalidRegistration)
        );
        assert_eq!(
            decode_value(REG_SZ, 8, &[65, 0, 66, 0]),
            Err(InvalidRegistration)
        );
    }
}
