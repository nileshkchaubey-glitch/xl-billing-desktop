use xl_billing_core::word_size::{read, write};

#[test]
fn keeps_the_chosen_size_and_ignores_a_broken_file() {
    let directory = tempfile::tempdir().unwrap();
    let path = directory.path().join("this-pc");
    assert_eq!(read(&path), None);
    for size in ["SMALL", "BIG", "NORMAL"] {
        write(&path, size).unwrap();
        assert_eq!(read(&path).as_deref(), Some(size));
    }
    assert!(write(&path, "HUGE").is_err());
    assert_eq!(read(&path).as_deref(), Some("NORMAL"));
    std::fs::write(path.join("word-size.txt"), "\u{0}broken").unwrap();
    assert_eq!(read(&path), None);
}
