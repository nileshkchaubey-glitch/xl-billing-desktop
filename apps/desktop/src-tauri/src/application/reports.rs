//! One exact report dataset supplies screen pages and CSV export pages.
use super::{dto::*, payments::filter_valid, support::required_business, Backend};
use crate::{
    domain::{money, numbering},
    infrastructure::{finance, openings, sqlite, unified_legacy},
};

fn add(a: i64, b: i64) -> Result<i64, String> {
    a.checked_add(b).ok_or_else(|| {
        "Report total exceeds the supported 64-bit money limit; narrow the date/Party filter".into()
    })
}
pub(super) fn report_dataset(
    c: &rusqlite::Connection,
    filter: &ReportFilter,
) -> Result<FinancialReport, String> {
    filter_valid(&ListFilter {
        party_id: filter.party_id.clone(),
        from_date: filter.from_date.clone(),
        to_date: filter.to_date.clone(),
        offset: filter.offset,
        limit: filter.limit,
    })?;
    let as_of = numbering::date(&filter.as_of_date, "As-of date")?;
    if !["SALES", "RECEIVABLES", "STATEMENT", "AGING"].contains(&filter.kind.as_str()) {
        return Err("Choose a valid report".into());
    }
    let business = required_business(c)?;
    let invoices = finance::report_invoices(c, &business.id, filter)?;
    let mut all = Vec::new();
    for (id, mut date, reference, party_id, party_name, mut total, mut due, paid) in invoices {
        // Revisions become effective on their recorded India-local day.
        // Before the first amendment use the original issued snapshot.
        let source_state = unified_legacy::state_date(c, &id)?;
        let imported = source_state.is_some();
        let snapshot = finance::revision_snapshot(c, &id, &filter.as_of_date)?;
        if let Some(snapshot) = snapshot {
            let historical: Invoice = serde_json::from_str(&snapshot)
                .map_err(|_| "Stored invoice revision unreadable")?;
            if !imported && historical.status != "ISSUED" {
                continue;
            }
            date = historical.invoice_date;
            due = historical.due_date;
            total = money::paise(&historical.total_paise, "Historical total")?;
        } else if finance::invoice_status(c, &id)? != "ISSUED" {
            continue;
        }
        if source_state
            .as_ref()
            .is_some_and(|(state, at)| state != "active" && at.is_none())
            && crate::infrastructure::legacy::cutoff(c)?
                .is_some_and(|cutoff| filter.as_of_date < cutoff)
        {
            return Err("A source cancellation date is unknown. Reports as of before the migration cutoff cannot be verified; choose the cutoff or later, or reconcile the source timestamp before importing.".into());
        }
        let inactive = source_state.as_ref().is_some_and(|(state, at)| {
            state != "active" && at.as_ref().is_none_or(|at| at <= &filter.as_of_date)
        });
        if inactive && filter.kind != "STATEMENT" {
            continue;
        }
        if date > filter.as_of_date {
            continue;
        }
        let balance = total
            .checked_sub(paid)
            .filter(|n| *n >= 0)
            .ok_or("Stored allocation invariant failed")?;
        if (filter.kind == "RECEIVABLES" || filter.kind == "AGING") && balance == 0 {
            continue;
        }
        let age =
            (as_of - numbering::date(due.as_deref().unwrap_or(&date), "Due date")?).num_days();
        let bucket = if age <= 0 {
            "NOT_DUE"
        } else if age <= 30 {
            "1_30"
        } else if age <= 60 {
            "31_60"
        } else if age <= 90 {
            "61_90"
        } else {
            "90_PLUS"
        };
        if inactive && filter.kind == "STATEMENT" {
            let at = source_state
                .as_ref()
                .and_then(|(_, at)| at.clone())
                .or(crate::infrastructure::legacy::cutoff(c)?)
                .ok_or("Missing source state date")?;
            all.push(ReportRow {
                id: format!("source-state:{id}"),
                date: at,
                kind: "SOURCE_CANCELLED_OR_DELETED".into(),
                reference: reference.clone(),
                party_id: party_id.clone(),
                party_name: party_name.clone(),
                debit_paise: "0".into(),
                credit_paise: balance.to_string(),
                balance_paise: format!("-{balance}"),
                due_date: None,
                aging_bucket: String::new(),
            });
        }
        all.push(ReportRow {
            id,
            date,
            kind: "INVOICE".into(),
            reference,
            party_id,
            party_name,
            debit_paise: total.to_string(),
            credit_paise: if filter.kind == "STATEMENT" {
                "0".into()
            } else {
                paid.to_string()
            },
            balance_paise: if filter.kind == "STATEMENT" {
                total.to_string()
            } else {
                balance.to_string()
            },
            due_date: due,
            aging_bucket: bucket.into(),
        });
    }
    if filter.kind == "STATEMENT" {
        all.extend(openings::statement(c, &business.id, filter)?);
        all.extend(unified_legacy::statement_adjustments(
            c,
            &business.id,
            filter,
        )?);
    } else if filter.kind != "SALES" {
        all.extend(
            openings::report(c, &business.id, filter)?
                .into_iter()
                .filter(|r| r.balance_paise != "0"),
        );
    }
    if filter.kind == "STATEMENT" {
        let rows = finance::report_payments(c, &business.id, filter)?;
        for (id, date, reference, party_id, party_name, amount, status, reversed_at) in rows {
            all.push(ReportRow {
                id: id.clone(),
                date: date.clone(),
                kind: "RECEIPT".into(),
                reference: reference.clone(),
                party_id: party_id.clone(),
                party_name: party_name.clone(),
                debit_paise: "0".into(),
                credit_paise: amount.to_string(),
                balance_paise: format!("-{}", amount),
                due_date: None,
                aging_bucket: String::new(),
            });
            if status == "REVERSED" {
                if let Some(at) = reversed_at {
                    let recorded_date = chrono::DateTime::parse_from_rfc3339(&at)
                        .map_err(|_| "Stored reversal timestamp invalid")?
                        .with_timezone(
                            &chrono::FixedOffset::east_opt(19_800)
                                .ok_or("Invalid business timezone")?,
                        )
                        .format("%Y-%m-%d")
                        .to_string();
                    let date = recorded_date.max(date.clone());
                    if date <= filter.as_of_date {
                        all.push(ReportRow {
                            id: format!("reversal:{id}"),
                            date,
                            kind: "REVERSAL".into(),
                            reference,
                            party_id,
                            party_name,
                            debit_paise: amount.to_string(),
                            credit_paise: "0".into(),
                            balance_paise: amount.to_string(),
                            due_date: None,
                            aging_bucket: String::new(),
                        });
                    }
                }
            }
        }
    }
    // A stable sort: within one day and kind the rows keep the order in which
    // they were saved. The ids are random and must not decide it.
    all.sort_by(|a, b| a.date.cmp(&b.date).then_with(|| a.kind.cmp(&b.kind)));
    let mut opening = 0_i64;
    let mut debit = 0_i64;
    let mut credit = 0_i64;
    let mut selected = vec![];
    let mut running = 0_i64;
    for mut row in all {
        let d = money::paise(&row.debit_paise, "Report debit")?;
        let cr = money::paise(&row.credit_paise, "Report credit")?;
        let net = d.checked_sub(cr).ok_or("Report balance overflow")?;
        if filter.kind == "STATEMENT" {
            running = add(running, net)?;
            row.balance_paise = running.to_string();
        }
        if filter
            .from_date
            .as_ref()
            .is_some_and(|from| row.date < *from)
        {
            if filter.kind == "STATEMENT" {
                opening = add(opening, net)?;
            }
            continue;
        }
        if filter.to_date.as_ref().is_some_and(|to| row.date > *to) {
            continue;
        }
        debit = add(debit, d)?;
        credit = add(credit, cr)?;
        selected.push(row);
    }
    let balance = debit.checked_sub(credit).ok_or("Report balance overflow")?;
    let closing = add(opening, balance)?;
    let total_rows = selected.len() as i64;
    let dataset_token = sqlite::checksum(serde_json::to_string(&serde_json::json!({
        "rows": selected, "kind": filter.kind, "partyId": filter.party_id,
        "fromDate": filter.from_date, "toDate": filter.to_date, "asOfDate": filter.as_of_date,
        "opening": opening.to_string(), "debit": debit.to_string(), "credit": credit.to_string(), "closing": closing.to_string()
    })).map_err(|_| "Unable to fingerprint report dataset")?.as_bytes());
    let rows = selected;
    Ok(FinancialReport {
        dataset_token,
        rows,
        total_rows,
        debit_paise: debit.to_string(),
        credit_paise: credit.to_string(),
        balance_paise: balance.to_string(),
        opening_balance_paise: opening.to_string(),
        closing_balance_paise: closing.to_string(),
    })
}

impl Backend {
    pub fn financial_report(&self, filter: ReportFilter) -> Result<FinancialReport, String> {
        let mut c = self.connection()?;
        let tx = c.transaction().map_err(sqlite::error)?;
        let mut report = report_dataset(&tx, &filter)?;
        report.rows = report
            .rows
            .into_iter()
            .skip(filter.offset as usize)
            .take(filter.limit as usize)
            .collect();
        Ok(report)
    }
    pub fn get_preferences(&self) -> Result<WorkspacePreferences, String> {
        let c = self.connection()?;
        Ok(finance::preferences(&c)?.unwrap_or(WorkspacePreferences {
            density: "COMFORTABLE".into(),
            sales_columns: "STANDARD".into(),
            entry_columns: "STANDARD".into(),
            sales_column_widths: None,
            print_options: None,
        }))
    }
    pub fn save_preferences(
        &self,
        mut input: WorkspacePreferences,
    ) -> Result<WorkspacePreferences, String> {
        if !["COMFORTABLE", "COMPACT"].contains(&input.density.as_str())
            || !["STANDARD", "DETAILED"].contains(&input.sales_columns.as_str())
            || !["STANDARD", "DETAILS"].contains(&input.entry_columns.as_str())
        {
            return Err("Invalid workspace preference".into());
        }
        if let Some(widths) = &mut input.sales_column_widths {
            // Display pixels only. Money and persisted invoice snapshots are untouched.
            for (width, min, max) in [
                (&mut widths.sr_no, 72, 1600),
                (&mut widths.invoice, 140, 1600),
                (&mut widths.date, 120, 1600),
                (&mut widths.party, 140, 1600),
                (&mut widths.total, 160, 1600),
                (&mut widths.received, 160, 1600),
                (&mut widths.due, 160, 1600),
                (&mut widths.status, 140, 1600),
                (&mut widths.actions, 64, 1600),
            ] {
                if let Some(value) = width {
                    *value = (*value).clamp(min, max);
                }
            }
        }
        let mut c = self.connection()?;
        let tx = c
            .transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)
            .map_err(sqlite::error)?;
        finance::save_preferences(&tx, &input)?;
        let saved = finance::preferences(&tx)?.ok_or("Workspace preferences were not saved")?;
        tx.commit().map_err(sqlite::error)?;
        Ok(saved)
    }
}
