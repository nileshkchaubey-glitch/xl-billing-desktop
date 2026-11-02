pub mod application;
pub mod contracts;
pub mod domain;
pub mod infrastructure;
pub mod profile;
pub mod workspace;
pub use application::dto::*;
pub use application::Backend;

#[cfg(feature = "desktop")]
pub mod commands;
#[cfg(all(
    feature = "desktop",
    windows,
    any(feature = "test-support", feature = "manual-drive-backup")
))]
pub mod drive_backup;
#[cfg(all(
    feature = "desktop",
    windows,
    any(feature = "test-support", feature = "manual-drive-backup")
))]
pub mod drive_crypto;
#[cfg(all(
    feature = "desktop",
    windows,
    any(feature = "test-support", feature = "manual-drive-backup")
))]
pub mod drive_restore;
#[cfg(all(
    feature = "desktop",
    windows,
    any(feature = "test-support", feature = "manual-drive-backup")
))]
pub mod google_drive_auth;
#[cfg(feature = "desktop")]
pub mod pdf_export;
#[cfg(feature = "desktop")]
pub use commands::run;

#[cfg(all(windows, feature = "desktop", feature = "test-support"))]
mod printing_acceptance;
