//! The order of the parts of Home on this PC (#239). Like the word size it is a
//! small file beside the other files of this PC, not in the database, so a
//! backup from another PC does not change it. The app knows the names.
use std::{fs, path::Path};

const FILE: &str = "home-order.txt";
const MOST: usize = 20;

fn is_name(part: &str) -> bool {
    (1..=20).contains(&part.len()) && part.bytes().all(|byte| byte.is_ascii_lowercase())
}

/// Empty until the user moves a part, or when the file cannot be read.
pub fn read(directory: &Path) -> Vec<String> {
    let saved = fs::read_to_string(directory.join(FILE)).unwrap_or_default();
    let parts: Vec<String> = saved.trim().split(',').map(Into::into).collect();
    if parts.len() <= MOST && parts.iter().all(|part| is_name(part)) {
        parts
    } else {
        Vec::new()
    }
}

pub fn write(directory: &Path, order: &[String]) -> Result<(), String> {
    if order.is_empty() || order.len() > MOST || !order.iter().all(|part| is_name(part)) {
        return Err("The order of Home has a wrong name. Open Home again.".into());
    }
    fs::create_dir_all(directory)
        .and_then(|()| fs::write(directory.join(FILE), order.join(",")))
        .map_err(|_| {
            "The order of Home stays only until you close the app. Move the part again.".into()
        })
}
