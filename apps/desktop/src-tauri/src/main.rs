#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
fn main() {
    xl_billing_core::commands::run();
}
