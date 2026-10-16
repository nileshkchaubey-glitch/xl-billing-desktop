//! Master validation and atomic master/audit mutations. Only validated values
//! reach storage; changing masters never rewrites saved invoice snapshots.

use super::{
    dto::*,
    invoices::party_outstanding,
    support::{audit, json, required_business, text},
    Backend,
};
use crate::{
    domain::money,
    infrastructure::{queries, sqlite, writes},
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
        let party = Party {
            id: sqlite::id(),
            name: text(&input.name, "Party name", 160, true)?,
            phone: text(&input.phone, "Party phone", 60, false)?,
            address: text(&input.address, "Party address", 2000, false)?,
            city: text(&input.city, "City", 160, false)?,
            outstanding_paise: "0".into(),
        };
        let mut connection = self.connection()?;
        let transaction = connection
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(sqlite::error)?;
        let business = required_business(&transaction)?;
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
