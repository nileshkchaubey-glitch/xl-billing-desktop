//! Planner on Home (#188): jobs to tick and short notes. A line is not a record,
//! so it can be deleted at once and Undo adds it again. The words stay in their own
//! table: they never go to the audit log or into an error message.
use super::{dto::*, support::required_business, Backend};
use crate::{
    domain::numbering,
    infrastructure::{planner, sqlite},
};
use rusqlite::{Transaction, TransactionBehavior};

const LONGEST: usize = 200;
/// Home reads the jobs done today and in the 6 days before it.
const DONE_DAYS_BEFORE: i64 = 6;

fn words(value: &str) -> Result<String, String> {
    let value = value.trim();
    if value.is_empty() {
        return Err("Write some words first.".into());
    }
    if value.chars().count() > LONGEST {
        return Err(format!("Use {LONGEST} letters or less."));
    }
    if value.contains(char::is_control) {
        return Err("Write it on one line, with normal letters only.".into());
    }
    Ok(value.into())
}

fn optional_date(value: Option<String>, field: &str) -> Result<Option<String>, String> {
    if let Some(date) = &value {
        numbering::date(date, field)?;
    }
    Ok(value)
}

fn new_line(input: PlannerLineInput) -> Result<PlannerLine, String> {
    let id = uuid::Uuid::parse_str(&input.id)
        .map_err(|_| "The planner line has a wrong key. Write it again.")?
        .to_string();
    if input.kind == PlannerKind::Note && (input.day.is_some() || input.done_on.is_some()) {
        return Err("A note has no day and no tick.".into());
    }
    let created_at = match input.created_at {
        None => sqlite::timestamp(),
        Some(time) => chrono::DateTime::parse_from_rfc3339(&time)
            .map_err(|_| "The planner line has a wrong time. Write it again.")?
            .with_timezone(&chrono::Utc)
            .to_rfc3339_opts(chrono::SecondsFormat::Millis, true),
    };
    Ok(PlannerLine {
        id,
        kind: input.kind,
        text: words(&input.text)?,
        day: optional_date(input.day, "Day")?,
        done_on: optional_date(input.done_on, "Done day")?,
        created_at,
    })
}

impl Backend {
    /// One change to the planner of this business, all or nothing.
    fn change_planner<T>(
        &self,
        change: impl FnOnce(&Transaction<'_>, &str) -> Result<T, String>,
    ) -> Result<T, String> {
        let mut connection = self.connection()?;
        let transaction = connection
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(planner::problem)?;
        let business = required_business(&transaction)?;
        let result = change(&transaction, &business.id)?;
        transaction.commit().map_err(planner::problem)?;
        Ok(result)
    }

    fn update_planner_line(
        &self,
        id: &str,
        change: impl FnOnce(&mut PlannerLine) -> Result<(), String>,
    ) -> Result<PlannerLine, String> {
        self.change_planner(|transaction, business| {
            let mut line = planner::find(transaction, business, id)?
                .ok_or("This line is not in the planner any more. Open Home again.")?;
            change(&mut line)?;
            planner::update(transaction, business, &line)?;
            Ok(line)
        })
    }

    pub fn list_planner_lines(&self, today: &str) -> Result<Vec<PlannerLine>, String> {
        let done_from = numbering::date(today, "Today")?
            .checked_sub_signed(chrono::Duration::days(DONE_DAYS_BEFORE))
            .ok_or("Today is not a day that the planner can use")?;
        let connection = self.connection()?;
        let business = required_business(&connection)?;
        planner::list(&connection, &business.id, &done_from.to_string())
    }

    /// Adds a line. Undo of a delete is the same call with the old line.
    pub fn add_planner_line(&self, input: PlannerLineInput) -> Result<PlannerLine, String> {
        let line = new_line(input)?;
        self.change_planner(|transaction, business| {
            if let Some(saved) = planner::find(transaction, business, &line.id)? {
                // The time only sets the place, so it does not make another line.
                let wanted = PlannerLine {
                    created_at: saved.created_at.clone(),
                    ..line
                };
                return if saved == wanted {
                    Ok(saved)
                } else {
                    Err("This line is in the planner with other words. Open Home again.".into())
                };
            }
            planner::insert(transaction, business, &line)?;
            Ok(line)
        })
    }

    pub fn change_planner_line(&self, id: &str, text: &str) -> Result<PlannerLine, String> {
        let text = words(text)?;
        self.update_planner_line(id, |line| {
            line.text = text;
            Ok(())
        })
    }

    /// `done_on` is the day of the tick, or none to take the tick back.
    pub fn tick_planner_line(
        &self,
        id: &str,
        done_on: Option<String>,
    ) -> Result<PlannerLine, String> {
        let done_on = optional_date(done_on, "Done day")?;
        self.update_planner_line(id, |line| {
            if line.kind == PlannerKind::Note {
                return Err("A note has no day and no tick.".into());
            }
            line.done_on = done_on;
            Ok(())
        })
    }

    /// Deletes at once. A line that is gone already is fine: the wish is done.
    pub fn delete_planner_line(&self, id: &str) -> Result<(), String> {
        self.change_planner(|transaction, business| planner::delete(transaction, business, id))
    }
}
