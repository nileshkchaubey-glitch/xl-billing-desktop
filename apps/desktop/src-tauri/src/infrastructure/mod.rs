//! SQLite connection setup and concrete query/write helpers. Application services
//! own business validation and transaction boundaries; this layer owns SQL/mapping.

pub(crate) mod numbering;
pub(crate) mod queries;
pub mod sqlite;
pub(crate) mod writes;

pub(crate) mod finance;
pub(crate) mod item_costs;
pub(crate) mod item_sales;
pub(crate) mod recycle_bin;
pub(crate) mod stock;
pub(crate) mod stock_purchase_reports;

pub(crate) mod legacy;
pub(crate) mod openings;
pub(crate) mod payments_out;
pub(crate) mod planner;
pub(crate) mod profit;
pub(crate) mod purchases;
mod upgrade_snapshot;

pub(crate) mod unified_legacy;

pub mod cloud_sync_windows;
