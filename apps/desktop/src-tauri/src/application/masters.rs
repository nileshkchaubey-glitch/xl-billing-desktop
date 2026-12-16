//! Master validation and atomic master/audit mutations. Only validated values
//! reach storage; changing masters never rewrites saved invoice snapshots.

use super::{
    dto::*,
    invoices::party_outstanding,
    support::{audit, json, required_business, text},
    Backend,
};
use crate::{
    domain::{money, numbering},
    infrastructure::{openings, queries, sqlite, writes},
};
use rusqlite::TransactionBehavior;

impl Backend {
    pub fn save_business(&self, input: BusinessInput) -> Result<Business, String> {
        let name = text(&input.name, "Business name", 160, true)?;
        let address = text(&input.address, "Business address", 2000, false)?;
        let phone = text(&input.phone, "Business phone", 60, false)?;
        let mut connection = self.connection()?;
        let transaction = connection
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(sqlite::error)?;
        let previous = queries::business(&transaction)?;
        let business = Business {
            id: previous
                .as_ref()
                .map(|value| value.id.clone())
                .unwrap_or_else(sqlite::id),
            name,
            address,
            phone,
        };
        let now = sqlite::timestamp();
        writes::save_business(&transaction, &business, &now)?;
        audit(
            &transaction,
            &business.id,
            "business",
            &business.id,
            if previous.is_some() {
                "UPDATED"
            } else {
                "CREATED"
            },
            previous.as_ref().map(json).transpose()?,
            &business,
        )?;
        transaction.commit().map_err(sqlite::error)?;
        Ok(business)
    }

    pub fn create_party(&self, input: PartyInput) -> Result<Party, String> {
        let hash = sqlite::checksum(json(&input)?.as_bytes());
        let today = chrono::Utc::now()
            .with_timezone(
                &chrono::FixedOffset::east_opt(19_800).ok_or("Invalid business timezone")?,
            )
            .format("%Y-%m-%d")
            .to_string();
        let amount = if let Some(creation) = &input.creation {
            text(
                &creation.idempotency_key,
                "Party creation request key",
                128,
                true,
            )?;
            numbering::date(&creation.opening_date, "Opening date")?;
            if creation.opening_date > today {
                return Err("Opening date cannot be in the future".into());
            }
            money::paise(&creation.opening_balance_paise, "Opening balance")?
        } else {
            0
        };
        let mut party = Party {
            id: sqlite::id(),
            name: text(&input.name, "Party name", 160, true)?,
            phone: text(&input.phone, "Party phone", 60, false)?,
            address: text(&input.address, "Party address", 2000, false)?,
            city: text(&input.city, "City", 160, false)?,
            party_type: input.party_type,
            outstanding_paise: "0".into(),
        };
        if party.party_type == PartyType::Supplier && amount != 0 {
            return Err("Opening balance is money a customer owes you. A Supplier only Party cannot have one; choose Customer or Both.".into());
        }
        let mut connection = self.connection()?;
        let transaction = connection
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(sqlite::error)?;
        let business = required_business(&transaction)?;
        if let Some(creation) = &input.creation {
            if let Some((previous_hash, id)) =
                writes::party_creation_replay(&transaction, &creation.idempotency_key)?
            {
                if previous_hash != hash {
                    return Err("Party creation request key was used for different data. Retry the original request or reopen Add Party.".into());
                }
                let mut saved = queries::party(&transaction, &id, &business.id)?;
                saved.outstanding_paise = party_outstanding(&transaction, &id)?.to_string();
                return Ok(saved);
            }
        }
        if writes::party_name_exists(&transaction, &business.id, &party.name)? {
            return Err("A Party with this name already exists. Choose the existing Party; no opening balance was added.".into());
        }
        let now = sqlite::timestamp();
        writes::insert_party(&transaction, &business.id, &party, &now)?;
        audit(
            &transaction,
            &business.id,
            "party",
            &party.id,
            "CREATED",
            None,
            &party,
        )?;
        if let Some(creation) = &input.creation {
            if amount > 0 {
                let opening = openings::create_manual(
                    &transaction,
                    &business.id,
                    &party.id,
                    amount,
                    &creation.opening_date,
                    &creation.idempotency_key,
                )?;
                audit(
                    &transaction,
                    &business.id,
                    "opening_receivable",
                    &opening.id,
                    "MANUAL_CREATED",
                    None,
                    &opening,
                )?;
            }
            writes::record_party_creation(
                &transaction,
                &creation.idempotency_key,
                &hash,
                &party.id,
            )?;
        }
        party.outstanding_paise = party_outstanding(&transaction, &party.id)?.to_string();
        transaction.commit().map_err(sqlite::error)?;
        Ok(party)
    }

    /// City is current master data; issued invoice snapshots are never rewritten.
    pub fn update_party_city(&self, input: PartyCityInput) -> Result<Party, String> {
        let city = text(&input.city, "City", 160, false)?;
        let mut connection = self.connection()?;
        let transaction = connection
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(sqlite::error)?;
        let business = required_business(&transaction)?;
        let mut previous = queries::party(&transaction, &input.party_id, &business.id)?;
        previous.outstanding_paise = party_outstanding(&transaction, &previous.id)?.to_string();
        let mut party = previous.clone();
        party.city = city;
        writes::update_party_city(&transaction, &business.id, &party, &sqlite::timestamp())?;
        audit(
            &transaction,
            &business.id,
            "party",
            &party.id,
            "CITY_UPDATED",
            Some(json(&previous)?),
            &party,
        )?;
        transaction.commit().map_err(sqlite::error)?;
        Ok(party)
    }

    /// Update current contact data only; balances and issued snapshots retain their authority.
    pub fn update_party(&self, input: PartyUpdateInput) -> Result<Party, String> {
        let name = text(&input.name, "Party name", 160, true)?;
        let phone = text(&input.phone, "Party phone", 60, false)?;
        let address = text(&input.address, "Party address", 2000, false)?;
        let city = text(&input.city, "City", 160, false)?;
        let mut connection = self.connection()?;
        let tx = connection
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(sqlite::error)?;
        let business = required_business(&tx)?;
        let mut previous = queries::party(&tx, &input.party_id, &business.id)?;
        previous.outstanding_paise = party_outstanding(&tx, &previous.id)?.to_string();
        // Imported profiles can contain distinct identities with the same name.
        // Retaining such a name is safe; renaming to another identity's name is not.
        if name != previous.name
            && writes::other_party_name_exists(&tx, &business.id, &previous.id, &name)?
        {
            return Err("A Party with this name already exists. Choose a different name; records cannot be merged here.".into());
        }
        let party = Party {
            name,
            phone,
            address,
            city,
            party_type: input.party_type.unwrap_or(previous.party_type),
            ..previous.clone()
        };
        if party == previous {
            return Ok(previous);
        }
        check_party_type_change(&tx, &business.id, &previous, &party)?;
        writes::update_party(&tx, &business.id, &party, &sqlite::timestamp())?;
        audit(
            &tx,
            &business.id,
            "party",
            &party.id,
            "UPDATED",
            Some(json(&previous)?),
            &party,
        )?;
        tx.commit().map_err(sqlite::error)?;
        Ok(party)
    }

    /// Unit and precision are deliberately absent from the edit contract.
    pub fn update_item(&self, input: ItemUpdateInput) -> Result<Item, String> {
        let name = text(&input.name, "Item name", 160, true)?;
        let brand = text(&input.brand, "Brand", 160, false)?;
        let packing = text(&input.packing, "Packing", 160, false)?;
        let rate = money::paise(&input.sale_rate_paise, "Sale rate")?;
        let mut connection = self.connection()?;
        let tx = connection
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(sqlite::error)?;
        let business = required_business(&tx)?;
        let previous = queries::item(&tx, &input.item_id, &business.id)?;
        if name != previous.name
            && writes::other_item_name_exists(&tx, &business.id, &previous.id, &name)?
        {
            return Err("An Item with this name already exists. Choose a different name; records cannot be merged here.".into());
        }
        let item = Item {
            name,
            brand,
            packing,
            sale_rate_paise: rate.to_string(),
            ..previous.clone()
        };
        if item == previous {
            return Ok(previous);
        }
        writes::update_item(&tx, &business.id, &item, rate, &sqlite::timestamp())?;
        audit(
            &tx,
            &business.id,
            "item",
            &item.id,
            "UPDATED",
            Some(json(&previous)?),
            &item,
        )?;
        tx.commit().map_err(sqlite::error)?;
        Ok(item)
    }

    pub fn create_item(&self, input: ItemInput) -> Result<Item, String> {
        if input.qty_precision > 3 {
            return Err("Item Qty precision must be between 0 and 3".into());
        }
        let rate = money::paise(&input.sale_rate_paise, "Sale rate")?;
        let item = Item {
            id: sqlite::id(),
            name: text(&input.name, "Item name", 160, true)?,
            unit: text(&input.unit, "Unit", 30, true)?,
            sale_rate_paise: rate.to_string(),
            qty_precision: input.qty_precision,
            brand: text(&input.brand, "Brand", 160, false)?,
            packing: text(&input.packing, "Packing", 160, false)?,
        };
        let mut connection = self.connection()?;
        let transaction = connection
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(sqlite::error)?;
        let business = required_business(&transaction)?;
        let now = sqlite::timestamp();
        writes::insert_item(&transaction, &business.id, &item, rate, &now)?;
        audit(
            &transaction,
            &business.id,
            "item",
            &item.id,
            "CREATED",
            None,
            &item,
        )?;
        transaction.commit().map_err(sqlite::error)?;
        Ok(item)
    }
}

/// A Party with sale bills, an opening receivable or Payment-In cannot become
/// Supplier only, because its bills and dues would disappear from sale screens.
/// A Party with purchase bills, an opening To pay or Payment-Out cannot become Customer
/// only, for the same reason on purchase screens (#97, #100).
pub(super) fn check_party_type_change(
    connection: &rusqlite::Connection,
    business_id: &str,
    previous: &Party,
    next: &Party,
) -> Result<(), String> {
    if next.party_type == PartyType::Supplier
        && previous.party_type != PartyType::Supplier
        && writes::party_has_sales_history(connection, business_id, &previous.id)?
    {
        return Err(format!(
            "{} has sale bills, an opening balance or Payment-In, so it cannot be Supplier only. Choose Both instead.",
            previous.name
        ));
    }
    if next.party_type == PartyType::Customer
        && previous.party_type != PartyType::Customer
        && (crate::infrastructure::purchases::party_has_purchases(
            connection,
            business_id,
            &previous.id,
        )? || crate::infrastructure::payments_out::party_has_payables(
            connection,
            business_id,
            &previous.id,
        )?)
    {
        return Err(format!(
            "{} has purchase bills, an opening To pay or Payment-Out, so it cannot be Customer only. Choose Both instead.",
            previous.name
        ));
    }
    Ok(())
}
