use super::*;
use std::{ffi::c_void, io, ptr::null_mut};
use windows::Win32::{
    Foundation::{GENERIC_WRITE, UNICODE_STRING},
    Storage::FileSystem::{
        FileDispositionInfo, SetFileInformationByHandle, DELETE, FILE_DISPOSITION_INFO,
        FILE_READ_ATTRIBUTES, FILE_SHARE_DELETE,
    },
};

const SHARE_ALL: u32 = FILE_SHARE_READ.0 | FILE_SHARE_WRITE.0 | FILE_SHARE_DELETE.0;
const OPEN_FLAGS: u32 = FILE_FLAG_BACKUP_SEMANTICS.0 | FILE_FLAG_OPEN_REPARSE_POINT.0;

/// An open identity anchor prevents file-ID recycling during the writer-to-reader
/// transition. Cleanup uses a separate exclusive delete handle for the same object.
pub(in super::super) struct OwnedEntry {
    anchor: File,
    path: PathBuf,
    directory: bool,
    cleanup: bool,
}

impl OwnedEntry {
    pub(in super::super) fn path(&self) -> &Path {
        &self.path
    }

    pub(in super::super) fn preserve(&mut self) {
        self.cleanup = false;
    }

    fn matches(&self, file: &File) -> Result<(), IdentityError> {
        if file_id(file, self.directory)? != file_id(&self.anchor, self.directory)?
            || final_path(file)?.as_os_str() != self.path.as_os_str()
            || final_path(&self.anchor)?.as_os_str() != self.path.as_os_str()
        {
            return Err(UnsafePath);
        }
        Ok(())
    }
}

impl Drop for OwnedEntry {
    fn drop(&mut self) {
        if !self.cleanup {
            return;
        }
        if let Ok(file) = OpenOptions::new()
            .access_mode(DELETE.0 | FILE_READ_ATTRIBUTES.0)
            .share_mode(0)
            .custom_flags(OPEN_FLAGS)
            .open(&self.path)
        {
            if self.matches(&file).is_ok() {
                mark_for_deletion(&file);
            }
        }
    }
}

fn mark_for_deletion(file: &File) {
    let disposition = FILE_DISPOSITION_INFO { DeleteFile: true };
    // Windows deletes the opened link on close. Nonempty directories are refused.
    let _ = unsafe {
        SetFileInformationByHandle(
            HANDLE(file.as_raw_handle()),
            FileDispositionInfo,
            (&disposition as *const FILE_DISPOSITION_INFO).cast(),
            size_of_val(&disposition) as u32,
        )
    };
}

impl PinnedDirectory {
    pub(in super::super) fn matches_owned(&self, owned: &OwnedEntry) -> Result<(), IdentityError> {
        owned.matches(&self.last().file)
    }

    pub(in super::super) fn create_stage_directory(
        &self,
        name: &str,
    ) -> Result<OwnedEntry, IdentityError> {
        check_name(OsStr::new(name))?;
        self.revalidate()?;
        let entry = OwnedEntry {
            anchor: create_entry(self.last().handle(), name, EntryKind::Directory)?,
            path: self.path().join(name),
            directory: true,
            cleanup: true,
        };
        entry.matches(&entry.anchor)?;
        Ok(entry)
    }

    pub(in super::super) fn write_stage_file(
        &self,
        name: &str,
        write: impl FnOnce(&mut File) -> io::Result<()>,
    ) -> Result<OwnedEntry, IdentityError> {
        check_name(OsStr::new(name))?;
        self.revalidate()?;
        let path = self.path().join(name);
        let mut writer = create_entry(self.last().handle(), name, EntryKind::File)?;
        let result = (|| {
            let anchor = OpenOptions::new()
                .access_mode(FILE_READ_ATTRIBUTES.0)
                .share_mode(SHARE_ALL)
                .custom_flags(OPEN_FLAGS)
                .open(&path)
                .map_err(|_| UnsafePath)?;
            let owned = OwnedEntry {
                anchor,
                path,
                directory: false,
                cleanup: true,
            };
            owned.matches(&writer)?;
            write(&mut writer)
                .and_then(|()| writer.sync_all())
                .map_err(|_| IdentityError::StageWriteFailed)?;
            Ok(owned)
        })();
        if result.is_err() {
            mark_for_deletion(&writer);
        }
        drop(writer);
        result
    }
}

impl PinnedFile {
    pub(in super::super) fn matches_owned(&self, owned: &OwnedEntry) -> Result<(), IdentityError> {
        owned.matches(&self.0.file)
    }
}

// CreateDirectoryW does not return a handle. FILE_CREATE relative to the pinned
// parent gives us the new directory's own handle atomically, including on NTFS.
#[repr(C)]
struct ObjectAttributes {
    length: u32,
    root: HANDLE,
    name: *const UNICODE_STRING,
    attributes: u32,
    security_descriptor: *mut c_void,
    security_qos: *mut c_void,
}

#[repr(C)]
struct IoStatus {
    status_or_pointer: usize,
    information: usize,
}

#[link(name = "ntdll")]
extern "system" {
    fn NtCreateFile(
        handle: *mut HANDLE,
        access: u32,
        attributes: *const ObjectAttributes,
        status: *mut IoStatus,
        allocation: *const i64,
        file_attributes: u32,
        share: u32,
        disposition: u32,
        options: u32,
        ea_buffer: *const c_void,
        ea_length: u32,
    ) -> i32;
}

enum EntryKind {
    Directory,
    File,
}

fn create_entry(parent: HANDLE, name: &str, kind: EntryKind) -> Result<File, IdentityError> {
    const OBJ_DONT_REPARSE: u32 = 0x1000;
    const FILE_CREATE: u32 = 2;
    const FILE_DIRECTORY_FILE: u32 = 1;
    const FILE_NON_DIRECTORY_FILE: u32 = 0x40;
    const FILE_SYNCHRONOUS_IO_NONALERT: u32 = 0x20;
    const SYNCHRONIZE: u32 = 0x0010_0000;
    let (access, share, options) = match kind {
        EntryKind::Directory => (FILE_READ_ATTRIBUTES.0, SHARE_ALL, FILE_DIRECTORY_FILE),
        EntryKind::File => (
            GENERIC_WRITE.0 | FILE_READ_ATTRIBUTES.0 | DELETE.0 | SYNCHRONIZE,
            0,
            FILE_NON_DIRECTORY_FILE | FILE_SYNCHRONOUS_IO_NONALERT,
        ),
    };

    let mut name = wide(name);
    let bytes = u16::try_from(name.len() * 2).map_err(|_| UnsafePath)?;
    let name = UNICODE_STRING {
        Length: bytes - 2,
        MaximumLength: bytes,
        Buffer: windows::core::PWSTR(name.as_mut_ptr()),
    };
    let attributes = ObjectAttributes {
        length: size_of::<ObjectAttributes>() as u32,
        root: parent,
        name: &name,
        attributes: OBJ_DONT_REPARSE,
        security_descriptor: null_mut(),
        security_qos: null_mut(),
    };
    let mut handle = HANDLE::default();
    let mut status = IoStatus {
        status_or_pointer: 0,
        information: 0,
    };
    // The relative name, parent handle and buffers remain valid for this call.
    let result = unsafe {
        NtCreateFile(
            &mut handle,
            access,
            &attributes,
            &mut status,
            std::ptr::null(),
            0,
            share,
            FILE_CREATE,
            options,
            std::ptr::null(),
            0,
        )
    };
    if result < 0 || handle.is_invalid() {
        return Err(IdentityError::StageWriteFailed);
    }
    Ok(unsafe { File::from_raw_handle(handle.0) })
}
