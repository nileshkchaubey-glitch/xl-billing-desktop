//! The size of words and buttons that the user chose for this PC (#207). It is
//! a small file beside the other files of this PC, not in the database, so a
//! backup from another PC does not change it.
use std::{fs, path::Path};

const FILE: &str = "word-size.txt";
const SIZES: [&str; 3] = ["SMALL", "NORMAL", "BIG"];

/// None until the user chooses, or when the file cannot be read.
pub fn read(directory: &Path) -> Option<String> {
    let saved = fs::read_to_string(directory.join(FILE)).ok()?;
    SIZES
        .into_iter()
        .find(|size| *size == saved.trim())
        .map(Into::into)
}

pub fn write(directory: &Path, size: &str) -> Result<(), String> {
    if !SIZES.contains(&size) {
        return Err("Choose Small, Normal or Big.".into());
    }
    fs::create_dir_all(directory)
        .and_then(|()| fs::write(directory.join(FILE), size))
        .map_err(|_| "The size could not be saved on this PC. Try again.".into())
}
