use xl_billing_core::home_order::{read, write};

#[test]
fn keeps_the_order_of_home_and_ignores_a_broken_file() {
    let directory = tempfile::tempdir().unwrap();
    let path = directory.path().join("this-pc");
    assert!(read(&path).is_empty());
    let order = |names: &[&str]| names.iter().map(|name| (*name).into()).collect::<Vec<_>>();
    for names in [&["stock", "now"][..], &["now", "stock", "plan"]] {
        write(&path, &order(names)).unwrap();
        assert_eq!(read(&path), names);
    }
    for wrong in [&[][..], &["Now"], &["now,stock"], &["../now"], &["now"; 21]] {
        assert!(write(&path, &order(wrong)).is_err());
    }
    assert_eq!(read(&path), ["now", "stock", "plan"]);
    for broken in ["", "\u{0}broken", "now,,stock", "NOW"] {
        std::fs::write(path.join("home-order.txt"), broken).unwrap();
        assert!(read(&path).is_empty(), "{broken}");
    }
}
