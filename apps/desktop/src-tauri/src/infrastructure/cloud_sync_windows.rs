//! Native OneDrive metadata. Only public Windows file and account metadata is read.
use crate::application::cloud_backup::{CloudRoot, SyncProbe};
use std::path::Path;

pub struct NativeSyncProbe;

#[cfg(all(
    windows,
    feature = "desktop",
    feature = "test-support",
    feature = "update-transport"
))]
pub(crate) use native::configured_one_drive_folders;

#[cfg(not(all(windows, feature = "desktop")))]
impl SyncProbe for NativeSyncProbe {
    fn roots(&self) -> Vec<CloudRoot> {
        Vec::new()
    }

    fn registered(&self, _root: &Path, _path: &Path) -> bool {
        false
    }

    fn flags(&self, _path: &Path) -> Option<u32> {
        None
    }

    fn online_only(&self, _path: &Path) -> bool {
        false
    }

    fn free_bytes(&self, _path: &Path) -> Option<u64> {
        None
    }
}

#[cfg(all(windows, feature = "desktop"))]
mod native {
    use super::*;
    use sha2::{Digest, Sha256};
    use std::{
        env,
        ffi::OsStr,
        fs::{self, OpenOptions},
        mem::size_of,
        os::windows::{ffi::OsStrExt, fs::OpenOptionsExt, io::AsRawHandle},
        path::PathBuf,
    };
    use windows::{
        core::{PCWSTR, PWSTR},
        Win32::{
            Foundation::{ERROR_NO_MORE_ITEMS, ERROR_SUCCESS, HANDLE},
            Storage::{
                CloudFilters::{
                    CfGetPlaceholderStateFromAttributeTag, CfGetSyncRootInfoByPath,
                    CF_SYNC_ROOT_BASIC_INFO, CF_SYNC_ROOT_INFO_BASIC,
                },
                FileSystem::{
                    FileAttributeTagInfo, GetDiskFreeSpaceExW, GetFileInformationByHandleEx,
                    FILE_ADD_FILE, FILE_ATTRIBUTE_TAG_INFO, FILE_FLAG_BACKUP_SEMANTICS,
                    FILE_FLAG_OPEN_REPARSE_POINT, FILE_READ_ATTRIBUTES,
                },
            },
            System::Registry::{
                RegCloseKey, RegEnumKeyExW, RegGetValueW, RegOpenKeyExW, HKEY, HKEY_CURRENT_USER,
                KEY_READ, RRF_RT_REG_SZ,
            },
        },
    };

    fn wide(value: &OsStr) -> Vec<u16> {
        value.encode_wide().chain(Some(0)).collect()
    }

    fn root_identity(path: &Path) -> Option<i64> {
        let input = wide(path.as_os_str());
        let mut info = CF_SYNC_ROOT_BASIC_INFO::default();
        // The input string and typed output buffer are kept valid for this call.
        unsafe {
            CfGetSyncRootInfoByPath(
                PCWSTR(input.as_ptr()),
                CF_SYNC_ROOT_INFO_BASIC,
                (&mut info as *mut CF_SYNC_ROOT_BASIC_INFO).cast(),
                size_of::<CF_SYNC_ROOT_BASIC_INFO>() as u32,
                None,
            )
        }
        .ok()?;
        Some(info.SyncRootFileId)
    }

    const EXPOSE_PLACEHOLDERS: i8 = 2;

    #[link(name = "ntdll")]
    extern "system" {
        fn RtlSetThreadPlaceholderCompatibilityMode(mode: i8) -> i8;
    }

    struct PlaceholderMode(i8);

    impl PlaceholderMode {
        fn expose() -> Option<Self> {
            // Windows can hide cloud placeholder attributes from desktop apps.
            let previous = unsafe { RtlSetThreadPlaceholderCompatibilityMode(EXPOSE_PLACEHOLDERS) };
            (previous >= 0).then(|| Self(previous))
        }
    }

    impl Drop for PlaceholderMode {
        fn drop(&mut self) {
            // This guard is used only within the synchronous metadata read.
            let _ = unsafe { RtlSetThreadPlaceholderCompatibilityMode(self.0) };
        }
    }

    #[cfg(test)]
    #[test]
    fn metadata_read_restores_placeholder_compatibility_mode() {
        const DISGUISE_PLACEHOLDERS: i8 = 1;
        let _original = PlaceholderMode::expose().expect("Windows should expose placeholders");
        assert_eq!(
            unsafe { RtlSetThreadPlaceholderCompatibilityMode(DISGUISE_PLACEHOLDERS) },
            EXPOSE_PLACEHOLDERS
        );
        let folder = tempfile::tempdir().unwrap();
        assert!(tag_info(&folder.path().join("missing")).is_none());
        assert_eq!(
            unsafe { RtlSetThreadPlaceholderCompatibilityMode(EXPOSE_PLACEHOLDERS) },
            DISGUISE_PLACEHOLDERS
        );
    }

    fn tag_info(path: &Path) -> Option<FILE_ATTRIBUTE_TAG_INFO> {
        let _mode = PlaceholderMode::expose()?;
        let file = OpenOptions::new()
            .access_mode(FILE_READ_ATTRIBUTES.0)
            .share_mode(7)
            .custom_flags((FILE_FLAG_OPEN_REPARSE_POINT | FILE_FLAG_BACKUP_SEMANTICS).0)
            .open(path)
            .ok()?;
        let mut info = FILE_ATTRIBUTE_TAG_INFO::default();
        // OPEN_REPARSE_POINT and metadata-only access avoid recalling payloads.
        unsafe {
            GetFileInformationByHandleEx(
                HANDLE(file.as_raw_handle()),
                FileAttributeTagInfo,
                (&mut info as *mut FILE_ATTRIBUTE_TAG_INFO).cast(),
                size_of::<FILE_ATTRIBUTE_TAG_INFO>() as u32,
            )
        }
        .ok()?;
        Some(info)
    }

    struct Key(HKEY);

    impl Drop for Key {
        fn drop(&mut self) {
            // This handle is owned by Key and came from a successful open.
            let _ = unsafe { RegCloseKey(self.0) };
        }
    }

    fn open(parent: HKEY, name: &OsStr) -> Option<Key> {
        let name = wide(name);
        let mut key = HKEY::default();
        (unsafe { RegOpenKeyExW(parent, PCWSTR(name.as_ptr()), None, KEY_READ, &mut key) }
            == ERROR_SUCCESS)
            .then_some(Key(key))
    }

    fn string(key: &Key, name: &str) -> Option<String> {
        let name = wide(OsStr::new(name));
        let mut data = [0u16; 4096];
        let mut bytes = size_of::<[u16; 4096]>() as u32;
        let result = unsafe {
            RegGetValueW(
                key.0,
                PCWSTR::null(),
                PCWSTR(name.as_ptr()),
                RRF_RT_REG_SZ,
                None,
                Some(data.as_mut_ptr().cast()),
                Some(&mut bytes),
            )
        };
        if result != ERROR_SUCCESS || bytes < 2 || bytes % 2 != 0 {
            return None;
        }
        let value = String::from_utf16(data.get(..(bytes as usize / 2 - 1))?).ok()?;
        (!value.is_empty() && !value.contains('\0')).then_some(value)
    }

    fn accounts() -> Vec<(PathBuf, Option<String>, String)> {
        let Some(registry) = open(
            HKEY_CURRENT_USER,
            OsStr::new(r"Software\Microsoft\OneDrive\Accounts"),
        ) else {
            return Vec::new();
        };
        let mut result = Vec::new();
        for index in 0..128 {
            let mut name = [0u16; 256];
            let mut length = name.len() as u32;
            let code = unsafe {
                RegEnumKeyExW(
                    registry.0,
                    index,
                    Some(PWSTR(name.as_mut_ptr())),
                    &mut length,
                    None,
                    None,
                    None,
                    None,
                )
            };
            if code == ERROR_NO_MORE_ITEMS {
                break;
            }
            if code != ERROR_SUCCESS {
                continue;
            }
            let Ok(kind) = String::from_utf16(&name[..length as usize]) else {
                continue;
            };
            let Some(account) = open(registry.0, OsStr::new(&kind)) else {
                continue;
            };
            if let Some(folder) = string(&account, "UserFolder") {
                let label = if kind.eq_ignore_ascii_case("Personal") {
                    "Personal"
                } else {
                    "Work"
                };
                result.push((folder.into(), string(&account, "UserEmail"), label.into()));
            }
        }
        result
    }

    const ONEDRIVE_FOLDER_VARS: [&str; 3] = ["OneDrive", "OneDriveConsumer", "OneDriveCommercial"];

    // Avoid sensitive config output and exclude known folders even when they
    // currently have no active Cloud Files registration.
    #[cfg(all(feature = "test-support", feature = "update-transport"))]
    pub(crate) fn configured_one_drive_folders() -> impl Iterator<Item = PathBuf> {
        ONEDRIVE_FOLDER_VARS
            .into_iter()
            .filter_map(env::var_os)
            .map(PathBuf::from)
            .chain(accounts().into_iter().map(|(folder, _, _)| folder))
    }

    impl SyncProbe for NativeSyncProbe {
        fn roots(&self) -> Vec<CloudRoot> {
            let suggested = ONEDRIVE_FOLDER_VARS
                .into_iter()
                .filter_map(env::var_os)
                .filter_map(|p| fs::canonicalize(p).ok())
                .collect::<Vec<_>>();
            let mut roots = accounts()
                .into_iter()
                .filter_map(|(folder, identity, kind)| {
                    let identity = identity?;
                    let path = fs::canonicalize(folder).ok()?;
                    root_identity(&path)?;
                    let mut hash = Sha256::new();
                    hash.update(kind.as_bytes());
                    hash.update([0]);
                    hash.update(identity.to_ascii_lowercase());
                    hash.update([0]);
                    hash.update(path.to_string_lossy().as_bytes());
                    Some(CloudRoot {
                        id: format!("{:x}", hash.finalize()),
                        folder: path,
                        label: format!("{kind} · {identity}"),
                    })
                })
                .collect::<Vec<_>>();
            roots.sort_by_key(|root| (!suggested.contains(&root.folder), root.id.clone()));
            roots.dedup_by(|a, b| a.id == b.id);
            roots
        }

        fn registered(&self, root: &Path, path: &Path) -> bool {
            root_identity(root).is_some_and(|id| root_identity(path) == Some(id))
        }

        fn flags(&self, path: &Path) -> Option<u32> {
            let info = tag_info(path)?;
            Some(unsafe {
                CfGetPlaceholderStateFromAttributeTag(info.FileAttributes, info.ReparseTag).0 as u32
            })
        }

        fn online_only(&self, path: &Path) -> bool {
            const RECALL: u32 = 0x0000_1000 | 0x0004_0000 | 0x0040_0000;
            tag_info(path).is_some_and(|info| info.FileAttributes & RECALL != 0)
        }

        fn folder_writable(&self, path: &Path) -> bool {
            OpenOptions::new()
                .access_mode(FILE_ADD_FILE.0)
                .share_mode(7)
                .custom_flags(FILE_FLAG_BACKUP_SEMANTICS.0)
                .open(path)
                .is_ok()
        }

        fn free_bytes(&self, path: &Path) -> Option<u64> {
            let input = wide(path.as_os_str());
            let mut result = 0;
            unsafe { GetDiskFreeSpaceExW(PCWSTR(input.as_ptr()), Some(&mut result), None, None) }
                .ok()?;
            Some(result)
        }
    }
}
