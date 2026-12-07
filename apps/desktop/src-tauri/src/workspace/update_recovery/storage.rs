pub(super) const UNAVAILABLE: &str = "Cannot verify the backup drive.";
pub(super) const CHANGED: &str = "The backup drive changed. Check again.";
use crate::{
    application::backups::{DATABASE_FILE, MANIFEST_FILE},
    infrastructure::cloud_sync_windows::configured_one_drive_folders,
};
#[cfg(feature = "test-support")]
use crate::{
    application::cloud_backup::SyncProbe, infrastructure::cloud_sync_windows::NativeSyncProbe,
};
use std::{
    ffi::{c_void, OsString},
    fs::{File, OpenOptions},
    os::windows::{
        ffi::OsStringExt,
        fs::{MetadataExt, OpenOptionsExt},
        io::AsRawHandle,
    },
    path::{Path, PathBuf},
};
use uuid::Uuid;
use windows::Win32::{
    Foundation::{ERROR_CLOUD_FILE_NOT_UNDER_SYNC_ROOT, ERROR_NOT_A_CLOUD_FILE, HANDLE},
    Storage::{
        CloudFilters::{
            CfGetSyncRootInfoByHandle, CF_SYNC_ROOT_BASIC_INFO, CF_SYNC_ROOT_INFO_BASIC,
        },
        FileSystem::{
            FileIdInfo, GetFileInformationByHandleEx, GetFinalPathNameByHandleW,
            FILE_ATTRIBUTE_REPARSE_POINT, FILE_FLAG_BACKUP_SEMANTICS, FILE_FLAG_OPEN_REPARSE_POINT,
            FILE_ID_INFO, FILE_READ_ATTRIBUTES, FILE_SHARE_DELETE, FILE_SHARE_READ,
            FILE_SHARE_WRITE, VOLUME_NAME_GUID,
        },
    },
};

#[derive(Clone, Debug, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
#[serde(deny_unknown_fields)]
pub(super) struct Medium {
    #[serde(with = "volume_serde")]
    pub(super) volume: Uuid,
    pub(super) disk: u32,
    pub(super) serial: String,
}

mod volume_serde {
    use serde::{Deserialize, Deserializer, Serializer};
    use uuid::Uuid;

    pub(super) fn serialize<S: Serializer>(
        volume: &Uuid,
        serializer: S,
    ) -> Result<S::Ok, S::Error> {
        serializer.serialize_str(&volume.to_string())
    }

    pub(super) fn deserialize<'de, D: Deserializer<'de>>(
        deserializer: D,
    ) -> Result<Uuid, D::Error> {
        Uuid::parse_str(&String::deserialize(deserializer)?).map_err(serde::de::Error::custom)
    }
}

pub(super) trait Probe {
    #[cfg(feature = "test-support")]
    type Directory;
    type Payload;

    #[cfg(feature = "test-support")]
    fn open_destination(&self, path: &Path) -> Result<Self::Directory, String>;
    #[cfg(feature = "test-support")]
    fn destination_path<'a>(&self, directory: &'a Self::Directory) -> &'a Path;
    #[cfg(feature = "test-support")]
    fn destination_medium(&self, directory: &Self::Directory) -> Result<Medium, String>;
    fn source_medium(&self, path: &Path) -> Result<Medium, String>;
    #[cfg(feature = "test-support")]
    fn available(&self, directory: &Self::Directory) -> Result<u64, String>;
    fn pin_payload(&self, path: &Path) -> Result<Self::Payload, String>;
    fn payload_medium(&self, payload: &Self::Payload) -> Result<Medium, String>;
}

pub(super) struct Entry {
    handle: File,
    path: PathBuf,
    id: FILE_ID_INFO,
}

#[cfg(feature = "test-support")]
pub(super) struct Directory {
    entry: Entry,
    _parents: Vec<Entry>,
}

pub(super) struct Payload {
    directory: Entry,
    files: [Entry; 2],
}

pub(super) struct WindowsStorage;

impl Probe for WindowsStorage {
    #[cfg(feature = "test-support")]
    type Directory = Directory;
    type Payload = Payload;

    #[cfg(feature = "test-support")]
    fn open_destination(&self, path: &Path) -> Result<Directory, String> {
        if !path.is_absolute() {
            return Err(UNAVAILABLE.into());
        }
        let opened = Entry::open(path, true)?;
        let mut parents = Vec::new();
        for parent in opened.path.ancestors().skip(1) {
            parents.push(Entry::open(parent, true)?);
        }
        opened.check_path(true)?;
        check_offline(&opened)?;
        Ok(Directory {
            entry: opened,
            _parents: parents,
        })
    }

    #[cfg(feature = "test-support")]
    fn destination_path<'a>(&self, directory: &'a Directory) -> &'a Path {
        &directory.entry.path
    }

    #[cfg(feature = "test-support")]
    fn destination_medium(&self, directory: &Directory) -> Result<Medium, String> {
        for parent in &directory._parents {
            parent.check_path(true)?;
        }
        directory.entry.check_path(true)?;
        check_offline(&directory.entry)?;
        medium(&directory.entry.path)
    }

    fn source_medium(&self, path: &Path) -> Result<Medium, String> {
        medium(&Entry::open(path, true)?.path)
    }

    #[cfg(feature = "test-support")]
    fn available(&self, directory: &Directory) -> Result<u64, String> {
        NativeSyncProbe
            .free_bytes(&directory.entry.path)
            .ok_or_else(|| UNAVAILABLE.into())
    }

    fn pin_payload(&self, path: &Path) -> Result<Payload, String> {
        let directory = Entry::open(path, true)?;
        if directory.path != path {
            return Err(CHANGED.into());
        }
        let files = [
            Entry::open(&directory.path.join(DATABASE_FILE), false)?,
            Entry::open(&directory.path.join(MANIFEST_FILE), false)?,
        ];
        let payload = Payload { directory, files };
        self.payload_medium(&payload)?;
        Ok(payload)
    }

    fn payload_medium(&self, payload: &Payload) -> Result<Medium, String> {
        payload.directory.check_path(true)?;
        check_offline(&payload.directory)?;
        let (_, volume) = volume_path(&payload.directory.path)?;
        for file in &payload.files {
            file.check_path(false)?;
            if file.path.parent() != Some(&payload.directory.path)
                || volume_path(&file.path)?.1 != volume
            {
                return Err(CHANGED.into());
            }
        }
        medium(&payload.directory.path)
    }
}

impl Entry {
    pub(super) fn open(path: &Path, directory: bool) -> Result<Self, String> {
        let mut options = OpenOptions::new();
        // Data access makes Windows enforce the share modes. Opening only for
        // attributes does not reserve a directory against rename.
        options
            .read(true)
            .share_mode(FILE_SHARE_READ.0 | if directory { FILE_SHARE_WRITE.0 } else { 0 })
            .custom_flags((FILE_FLAG_BACKUP_SEMANTICS | FILE_FLAG_OPEN_REPARSE_POINT).0);
        let handle = options.open(path).map_err(|_| UNAVAILABLE)?;
        let metadata = handle.metadata().map_err(|_| UNAVAILABLE)?;
        if metadata.is_dir() != directory
            || (!directory && !metadata.is_file())
            || metadata.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT.0 != 0
        {
            return Err(UNAVAILABLE.into());
        }
        let path = final_path(&handle)?;
        let mut id = FILE_ID_INFO::default();
        // The handle and correctly sized output remain valid for this call.
        unsafe {
            GetFileInformationByHandleEx(
                HANDLE(handle.as_raw_handle()),
                FileIdInfo,
                (&mut id as *mut FILE_ID_INFO).cast(),
                size_of::<FILE_ID_INFO>() as u32,
            )
        }
        .map_err(|_| UNAVAILABLE)?;
        Ok(Self { handle, path, id })
    }

    pub(super) fn check_path(&self, directory: bool) -> Result<(), String> {
        let named = Self::open(&self.path, directory)?;
        if named.id != self.id || named.path != self.path || final_path(&self.handle)? != self.path
        {
            return Err(CHANGED.into());
        }
        Ok(())
    }
}

#[cfg(all(test, feature = "test-support"))]
impl Entry {
    pub(super) fn path(&self) -> &Path {
        &self.path
    }

    pub(super) fn handle(&self) -> &File {
        &self.handle
    }
}

pub(super) fn final_path(file: &File) -> Result<PathBuf, String> {
    let mut buffer = vec![0; 32_768];
    // Normalized path from the open handle, expressed with the volume GUID.
    let count = unsafe {
        GetFinalPathNameByHandleW(HANDLE(file.as_raw_handle()), &mut buffer, VOLUME_NAME_GUID)
    } as usize;
    let name = buffer
        .get(..count)
        .filter(|_| count > 0 && count < buffer.len())
        .ok_or(UNAVAILABLE)?;
    let path = PathBuf::from(OsString::from_wide(name));
    volume_path(&path)?;
    Ok(path)
}

pub(super) fn volume_path(path: &Path) -> Result<(String, Uuid), String> {
    let name = path.to_str().ok_or(UNAVAILABLE)?;
    let (id, _) = name
        .strip_prefix(r"\\?\Volume{")
        .and_then(|name| name.split_once(r"}\"))
        .ok_or(UNAVAILABLE)?;
    let volume = Uuid::parse_str(id).map_err(|_| UNAVAILABLE)?;
    Ok((format!(r"\\?\Volume{{{id}}}"), volume))
}

fn check_offline(entry: &Entry) -> Result<(), String> {
    let mut info = CF_SYNC_ROOT_BASIC_INFO::default();
    // Only query metadata. Known sync roots and unknown errors are refusals.
    let result = unsafe {
        CfGetSyncRootInfoByHandle(
            HANDLE(entry.handle.as_raw_handle()),
            CF_SYNC_ROOT_INFO_BASIC,
            (&mut info as *mut CF_SYNC_ROOT_BASIC_INFO).cast(),
            size_of::<CF_SYNC_ROOT_BASIC_INFO>() as u32,
            None,
        )
    };
    match result {
        Err(error)
            if [ERROR_NOT_A_CLOUD_FILE, ERROR_CLOUD_FILE_NOT_UNDER_SYNC_ROOT]
                .iter()
                .any(|code| error.code() == code.to_hresult()) => {}
        _ => return Err("Choose a backup folder outside cloud sync.".into()),
    }
    // Also exclude known OneDrive account folders without relying solely on
    // current Cloud Files registration (for example, a paused client).
    exclude_sync_folders(&entry.path, configured_one_drive_folders())
}

fn exclude_sync_folders(
    path: &Path,
    roots: impl IntoIterator<Item = PathBuf>,
) -> Result<(), String> {
    let selected = PathBuf::from(path.to_str().ok_or(UNAVAILABLE)?.to_lowercase());
    for root in roots {
        // Resolve account paths even if the final component itself is a
        // junction or placeholder. Query metadata only and read no file data.
        let root = match OpenOptions::new()
            .access_mode(FILE_READ_ATTRIBUTES.0)
            .share_mode((FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE).0)
            .custom_flags(FILE_FLAG_BACKUP_SEMANTICS.0)
            .open(root)
        {
            Ok(file) => final_path(&file)?,
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => continue,
            Err(_) => return Err(UNAVAILABLE.into()),
        };
        let root = PathBuf::from(root.to_str().ok_or(UNAVAILABLE)?.to_lowercase());
        if selected.starts_with(root) {
            return Err("Choose a backup folder outside cloud sync.".into());
        }
    }
    Ok(())
}

// FILE_ANY_ACCESS queries. A failed device open, unknown bus, ambiguous
// extent or missing identity cannot prove independence. No elevation/fallback.
const IOCTL_VOLUME_GET_VOLUME_DISK_EXTENTS: u32 = 0x0056_0000;
const IOCTL_STORAGE_QUERY_PROPERTY: u32 = 0x002d_1400;

// The DISK_EXTENT begins on an 8-byte boundary within VOLUME_DISK_EXTENTS.
#[repr(C)]
#[derive(Default)]
struct VolumeExtents {
    count: u32,
    _padding: u32,
    disk: u32,
    _extent_padding: u32,
    offset: i64,
    length: i64,
}

fn medium(path: &Path) -> Result<Medium, String> {
    let (device_path, volume) = volume_path(path)?;
    let device = open_device(&device_path)?;
    let mut extents = VolumeExtents::default();
    let count = ioctl(
        &device,
        IOCTL_VOLUME_GET_VOLUME_DISK_EXTENTS,
        &[],
        (&mut extents as *mut VolumeExtents).cast(),
        size_of::<VolumeExtents>() as u32,
    )?;
    if count as usize != size_of::<VolumeExtents>()
        || extents.count != 1
        || extents.length <= 0
        || extents.offset < 0
    {
        return Err(UNAVAILABLE.into());
    }
    let disk = open_device(&format!(r"\\.\PhysicalDrive{}", extents.disk))?;
    let mut descriptor = [0u8; 4096];
    // StorageDeviceProperty, PropertyStandardQuery, zero additional parameters.
    let count = ioctl(
        &disk,
        IOCTL_STORAGE_QUERY_PROPERTY,
        &[0; 12],
        descriptor.as_mut_ptr().cast(),
        descriptor.len() as u32,
    )?;
    let bytes = descriptor.get(..count as usize).ok_or(UNAVAILABLE)?;
    Ok(Medium {
        volume,
        disk: extents.disk,
        serial: serial_number(bytes)?,
    })
}

fn serial_number(bytes: &[u8]) -> Result<String, String> {
    fn field(bytes: &[u8], offset: usize) -> Result<u32, String> {
        let field = bytes.get(offset..offset + 4).ok_or(UNAVAILABLE)?;
        Ok(u32::from_le_bytes(
            field.try_into().map_err(|_| UNAVAILABLE)?,
        ))
    }
    let size = field(bytes, 4)? as usize;
    let bus = field(bytes, 28)?;
    // ATA, USB, SATA and NVMe. Virtual, file-backed, network, RAID and
    // ambiguous buses such as SCSI do not qualify.
    if !matches!(bus, 3 | 7 | 11 | 17) {
        return Err(UNAVAILABLE.into());
    }
    let offset = field(bytes, 24)? as usize;
    if offset < 36 {
        return Err(UNAVAILABLE.into());
    }
    let serial = bytes.get(offset..size).ok_or(UNAVAILABLE)?;
    let end = serial
        .iter()
        .position(|&byte| byte == 0)
        .ok_or(UNAVAILABLE)?;
    let serial = std::str::from_utf8(&serial[..end]).map_err(|_| UNAVAILABLE)?;
    let serial = serial.trim().to_ascii_uppercase();
    if !serial
        .bytes()
        .all(|byte| byte.is_ascii_graphic() || byte == b' ')
        || !serial
            .bytes()
            .any(|byte| byte.is_ascii_alphanumeric() && byte != b'0')
    {
        return Err(UNAVAILABLE.into());
    }
    Ok(serial)
}

fn open_device(path: &str) -> Result<File, String> {
    OpenOptions::new()
        .access_mode(0)
        .share_mode(FILE_SHARE_READ.0 | FILE_SHARE_WRITE.0)
        .open(path)
        .map_err(|_| UNAVAILABLE.into())
}

#[link(name = "kernel32")]
extern "system" {
    fn DeviceIoControl(
        device: HANDLE,
        code: u32,
        input: *const c_void,
        input_len: u32,
        output: *mut c_void,
        output_len: u32,
        bytes: *mut u32,
        overlapped: *mut c_void,
    ) -> i32;
}

fn ioctl(
    file: &File,
    code: u32,
    input: &[u8],
    output: *mut c_void,
    length: u32,
) -> Result<u32, String> {
    let mut bytes = 0;
    // All buffers are initialized, sized by the caller and valid through the
    // synchronous call. The handle was opened by this process.
    let succeeded = unsafe {
        DeviceIoControl(
            HANDLE(file.as_raw_handle()),
            code,
            if input.is_empty() {
                std::ptr::null()
            } else {
                input.as_ptr().cast()
            },
            input.len() as u32,
            output,
            length,
            &mut bytes,
            std::ptr::null_mut(),
        )
    };
    if succeeded == 0 || bytes > length {
        return Err(UNAVAILABLE.into());
    }
    Ok(bytes)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[cfg(feature = "test-support")]
    use std::fs;

    #[test]
    fn independent_recovery_descriptor_rejects_virtual_ambiguous_and_incomplete_devices() {
        let mut bytes = [0u8; 64];
        bytes[4..8].copy_from_slice(&64u32.to_le_bytes());
        bytes[24..28].copy_from_slice(&36u32.to_le_bytes());
        bytes[36..46].copy_from_slice(b" disk-a1 \0");
        for bus in [0u32, 1, 8, 9, 14, 15, 16, 20] {
            bytes[28..32].copy_from_slice(&bus.to_le_bytes());
            assert!(serial_number(&bytes).is_err());
        }
        bytes[28..32].copy_from_slice(&17u32.to_le_bytes());
        assert_eq!(serial_number(&bytes).unwrap(), "DISK-A1");
        assert!(serial_number(&bytes[..43]).is_err());
        bytes[24..28].fill(0);
        assert!(serial_number(&bytes).is_err());
    }

    #[test]
    #[cfg(feature = "test-support")]
    fn independent_recovery_native_guids_and_handle_pins() {
        let temp = tempfile::tempdir().unwrap();
        let child = temp.path().join("fixture");
        fs::create_dir(&child).unwrap();
        let selected = WindowsStorage.open_destination(&child).unwrap();
        let root = Entry::open(temp.path(), true).unwrap();
        assert!(exclude_sync_folders(&selected.entry.path, [temp.path().into()]).is_err());
        assert!(exclude_sync_folders(&root.path, [child.clone()]).is_ok());
        assert_eq!(
            volume_path(&root.path).unwrap(),
            volume_path(&selected.entry.path).unwrap()
        );
        assert!(selected.entry.path.is_absolute());
        assert!(WindowsStorage
            .open_destination(&child.join("missing"))
            .is_err());
        assert!(fs::rename(&child, temp.path().join("renamed")).is_err());

        let path = selected.entry.path.join(DATABASE_FILE);
        fs::write(&path, b"synthetic bytes").unwrap();
        let file = Entry::open(&path, false).unwrap();
        file.check_path(false).unwrap();
        assert!(fs::write(&path, b"changed").is_err());
        assert!(fs::remove_file(&path).is_err());
        assert_eq!(fs::read(path).unwrap(), b"synthetic bytes");

        // Exercise the existing snapshot and restore API with the exact GUID
        // path syntax used for an independent copy. This stays on one volume.
        let backend = crate::Backend::open(temp.path().join("fixture.sqlite3")).unwrap();
        let snapshot = backend
            .create_backup(temp.path().join("snapshot").to_str().unwrap().into())
            .unwrap();
        let restored = backend
            .restore_backup(
                snapshot.directory,
                selected
                    .entry
                    .path
                    .join("new-copy")
                    .to_str()
                    .unwrap()
                    .into(),
                crate::application::backups::RESTORE_CONFIRMATION.into(),
            )
            .unwrap();
        assert_eq!(restored.manifest, snapshot.manifest);
    }
}
