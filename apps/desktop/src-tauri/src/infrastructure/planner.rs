//! Planner lines of Home (#188, migration 0016). Plain SQL for one business; the
//! application checks the values. No audit row: a line is not a record.
use super::sqlite;
use crate::contracts::{PlannerKind, PlannerLine};
use rusqlite::{params, Connection, OptionalExtension, Row};

const COLUMNS: &str = "id,kind,text,day,done_on,created_at";

/// The shared message for a busy or full disk speaks of an invoice.
pub(crate) fn problem(error: rusqlite::Error) -> String {
    sqlite::error(error).replace("Your invoice was", "The planner was")
}

fn map(row: &Row<'_>) -> rusqlite::Result<PlannerLine> {
    Ok(PlannerLine {
        id: row.get(0)?,
        // SQLite allows only JOB and NOTE.
        kind: if row.get_ref(1)?.as_str()? == "NOTE" {
            PlannerKind::Note
        } else {
            PlannerKind::Job
        },
        text: row.get(2)?,
        day: row.get(3)?,
        done_on: row.get(4)?,
        created_at: row.get(5)?,
    })
}

/// Everything that is not done, and what was done on `done_from` or later.
pub(crate) fn list(
    c: &Connection,
    business: &str,
    done_from: &str,
) -> Result<Vec<PlannerLine>, String> {
    c.prepare(&format!(
        "SELECT {COLUMNS} FROM planner_lines WHERE business_id=?1 AND (done_on IS NULL OR done_on>=?2) ORDER BY created_at,id"
    ))
    .and_then(|mut statement| {
        statement
            .query_map(params![business, done_from], map)?
            .collect()
    })
    .map_err(problem)
}

pub(crate) fn find(
    c: &Connection,
    business: &str,
    id: &str,
) -> Result<Option<PlannerLine>, String> {
    c.query_row(
        &format!("SELECT {COLUMNS} FROM planner_lines WHERE business_id=?1 AND id=?2"),
        params![business, id],
        map,
    )
    .optional()
    .map_err(problem)
}

pub(crate) fn insert(c: &Connection, business: &str, line: &PlannerLine) -> Result<(), String> {
    let kind = match line.kind {
        PlannerKind::Job => "JOB",
        PlannerKind::Note => "NOTE",
    };
    c.execute(
        "INSERT INTO planner_lines(id,business_id,kind,text,day,done_on,created_at,updated_at) VALUES(?1,?2,?3,?4,?5,?6,?7,?8)",
        params![line.id, business, kind, line.text, line.day, line.done_on, line.created_at, sqlite::timestamp()],
    )
    .map_err(problem)?;
    Ok(())
}

/// Saves the words and the tick of a line that exists.
pub(crate) fn update(c: &Connection, business: &str, line: &PlannerLine) -> Result<(), String> {
    c.execute(
        "UPDATE planner_lines SET text=?3,done_on=?4,updated_at=?5 WHERE business_id=?1 AND id=?2",
        params![
            business,
            line.id,
            line.text,
            line.done_on,
            sqlite::timestamp()
        ],
    )
    .map_err(problem)?;
    Ok(())
}

pub(crate) fn delete(c: &Connection, business: &str, id: &str) -> Result<(), String> {
    c.execute(
        "DELETE FROM planner_lines WHERE business_id=?1 AND id=?2",
        params![business, id],
    )
    .map_err(problem)?;
    Ok(())
}
