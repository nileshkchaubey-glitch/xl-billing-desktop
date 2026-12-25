//! Planner on Home (#188): schema 15 to the current one, limits, tick, delete and undo, two
//! businesses apart, and backups. Synthetic data only, in temporary folders.
use rusqlite::{params, Connection};
use std::path::{Path, PathBuf};
use xl_billing_core::{infrastructure::sqlite, *};

const TODAY: &str = "2026-12-25";
const DB: &str = "xl-billing-test-profile.sqlite3";
const CONFIRM: &str = "RESTORE TO NEW TEST PROFILE";
const SCHEMA_FIFTEEN: &[&str] = &[
    include_str!("../migrations/0001_core.sql"),
    include_str!("../migrations/0002_finance.sql"),
    include_str!("../migrations/0003_party_city.sql"),
    include_str!("../migrations/0004_legacy_openings.sql"),
    include_str!("../migrations/0005_unified_legacy.sql"),
    include_str!("../migrations/0006_manual_openings.sql"),
    include_str!("../migrations/0007_numbering.sql"),
    include_str!("../migrations/0008_sales_column_widths.sql"),
    include_str!("../migrations/0009_invoice_print_options.sql"),
    include_str!("../migrations/0010_recycle_bin.sql"),
    include_str!("../migrations/0011_invoice_recycle_bin.sql"),
    include_str!("../migrations/0012_party_type.sql"),
    include_str!("../migrations/0013_stock.sql"),
    include_str!("../migrations/0014_purchases.sql"),
    include_str!("../migrations/0015_payment_out.sql"),
];

fn shop(path: &Path) -> Backend {
    let db = Backend::open(path).unwrap();
    db.save_business(BusinessInput {
        name: "Synthetic Planner Shop".into(),
        address: "".into(),
        phone: "".into(),
    })
    .unwrap();
    db
}

fn temporary() -> (tempfile::TempDir, PathBuf, Backend) {
    let folder = tempfile::tempdir().unwrap();
    let path = folder.path().join("planner.sqlite3");
    let db = shop(&path);
    (folder, path, db)
}

fn job(text: &str, day: Option<&str>) -> PlannerLineInput {
    PlannerLineInput {
        id: sqlite::id(),
        kind: PlannerKind::Job,
        text: text.into(),
        day: day.map(Into::into),
        done_on: None,
        created_at: None,
    }
}

fn note(text: &str) -> PlannerLineInput {
    PlannerLineInput {
        kind: PlannerKind::Note,
        ..job(text, None)
    }
}

fn again(line: &PlannerLine) -> PlannerLineInput {
    PlannerLineInput {
        id: line.id.clone(),
        kind: line.kind,
        text: line.text.clone(),
        day: line.day.clone(),
        done_on: line.done_on.clone(),
        created_at: Some(line.created_at.clone()),
    }
}

fn texts(db: &Backend) -> Vec<String> {
    db.list_planner_lines(TODAY)
        .unwrap()
        .into_iter()
        .map(|line| line.text)
        .collect()
}

fn string(path: &Path) -> String {
    path.to_str().unwrap().into()
}

/// A database of app 0.3.0 with a business and a party.
fn schema_fifteen(path: &Path) {
    let mut c = Connection::open(path).unwrap();
    c.execute_batch("CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY, checksum TEXT NOT NULL, applied_at TEXT NOT NULL);").unwrap();
    let tx = c.transaction().unwrap();
    for (index, sql) in SCHEMA_FIFTEEN.iter().enumerate() {
        tx.execute_batch(sql).unwrap();
        tx.execute(
            "INSERT INTO schema_migrations VALUES(?1,?2,'2026-12-24T00:00:00.000Z')",
            params![index as i64 + 1, sqlite::checksum(sql.as_bytes())],
        )
        .unwrap();
    }
    tx.execute_batch("
        INSERT INTO businesses(id,name,created_at,updated_at) VALUES('b','Synthetic Fifteen','2026-12-24','2026-12-24');
        INSERT INTO parties(id,business_id,name,created_at,updated_at) VALUES('p','b','Synthetic Old Party','2026-12-24','2026-12-24');
    ").unwrap();
    tx.commit().unwrap();
    sqlite::validate_database_version(&c, 15).unwrap();
}

/// Every table of the file with its rows, but not the list of migrations.
fn all_rows(path: &Path) -> Vec<(String, Vec<String>)> {
    let c = Connection::open(path).unwrap();
    let names: Vec<String> = c
        .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT IN ('schema_migrations','planner_lines','sale_line_costs') ORDER BY name")
        .unwrap()
        .query_map([], |r| r.get(0))
        .unwrap()
        .map(Result::unwrap)
        .collect();
    names
        .into_iter()
        .map(|name| {
            let mut s = c
                .prepare(&format!("SELECT * FROM {name} ORDER BY 1"))
                .unwrap();
            let n = s.column_count();
            let rows = s
                .query_map([], |r| {
                    Ok((0..n)
                        .map(|i| format!("{:?}", r.get_ref(i).unwrap()))
                        .collect::<Vec<_>>()
                        .join("|"))
                })
                .unwrap()
                .map(Result::unwrap)
                .collect();
            (name, rows)
        })
        .collect()
}

#[test]
fn schema_fifteen_upgrade_keeps_every_row_and_starts_an_empty_planner() {
    let folder = tempfile::tempdir().unwrap();
    let path = folder.path().join("schema-fifteen.sqlite3");
    schema_fifteen(&path);
    let before = all_rows(&path);

    let db = Backend::open(&path).unwrap();
    assert_eq!(db.health().unwrap().schema_version, sqlite::SCHEMA_VERSION);
    assert_eq!(all_rows(&path), before);
    assert!(db.list_planner_lines(TODAY).unwrap().is_empty());
    db.add_planner_line(job("First job", Some(TODAY))).unwrap();
    assert_eq!(texts(&db), ["First job"]);

    // The usual safety copy from before the upgrade, still on schema 15.
    let copies: Vec<_> = std::fs::read_dir(folder.path().join("verified-backups"))
        .unwrap()
        .map(|entry| entry.unwrap().path())
        .collect();
    assert_eq!(copies.len(), 1);
    assert_eq!(
        db.validate_backup(string(&copies[0]))
            .unwrap()
            .schema_version,
        15
    );
    assert_eq!(all_rows(&copies[0].join(DB)), before);
}

#[test]
fn a_line_is_saved_with_its_kind_and_day_and_survives_a_restart() {
    let (_folder, path, db) = temporary();
    let first = db
        .add_planner_line(job("  Call the supplier  ", Some(TODAY)))
        .unwrap();
    assert_eq!(first.text, "Call the supplier");
    assert_eq!(first.day.as_deref(), Some(TODAY));
    db.add_planner_line(job("Any day job", None)).unwrap();
    db.add_planner_line(note("Tempo comes after 4 PM")).unwrap();
    let saved = db.list_planner_lines(TODAY).unwrap();
    assert_eq!(saved.len(), 3);
    assert!(saved.contains(&first));
    drop(db);
    let db = Backend::open(&path).unwrap();
    assert_eq!(db.list_planner_lines(TODAY).unwrap(), saved);
}

#[test]
fn the_same_line_again_adds_nothing_and_other_words_are_refused() {
    let (_folder, _path, db) = temporary();
    let input = job("Order tape", Some(TODAY));
    let first = db.add_planner_line(input.clone()).unwrap();
    assert_eq!(db.add_planner_line(input.clone()).unwrap(), first);
    // Undo of a delete that failed: the line is still there, with its own time.
    let undo = PlannerLineInput {
        created_at: Some("2026-12-24T10:00:00.000Z".into()),
        ..input.clone()
    };
    assert_eq!(db.add_planner_line(undo).unwrap(), first);
    let other = PlannerLineInput {
        text: "Secret other words".into(),
        ..input
    };
    let error = db.add_planner_line(other).unwrap_err();
    assert!(!error.contains("Secret"), "{error}");
    assert_eq!(texts(&db), ["Order tape"]);
}

#[test]
fn wrong_values_are_refused_without_the_words_in_the_message() {
    let (_folder, _path, db) = temporary();
    let longest = "अ".repeat(200);
    db.add_planner_line(job(&longest, None)).unwrap();
    let wrong = [
        job("   ", None),
        job(&"Secret".repeat(40), None),
        job("Secret\nwords", None),
        job("Secret", Some("2026-02-30")),
        job("Secret", Some("today")),
        PlannerLineInput {
            id: "not-a-key".into(),
            ..job("Secret", None)
        },
        PlannerLineInput {
            created_at: Some("yesterday".into()),
            ..job("Secret", None)
        },
        PlannerLineInput {
            day: Some(TODAY.into()),
            ..note("Secret")
        },
        PlannerLineInput {
            done_on: Some(TODAY.into()),
            ..note("Secret")
        },
    ];
    for input in wrong {
        let error = db.add_planner_line(input.clone()).unwrap_err();
        assert!(!error.contains("Secret"), "{error}");
    }
    assert_eq!(texts(&db), [longest]);
    let line = &db.list_planner_lines(TODAY).unwrap()[0];
    assert!(db.change_planner_line(&line.id, " ").is_err());
    assert!(db.change_planner_line(&line.id, &"x".repeat(201)).is_err());
    assert!(db.tick_planner_line(&line.id, Some("soon".into())).is_err());
    assert!(db.list_planner_lines("soon").is_err());
    assert_eq!(&db.list_planner_lines(TODAY).unwrap()[0], line);
}

#[test]
fn a_job_is_ticked_and_taken_back_and_a_note_is_not() {
    let (_folder, _path, db) = temporary();
    let line = db.add_planner_line(job("Pack order", None)).unwrap();
    let done = db.tick_planner_line(&line.id, Some(TODAY.into())).unwrap();
    assert_eq!(done.done_on.as_deref(), Some(TODAY));
    let changed = db.change_planner_line(&line.id, "Pack order 5").unwrap();
    assert_eq!(changed.done_on.as_deref(), Some(TODAY));
    let open = db.tick_planner_line(&line.id, None).unwrap();
    assert_eq!(
        open,
        PlannerLine {
            text: "Pack order 5".into(),
            ..line
        }
    );
    let words = db.add_planner_line(note("Rate list changed")).unwrap();
    assert!(db.tick_planner_line(&words.id, Some(TODAY.into())).is_err());
    assert!(db
        .tick_planner_line(&sqlite::id(), Some(TODAY.into()))
        .is_err());
}

#[test]
fn home_reads_seven_days_of_done_jobs_and_every_open_job() {
    let (_folder, path, db) = temporary();
    for (text, done_on) in [
        ("Done today", Some("2026-12-25")),
        ("Done six days ago", Some("2026-12-19")),
        ("Done a week ago", Some("2026-12-18")),
        ("Open since long", None),
    ] {
        db.add_planner_line(PlannerLineInput {
            done_on: done_on.map(Into::into),
            ..job(text, Some("2026-01-01"))
        })
        .unwrap();
    }
    let mut shown = texts(&db);
    shown.sort();
    assert_eq!(
        shown,
        ["Done six days ago", "Done today", "Open since long"]
    );
    // The older one is only not shown: it is still saved.
    let kept: i64 = Connection::open(&path)
        .unwrap()
        .query_row("SELECT count(*) FROM planner_lines", [], |r| r.get(0))
        .unwrap();
    assert_eq!(kept, 4);
}

#[test]
fn undo_brings_the_same_line_back_to_its_place() {
    let (_folder, _path, db) = temporary();
    let first = db
        .add_planner_line(PlannerLineInput {
            created_at: Some("2026-12-24T10:00:00.000Z".into()),
            done_on: Some(TODAY.into()),
            ..job("First", Some(TODAY))
        })
        .unwrap();
    db.add_planner_line(job("Second", None)).unwrap();
    let before = db.list_planner_lines(TODAY).unwrap();
    db.delete_planner_line(&first.id).unwrap();
    db.delete_planner_line(&first.id).unwrap();
    assert_eq!(texts(&db), ["Second"]);
    assert_eq!(db.add_planner_line(again(&first)).unwrap(), first);
    assert_eq!(db.add_planner_line(again(&first)).unwrap(), first);
    assert_eq!(db.list_planner_lines(TODAY).unwrap(), before);
}

#[test]
fn the_words_never_reach_the_audit_log() {
    let (_folder, path, db) = temporary();
    let before = all_rows(&path);
    let line = db.add_planner_line(job("Secret words", None)).unwrap();
    db.change_planner_line(&line.id, "Other secret words")
        .unwrap();
    db.tick_planner_line(&line.id, Some(TODAY.into())).unwrap();
    db.delete_planner_line(&line.id).unwrap();
    // No other table changed at all, audit_events with them.
    assert_eq!(all_rows(&path), before);
}

#[test]
fn lines_of_another_business_are_never_read_or_changed() {
    let (_folder, path, db) = temporary();
    let c = Connection::open(&path).unwrap();
    // The app keeps one business in a file. The query must hold also without that.
    c.execute_batch(
        "PRAGMA ignore_check_constraints=ON;
         INSERT INTO businesses(id,singleton,name,created_at,updated_at) VALUES('other',2,'Synthetic Other','2026-12-24','2026-12-24');
         INSERT INTO planner_lines(id,business_id,kind,text,created_at,updated_at)
           VALUES('11111111-1111-4111-8111-111111111111','other','JOB','Job of the other','2026-12-24','2026-12-24');",
    )
    .unwrap();
    let id = "11111111-1111-4111-8111-111111111111";
    db.add_planner_line(job("My job", None)).unwrap();
    assert_eq!(texts(&db), ["My job"]);
    assert!(db.change_planner_line(id, "Mine now").is_err());
    assert!(db.tick_planner_line(id, Some(TODAY.into())).is_err());
    assert!(db
        .add_planner_line(PlannerLineInput {
            id: id.into(),
            ..job("Mine now", None)
        })
        .is_err());
    db.delete_planner_line(id).unwrap();
    let kept: String = c
        .query_row("SELECT text FROM planner_lines WHERE id=?1", [id], |r| {
            r.get(0)
        })
        .unwrap();
    assert_eq!(kept, "Job of the other");
}

#[test]
fn a_backup_keeps_the_planner_and_an_older_one_restores_without_lines() {
    let (folder, _path, db) = temporary();
    let line = db.add_planner_line(job("In the backup", None)).unwrap();
    let backup = folder.path().join("backup");
    let made = db.create_backup(string(&backup)).unwrap();
    assert_eq!(made.manifest.schema_version, sqlite::SCHEMA_VERSION);
    db.delete_planner_line(&line.id).unwrap();
    let copy = folder.path().join("copy");
    db.restore_backup(string(&backup), string(&copy), CONFIRM.into())
        .unwrap();
    let restored = Backend::open(copy.join(DB)).unwrap();
    assert_eq!(restored.list_planner_lines(TODAY).unwrap(), [line]);
    assert!(texts(&db).is_empty());

    // The safety copy of an upgrade is a real backup of schema 15.
    let old = folder.path().join("old");
    std::fs::create_dir(&old).unwrap();
    let old_file = old.join("old.sqlite3");
    schema_fifteen(&old_file);
    drop(Backend::open(&old_file).unwrap());
    let older = std::fs::read_dir(old.join("verified-backups"))
        .unwrap()
        .next()
        .unwrap()
        .unwrap()
        .path();
    let older_bytes = std::fs::read(older.join(DB)).unwrap();
    let upgraded = folder.path().join("upgraded");
    let result = db
        .restore_backup(string(&older), string(&upgraded), CONFIRM.into())
        .unwrap();
    assert_eq!(result.manifest.schema_version, sqlite::SCHEMA_VERSION);
    assert_eq!(result.source_manifest.unwrap().schema_version, 15);
    let restored = Backend::open(upgraded.join(DB)).unwrap();
    assert!(restored.list_planner_lines(TODAY).unwrap().is_empty());
    assert_eq!(
        restored.bootstrap().unwrap().parties[0].name,
        "Synthetic Old Party"
    );
    assert_eq!(std::fs::read(older.join(DB)).unwrap(), older_bytes);
}
