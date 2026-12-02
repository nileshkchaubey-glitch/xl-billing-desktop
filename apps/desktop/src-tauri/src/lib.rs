pub mod application;
pub mod contracts;
pub mod domain;
pub mod infrastructure;
pub mod profile;
pub mod workspace;
pub use application::dto::*;
pub use application::Backend;

#[cfg(all(feature = "desktop", windows))]
pub mod backup_crypto;
#[cfg(feature = "desktop")]
pub mod commands;
#[cfg(all(feature = "desktop", windows))]
pub mod encrypted_backup_format;
#[cfg(all(feature = "desktop", windows))]
pub mod encrypted_backup_restore;
#[cfg(all(feature = "desktop", windows))]
mod legacy_credential_cleanup;
#[cfg(feature = "desktop")]
pub mod pdf_export;
#[cfg(feature = "desktop")]
pub use commands::run;

#[cfg(all(windows, feature = "desktop", feature = "test-support"))]
mod printing_acceptance;

#[cfg(feature = "update-preflight")]
pub mod update_preflight;
