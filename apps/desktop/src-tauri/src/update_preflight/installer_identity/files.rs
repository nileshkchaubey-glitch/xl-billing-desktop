use super::IdentityError::{self, InstalledBytesChanged, UnsafePath, UnsupportedScope, WrongOwner};
use sha2::{Digest, Sha256};
use std::{
    ffi::{OsStr, OsString},
    fs::{File, OpenOptions},
    io::{Read, Seek},
    os::windows::{
        ffi::{OsStrExt, OsStringExt},
        fs::{MetadataExt, OpenOptionsExt},
        io::{AsRawHandle, FromRawHandle, OwnedHandle},
    },
    path::{Component, Path, PathBuf, Prefix},
};
use windows::{
    core::PCWSTR,
    Win32::{
        Foundation::{CloseHandle, LocalFree, ERROR_NO_TOKEN, HANDLE, HLOCAL},
        Security::{
            Authorization::{GetSecurityInfo, SE_FILE_OBJECT, SE_OBJECT_TYPE},
            EqualSid, GetTokenInformation, TokenElevation, TokenUser, OWNER_SECURITY_INFORMATION,
            PSECURITY_DESCRIPTOR, PSID, TOKEN_ELEVATION, TOKEN_QUERY, TOKEN_USER,
        },
        Storage::FileSystem::{
            FileIdInfo, GetDriveTypeW, GetFileInformationByHandle, GetFileInformationByHandleEx,
            GetFinalPathNameByHandleW, BY_HANDLE_FILE_INFORMATION, FILE_ATTRIBUTE_OFFLINE,
            FILE_ATTRIBUTE_RECALL_ON_DATA_ACCESS, FILE_ATTRIBUTE_RECALL_ON_OPEN,
            FILE_ATTRIBUTE_REPARSE_POINT, FILE_FLAG_BACKUP_SEMANTICS, FILE_FLAG_OPEN_REPARSE_POINT,
            FILE_ID_INFO, FILE_SHARE_READ, FILE_SHARE_WRITE, VOLUME_NAME_DOS,
        },
        System::{
            Com::CoTaskMemFree,
            Threading::{GetCurrentProcess, GetCurrentThread, OpenProcessToken, OpenThreadToken},
        },
        UI::Shell::{FOLDERID_LocalAppData, SHGetKnownFolderPath, KF_FLAG_DEFAULT},
    },
};

pub(super) fn wide(value: impl AsRef<OsStr>) -> Vec<u16> {
    value.as_ref().encode_wide().chain([0]).collect()
}

pub(super) struct User {
    // Aligned, stable storage for TOKEN_USER and its in-buffer SID.
    identity: Box<[usize; 32]>,
}

impl User {
    pub(super) fn current() -> Result<Self, IdentityError> {
        let mut token = HANDLE::default();
        // Do not resolve HKCU or the known folder through an impersonated user.
        match unsafe { OpenThreadToken(GetCurrentThread(), TOKEN_QUERY, true, &mut token) } {
            Err(error) if error.code() == ERROR_NO_TOKEN.to_hresult() => {}
            Ok(()) => {
                let _ = unsafe { CloseHandle(token) };
                return Err(UnsupportedScope);
            }
            Err(_) => return Err(UnsupportedScope),
        }
        unsafe { OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &mut token) }
            .map_err(|_| UnsupportedScope)?;
        // OpenProcessToken returned an owned, valid handle.
        let _token = unsafe { OwnedHandle::from_raw_handle(token.0) };
        let mut elevation = TOKEN_ELEVATION::default();
        let mut identity = Box::new([0usize; 32]);
        let mut bytes = 0;
        // Both outputs are correctly aligned and sized. Windows writes the
        // SID into the same allocation as the TOKEN_USER structure.
        unsafe {
            GetTokenInformation(
                token,
                TokenElevation,
                Some((&mut elevation as *mut TOKEN_ELEVATION).cast()),
                size_of::<TOKEN_ELEVATION>() as u32,
                &mut bytes,
            )
            .map_err(|_| UnsupportedScope)?;
            if bytes as usize != size_of::<TOKEN_ELEVATION>() || elevation.TokenIsElevated != 0 {
                return Err(UnsupportedScope);
            }
            GetTokenInformation(
                token,
                TokenUser,
                Some(identity.as_mut_ptr().cast()),
                size_of_val(identity.as_ref()) as u32,
                &mut bytes,
            )
            .map_err(|_| UnsupportedScope)?;
        }
        if (bytes as usize) < size_of::<TOKEN_USER>() {
            return Err(UnsupportedScope);
        }
        Ok(Self { identity })
    }

    pub(super) fn local_app_data(&self) -> Result<PathBuf, IdentityError> {
        // The shell allocates the path. Copy it before freeing the buffer.
        let folder = unsafe { SHGetKnownFolderPath(&FOLDERID_LocalAppData, KF_FLAG_DEFAULT, None) }
            .map_err(|_| UnsupportedScope)?;
        if folder.is_null() {
            return Err(UnsupportedScope);
        }
        let path = unsafe { OsString::from_wide(folder.as_wide()) };
        unsafe { CoTaskMemFree(Some(folder.0.cast())) };
        Ok(path.into())
    }

    pub(super) fn check_owner(
        &self,
        handle: HANDLE,
        object: SE_OBJECT_TYPE,
    ) -> Result<(), IdentityError> {
        let mut owner = PSID::default();
        let mut descriptor = PSECURITY_DESCRIPTOR::default();
        // owner borrows the Windows-allocated descriptor returned alongside it.
        let status = unsafe {
            GetSecurityInfo(
                handle,
                object,
                OWNER_SECURITY_INFORMATION,
                Some(&mut owner),
                None,
                None,
                None,
                Some(&mut descriptor),
            )
        };
        let result = status.ok().map_err(|_| WrongOwner).and_then(|()| {
            // The identity buffer came from GetTokenInformation and stays live.
            let user = unsafe { &*self.identity.as_ptr().cast::<TOKEN_USER>() };
            if owner.0.is_null() || user.User.Sid.0.is_null() {
                return Err(WrongOwner);
            }
            unsafe { EqualSid(owner, user.User.Sid) }.map_err(|_| WrongOwner)
        });
        if !descriptor.0.is_null() {
            let _ = unsafe { LocalFree(Some(HLOCAL(descriptor.0))) };
        }
        result
    }
}

struct Entry {
    file: File,
    path: PathBuf,
    id: FILE_ID_INFO,
}

#[cfg(feature = "test-support")]
mod stage_io;
#[cfg(feature = "test-support")]
pub(super) use stage_io::OwnedEntry;

impl Entry {
    fn open(path: &Path, directory: bool) -> Result<Self, IdentityError> {
        let file = OpenOptions::new()
            .read(true)
            // Data access enforces sharing. Directory write sharing allows
            // unrelated child activity while still preventing directory rename.
            .share_mode(FILE_SHARE_READ.0 | if directory { FILE_SHARE_WRITE.0 } else { 0 })
            .custom_flags((FILE_FLAG_BACKUP_SEMANTICS | FILE_FLAG_OPEN_REPARSE_POINT).0)
            .open(path)
            .map_err(|_| UnsafePath)?;
        if final_path(&file)?.as_os_str() != path.as_os_str() {
            return Err(UnsafePath);
        }
        let id = file_id(&file, directory)?;
        Ok(Self {
            file,
            path: path.into(),
            id,
        })
    }

    fn revalidate(&self, directory: bool) -> Result<(), IdentityError> {
        let named = Self::open(&self.path, directory)?;
        if named.id != self.id
            || file_id(&self.file, directory)? != self.id
            || final_path(&self.file)?.as_os_str() != self.path.as_os_str()
        {
            return Err(UnsafePath);
        }
        Ok(())
    }

    fn handle(&self) -> HANDLE {
        HANDLE(self.file.as_raw_handle())
    }
}

fn final_path(file: &File) -> Result<PathBuf, IdentityError> {
    let mut name = vec![0u16; 32_768];
    // Default normalized name, including the actual DOS volume path.
    let count = unsafe {
        GetFinalPathNameByHandleW(HANDLE(file.as_raw_handle()), &mut name, VOLUME_NAME_DOS)
    } as usize;
    if count == 0 || count >= name.len() {
        return Err(UnsafePath);
    }
    let path = name[..count]
        .strip_prefix(&[b'\\' as u16, b'\\' as u16, b'?' as u16, b'\\' as u16])
        .ok_or(UnsafePath)?;
    Ok(OsString::from_wide(path).into())
}

fn file_id(file: &File, directory: bool) -> Result<FILE_ID_INFO, IdentityError> {
    let metadata = file.metadata().map_err(|_| UnsafePath)?;
    let forbidden = FILE_ATTRIBUTE_REPARSE_POINT
        | FILE_ATTRIBUTE_OFFLINE
        | FILE_ATTRIBUTE_RECALL_ON_OPEN
        | FILE_ATTRIBUTE_RECALL_ON_DATA_ACCESS;
    if metadata.is_dir() != directory
        || (!directory && !metadata.is_file())
        || metadata.file_attributes() & forbidden.0 != 0
    {
        return Err(UnsafePath);
    }
    let handle = HANDLE(file.as_raw_handle());
    let mut id = FILE_ID_INFO::default();
    let mut info = BY_HANDLE_FILE_INFORMATION::default();
    // Each call fills the correctly sized structure from the held file.
    unsafe {
        GetFileInformationByHandleEx(
            handle,
            FileIdInfo,
            (&mut id as *mut FILE_ID_INFO).cast(),
            size_of::<FILE_ID_INFO>() as u32,
        )
        .map_err(|_| UnsafePath)?;
        if !directory {
            GetFileInformationByHandle(handle, &mut info).map_err(|_| UnsafePath)?;
            if info.nNumberOfLinks != 1 {
                return Err(UnsafePath);
            }
        }
    }
    Ok(id)
}

pub(super) struct PinnedDirectory(Vec<Entry>);

impl PinnedDirectory {
    pub(super) fn open(path: &Path) -> Result<Self, IdentityError> {
        let mut parts = path.components();
        let drive = match (parts.next(), parts.next()) {
            (Some(Component::Prefix(prefix)), Some(Component::RootDir)) => match prefix.kind() {
                Prefix::Disk(drive) => drive,
                _ => return Err(UnsafePath),
            },
            _ => return Err(UnsafePath),
        };
        let mut prefix = PathBuf::from(format!("{}:\\", char::from(drive)));
        let root = wide(&prefix);
        // GetDriveTypeW returns DRIVE_FIXED (3) for a local fixed drive.
        if unsafe { GetDriveTypeW(PCWSTR(root.as_ptr())) } != 3 {
            return Err(UnsafePath);
        }
        // Pin and verify each ancestor before resolving any child. This also
        // refuses SUBST, short names, under-root junctions and volume mounts.
        let mut entries = vec![Entry::open(&prefix, true)?];
        for part in parts {
            let Component::Normal(name) = part else {
                return Err(UnsafePath);
            };
            check_name(name)?;
            prefix.push(name);
            entries.push(Entry::open(&prefix, true)?);
        }
        if prefix.as_os_str() != path.as_os_str() || entries.len() == 1 {
            return Err(UnsafePath);
        }
        let pinned = Self(entries);
        pinned.revalidate()?;
        Ok(pinned)
    }

    pub(super) fn path(&self) -> &Path {
        &self.last().path
    }

    fn last(&self) -> &Entry {
        self.0.last().expect("pinned directory")
    }

    pub(super) fn check_owner(&self, user: &User) -> Result<(), IdentityError> {
        user.check_owner(self.last().handle(), SE_FILE_OBJECT)
    }

    pub(super) fn revalidate(&self) -> Result<(), IdentityError> {
        for entry in &self.0 {
            entry.revalidate(true)?;
        }
        Ok(())
    }

    pub(super) fn open_file(&self, name: &str, user: &User) -> Result<PinnedFile, IdentityError> {
        check_name(OsStr::new(name))?;
        self.revalidate()?;
        let file = PinnedFile(Entry::open(&self.path().join(name), false)?);
        file.revalidate(user)?;
        Ok(file)
    }
}

fn check_name(name: &OsStr) -> Result<(), IdentityError> {
    let name = name.to_str().ok_or(UnsafePath)?;
    if name.is_empty() || name.contains([':', '/', '\\', '\0']) || name.ends_with(['.', ' ']) {
        return Err(UnsafePath);
    }
    Ok(())
}

pub(super) struct PinnedFile(Entry);

impl PinnedFile {
    pub(super) fn path(&self) -> &Path {
        &self.0.path
    }

    pub(super) fn handle(&self) -> HANDLE {
        self.0.handle()
    }

    pub(super) fn revalidate(&self, user: &User) -> Result<(), IdentityError> {
        self.0.revalidate(false)?;
        user.check_owner(self.handle(), SE_FILE_OBJECT)
    }

    pub(super) fn read_bounded(&self, limit: u64) -> Result<Vec<u8>, IdentityError> {
        let mut file = &self.0.file;
        if file.metadata().map_err(|_| InstalledBytesChanged)?.len() > limit {
            return Err(InstalledBytesChanged);
        }
        file.rewind().map_err(|_| InstalledBytesChanged)?;
        let mut bytes = Vec::new();
        file.take(limit + 1)
            .read_to_end(&mut bytes)
            .map_err(|_| InstalledBytesChanged)?;
        if bytes.is_empty() || bytes.len() as u64 > limit {
            return Err(InstalledBytesChanged);
        }
        Ok(bytes)
    }

    #[cfg(feature = "update-pilot-qa")]
    pub(super) fn byte_count(&self) -> Result<u64, IdentityError> {
        self.0
            .file
            .metadata()
            .map(|meta| meta.len())
            .map_err(|_| InstalledBytesChanged)
    }
    pub(super) fn sha256(&self, limit: u64) -> Result<[u8; 32], IdentityError> {
        Ok(Sha256::digest(self.read_bounded(limit)?).into())
    }
}
