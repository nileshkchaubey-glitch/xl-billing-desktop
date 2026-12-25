//! Profit of a bill, party, item and month from frozen costs (#103, FIN-20). Read only, one
//! read transaction, checked i64 paise. A bill counts only when every line has a cost; the
//! other bills are listed and counted, never guessed.
use super::{
    dto::*,
    stock_purchase_reports::{add, date_range, sub},
    support::{required_business, text},
    Backend,
};
use crate::{
    domain::{money, profit as math, stock::unit_cost},
    infrastructure::{
        profit::{self as store, Bill, Line},
        sqlite,
    },
};
use std::collections::{BTreeMap, HashMap};

const LIMIT: &str = "Profit";

/// Frozen cost of a line, first match wins (FIN-19): stock, then the saved known cost.
struct Cost {
    paise: i64,
    estimated: bool,
    source: String,
}

fn line_cost(line: &Line) -> Result<Option<Cost>, String> {
    if let Some((value, status)) = &line.stock {
        return Ok(Some(Cost {
            paise: sub(0, *value, LIMIT)?,
            estimated: status != "EXACT",
            source: "STOCK".into(),
        }));
    }
    Ok(line.known.as_ref().map(|(paise, source)| Cost {
        paise: *paise,
        estimated: true,
        source: source.clone(),
    }))
}

struct PricedLine<'a> {
    line: &'a Line,
    sale: i64,
    cost: Option<Cost>,
}

/// One bill with the sale and cost of its lines. No lines when it can have no profit.
struct Priced<'a> {
    bill: &'a Bill,
    lines: Vec<PricedLine<'a>>,
    status: ProfitStatus,
    /// Sum of the line costs; used only when the bill counts.
    cost: i64,
}

impl<'a> Priced<'a> {
    fn new(bill: &'a Bill, lines: &'a [Line]) -> Result<Self, String> {
        let outside = |status| Priced {
            bill,
            lines: vec![],
            status,
            cost: 0,
        };
        if bill.imported {
            return Ok(outside(ProfitStatus::Imported));
        }
        if !bill.issued {
            return Ok(outside(ProfitStatus::Cancelled));
        }
        let amounts: Vec<i64> = lines.iter().map(|l| l.amount_paise).collect();
        let subtotal = amounts.iter().try_fold(0, |sum, a| add(sum, *a, LIMIT))?;
        if subtotal != bill.subtotal_paise
            || sub(subtotal, bill.discount_paise, LIMIT)? != bill.total_paise
        {
            return Err("Stored invoice total invariant failed; use the recovery guide".into());
        }
        let mut priced = outside(ProfitStatus::Exact);
        for (line, sale) in lines
            .iter()
            .zip(math::net_sales(&amounts, bill.discount_paise)?)
        {
            let cost = line_cost(line)?;
            match &cost {
                None => priced.status = ProfitStatus::Missing,
                Some(c) => {
                    priced.cost = add(priced.cost, c.paise, LIMIT)?;
                    if c.estimated && priced.status == ProfitStatus::Exact {
                        priced.status = ProfitStatus::Estimated;
                    }
                }
            }
            priced.lines.push(PricedLine { line, sale, cost });
        }
        Ok(priced)
    }

    fn counted(&self) -> bool {
        matches!(self.status, ProfitStatus::Exact | ProfitStatus::Estimated)
    }

    fn dto(&self) -> Result<BillProfit, String> {
        let mut missing_items: Vec<ProfitItem> = vec![];
        for l in self.lines.iter().filter(|l| l.cost.is_none()) {
            if !missing_items.iter().any(|m| m.item_id == l.line.item_id) {
                missing_items.push(ProfitItem {
                    item_id: l.line.item_id.clone(),
                    item_name: l.line.item_name.clone(),
                });
            }
        }
        let sale = self.bill.total_paise;
        let profit = self
            .counted()
            .then(|| sub(sale, self.cost, LIMIT))
            .transpose()?;
        Ok(BillProfit {
            invoice_id: self.bill.id.clone(),
            invoice_number: self.bill.number.clone(),
            invoice_date: self.bill.date.clone(),
            party_id: self.bill.party_id.clone(),
            party_name: self.bill.party_name.clone(),
            status: self.status,
            sale_paise: sale.to_string(),
            cost_paise: profit.map(|_| self.cost.to_string()),
            profit_paise: profit.map(|p| p.to_string()),
            percent_of_sale: profit
                .map(|p| math::percent_of_sale(p, sale))
                .transpose()?
                .flatten(),
            missing_items,
        })
    }
}

fn line_dto(l: &PricedLine<'_>) -> Result<ProfitLine, String> {
    let qty = money::decimal(&l.line.final_qty, 3, "Final Qty")?;
    let cost = l.cost.as_ref();
    Ok(ProfitLine {
        item_id: l.line.item_id.clone(),
        item_name: l.line.item_name.clone(),
        unit: l.line.unit.clone(),
        final_qty: l.line.final_qty.clone(),
        amount_paise: l.line.amount_paise.to_string(),
        discount_share_paise: sub(l.line.amount_paise, l.sale, LIMIT)?.to_string(),
        sale_paise: l.sale.to_string(),
        status: match cost {
            None => ProfitStatus::Missing,
            Some(c) if c.estimated => ProfitStatus::Estimated,
            Some(_) => ProfitStatus::Exact,
        },
        source: cost.map(|c| c.source.clone()),
        unit_cost_millipaise: cost
            .map(|c| unit_cost(c.paise, qty))
            .transpose()?
            .flatten()
            .map(|v| v.to_string()),
        cost_paise: cost.map(|c| c.paise.to_string()),
        profit_paise: cost
            .map(|c| sub(l.sale, c.paise, LIMIT))
            .transpose()?
            .map(|v| v.to_string()),
    })
}

/// Sale and cost of the counted bills of one group, and how many bills it has.
#[derive(Default)]
struct Sum {
    bills: i64,
    counted: i64,
    estimated: i64,
    sale: i64,
    cost: i64,
}

impl Sum {
    /// A bill of this group; `part` is its sale, cost and Estimated mark, or None when it
    /// does not count.
    fn add(&mut self, part: Option<(i64, i64, bool)>) -> Result<(), String> {
        self.bills += 1;
        if let Some((sale, cost, estimated)) = part {
            self.counted += 1;
            self.estimated += i64::from(estimated);
            self.sale = add(self.sale, sale, LIMIT)?;
            self.cost = add(self.cost, cost, LIMIT)?;
        }
        Ok(())
    }

    fn profit(&self) -> Result<i64, String> {
        sub(self.sale, self.cost, LIMIT)
    }

    fn row(&self, id: String, name: String) -> Result<ProfitRow, String> {
        let profit = self.profit()?;
        Ok(ProfitRow {
            id,
            name,
            bill_count: self.bills,
            counted_count: self.counted,
            estimated_count: self.estimated,
            sale_paise: self.sale.to_string(),
            cost_paise: self.cost.to_string(),
            profit_paise: profit.to_string(),
            percent_of_sale: math::percent_of_sale(profit, self.sale)?,
        })
    }
}

/// (id, name, part) of every group this bill belongs to; `part` as in `Sum::add`.
type Part<'a> = (&'a str, &'a str, Option<(i64, i64, bool)>);

fn parts<'a>(bill: &'a Priced<'a>, group: ProfitGroup) -> Result<Vec<Part<'a>>, String> {
    let whole = bill.counted().then_some((
        bill.bill.total_paise,
        bill.cost,
        bill.status == ProfitStatus::Estimated,
    ));
    Ok(match group {
        ProfitGroup::Bill => vec![],
        ProfitGroup::Party => vec![(&bill.bill.party_id, &bill.bill.current_party_name, whole)],
        ProfitGroup::Month => {
            let month = bill
                .bill
                .date
                .get(..7)
                .ok_or("Stored bill date is invalid")?;
            vec![(month, month, whole)]
        }
        ProfitGroup::Item => {
            // An item on two lines is one bill of that item.
            let mut items: BTreeMap<&str, Part<'a>> = BTreeMap::new();
            for l in &bill.lines {
                let (_, _, sum) = items.entry(&l.line.item_id).or_insert((
                    &l.line.item_id,
                    &l.line.current_item_name,
                    bill.counted().then_some((0, 0, false)),
                ));
                if let (Some((sale, cost, estimated)), Some(c)) = (sum, &l.cost) {
                    *sale = add(*sale, l.sale, LIMIT)?;
                    *cost = add(*cost, c.paise, LIMIT)?;
                    *estimated |= c.estimated;
                }
            }
            items.into_values().collect()
        }
    })
}

fn by_invoice(lines: Vec<Line>) -> HashMap<String, Vec<Line>> {
    let mut map: HashMap<String, Vec<Line>> = HashMap::new();
    for line in lines {
        map.entry(line.invoice_id.clone()).or_default().push(line);
    }
    map
}

impl Backend {
    /// Profit of every bill in a period, by bill, party, item or month, with the period lines
    /// that belong to no bill. The sums are the same for every group.
    pub fn profit_report(&self, filter: ProfitFilter) -> Result<ProfitReport, String> {
        let (from, to) = date_range(filter.from_date, filter.to_date)?;
        let (from, to) = (from.as_deref(), to.as_deref());
        let mut c = self.connection()?;
        let tx = c.transaction().map_err(sqlite::error)?;
        let business = required_business(&tx)?.id;
        let lines = by_invoice(store::lines(&tx, &business, None, from, to)?);

        let mut total = Sum::default();
        let mut imported_count = 0;
        let mut bills = vec![];
        let mut groups: HashMap<String, (String, Sum)> = HashMap::new();
        for bill in store::bills(&tx, &business, None, from, to)? {
            let priced = Priced::new(&bill, lines.get(&bill.id).map_or(&[], Vec::as_slice))?;
            if filter.group == ProfitGroup::Bill {
                bills.push(priced.dto()?);
            }
            if priced.status == ProfitStatus::Imported {
                imported_count += 1;
                continue;
            }
            let estimated = priced.status == ProfitStatus::Estimated;
            total.add(
                priced
                    .counted()
                    .then_some((bill.total_paise, priced.cost, estimated)),
            )?;
            for (id, name, part) in parts(&priced, filter.group)? {
                groups
                    .entry(id.into())
                    .or_insert_with(|| (name.into(), Sum::default()))
                    .1
                    .add(part)?;
            }
        }
        if filter.group != ProfitGroup::Bill {
            let (sale, cost) = groups.values().try_fold((0, 0), |(sale, cost), (_, g)| {
                Ok::<_, String>((add(sale, g.sale, LIMIT)?, add(cost, g.cost, LIMIT)?))
            })?;
            if (sale, cost) != (total.sale, total.cost) {
                return Err("Profit totals do not match their bills".into());
            }
        }
        let mut rows = groups
            .into_iter()
            .map(|(id, (name, sum))| sum.row(id, name))
            .collect::<Result<Vec<_>, _>>()?;
        rows.sort_by_cached_key(|row| (row.name.to_lowercase(), row.id.clone()));

        let (mut adjustments, mut corrections) = (0, 0);
        for (purchase, value) in store::value_changes(&tx, &business, from, to)? {
            let sum = if purchase {
                &mut adjustments
            } else {
                &mut corrections
            };
            *sum = add(*sum, value, LIMIT)?;
        }
        let (mut charges, mut discounts) = (0, 0);
        for (charge, discount) in store::outside_item_cost(&tx, &business, from, to)? {
            charges = sub(charges, charge, LIMIT)?;
            discounts = add(discounts, discount, LIMIT)?;
        }
        let profit = total.profit()?;
        let after = [adjustments, corrections, charges, discounts]
            .into_iter()
            .try_fold(profit, |sum, line| add(sum, line, LIMIT))?;
        Ok(ProfitReport {
            bills,
            rows,
            bill_count: total.bills,
            counted_count: total.counted,
            estimated_count: total.estimated,
            need_cost_count: total.bills - total.counted,
            imported_count,
            sale_paise: total.sale.to_string(),
            cost_paise: total.cost.to_string(),
            profit_paise: profit.to_string(),
            percent_of_sale: math::percent_of_sale(profit, total.sale)?,
            stock_cost_adjustments_paise: adjustments.to_string(),
            stock_corrections_paise: corrections.to_string(),
            purchase_charges_paise: charges.to_string(),
            purchase_discounts_paise: discounts.to_string(),
            profit_after_paise: after.to_string(),
        })
    }

    /// Profit of one saved bill, line by line, to explain it.
    pub fn invoice_profit(&self, invoice_id: &str) -> Result<InvoiceProfit, String> {
        let id = text(invoice_id, "Invoice", 128, true)?;
        let mut c = self.connection()?;
        let tx = c.transaction().map_err(sqlite::error)?;
        let business = required_business(&tx)?.id;
        let bill = store::bills(&tx, &business, Some(&id), None, None)?
            .pop()
            .ok_or("Invoice was not found")?;
        let lines = store::lines(&tx, &business, Some(&id), None, None)?;
        let priced = Priced::new(&bill, &lines)?;
        Ok(InvoiceProfit {
            bill: priced.dto()?,
            lines: priced
                .lines
                .iter()
                .map(line_dto)
                .collect::<Result<_, _>>()?,
        })
    }
}
