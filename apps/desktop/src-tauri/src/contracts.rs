//! Neutral IPC data contracts shared by the domain, application and storage.
//! Field names and serde representations are part of the stable command boundary.

use serde::{Deserialize, Serialize};

macro_rules! dto {
    ($name:ident { $($(#[$meta:meta])* $field:ident: $ty:ty),* $(,)? }) => {
        #[derive(Clone, Debug, Deserialize, Serialize, PartialEq, Eq)]
        #[serde(rename_all = "camelCase", deny_unknown_fields)]
        pub struct $name { $($(#[$meta])* pub $field: $ty),* }
    };
}

dto!(Business {
    id: String,
    name: String,
    address: String,
    phone: String
});
dto!(BusinessInput {
    name: String,
    address: String,
    phone: String
});
dto!(Party {
    city: String,
    id: String,
    name: String,
    phone: String,
    address: String,
    outstanding_paise: String
});
dto!(PartyInput {
    #[serde(default)]
    city: String,
    name: String,
    phone: String,
    address: String
});
dto!(PartyCityInput {
    party_id: String,
    city: String
});
dto!(Item {
    id: String,
    name: String,
    unit: String,
    sale_rate_paise: String,
    qty_precision: u8,
    brand: String,
    packing: String
});
dto!(ItemInput {
    name: String,
    unit: String,
    sale_rate_paise: String,
    qty_precision: u8,
    brand: String,
    packing: String
});
dto!(LineInput {
    item_id: String,
    packs: String,
    qty: String,
    rate_paise: String
});
dto!(DiscountInput {
    kind: String,
    value: String
});
dto!(DraftEditorLine {
    item_id: String,
    packs: String,
    qty: String,
    rate: String
});
dto!(DraftEditorState { invoice_date: String, due_date: String, lines: Vec<DraftEditorLine>, discount: String, received: String });
#[derive(Clone, Debug, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct InvoiceInput {
    pub idempotency_key: String,
    pub party_id: String,
    pub invoice_date: String,
    pub due_date: Option<String>,
    pub notes: String,
    pub lines: Vec<LineInput>,
    pub discount: DiscountInput,
    pub received_paise: String,
    pub payment_method: String,
    // Omit absent metadata to preserve existing invoice request fingerprints.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub editor_state: Option<DraftEditorState>,
}
dto!(InvoiceLine {
    item_id: String,
    item_name: String,
    unit: String,
    brand: String,
    packing: String,
    packs: String,
    qty: String,
    final_qty: String,
    rate_paise: String,
    amount_paise: String
});
dto!(Totals { lines: Vec<InvoiceLine>, subtotal_paise: String, discount_paise: String, total_paise: String, received_paise: String, balance_paise: String });
dto!(Invoice { id: String, invoice_number: String, invoice_date: String, due_date: Option<String>, notes: String, party_id: String, party_name: String, party_address: String, party_phone: String, business: Business, revision: i64, status: String, lines: Vec<InvoiceLine>, subtotal_paise: String, discount_paise: String, total_paise: String, received_paise: String, balance_paise: String });
dto!(InvoiceSummary {
    id: String,
    invoice_number: String,
    invoice_date: String,
    party_name: String,
    status: String,
    total_paise: String,
    received_paise: String,
    balance_paise: String
});
dto!(Bootstrap { business: Option<Business>, parties: Vec<Party>, items: Vec<Item>, invoices: Vec<InvoiceSummary>, draft: Option<InvoiceInput> });
dto!(Health {
    integrity: String,
    foreign_key_violations: i64,
    schema_version: i64,
    database_path: String,
    startup_backup_status: String
});

dto!(PaymentAllocation {
    invoice_id: String,
    amount_paise: String
});
dto!(PaymentInput { idempotency_key: String, party_id: String, payment_date: String, amount_paise: String, method: String, reference: String, notes: String, allocations: Vec<PaymentAllocation> });
dto!(Payment { id: String, party_name: String, idempotency_key: String, party_id: String, payment_date: String, amount_paise: String, method: String, reference: String, notes: String, allocations: Vec<PaymentAllocation>, status: String, reversal_reason: Option<String>, reversed_at: Option<String>, created_at: String });
dto!(ListFilter { party_id: Option<String>, from_date: Option<String>, to_date: Option<String>, offset: i64, limit: i64 });
dto!(PaymentPage { rows: Vec<Payment>, total_rows: i64, active_total_paise: String });
dto!(ReversePaymentInput {
    payment_id: String,
    idempotency_key: String,
    reason: String
});
dto!(AmendInvoiceInput {
    invoice_id: String,
    expected_revision: i64,
    input: InvoiceInput,
    reason: String
});
dto!(CancelInvoiceInput {
    invoice_id: String,
    expected_revision: i64,
    idempotency_key: String,
    reason: String
});
dto!(InvoiceRevision {
    revision: i64,
    action: String,
    reason: String,
    created_at: String,
    invoice: Invoice
});
dto!(ReportFilter { kind: String, party_id: Option<String>, from_date: Option<String>, to_date: Option<String>, as_of_date: String, offset: i64, limit: i64 });
dto!(ReportRow { id: String, date: String, kind: String, reference: String, party_id: String, party_name: String, debit_paise: String, credit_paise: String, balance_paise: String, due_date: Option<String>, aging_bucket: String });
dto!(FinancialReport { dataset_token: String, rows: Vec<ReportRow>, total_rows: i64, debit_paise: String, credit_paise: String, balance_paise: String, opening_balance_paise: String, closing_balance_paise: String });

#[derive(Clone, Debug, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct WorkspacePreferences {
    pub density: String,
    pub sales_columns: String,
    #[serde(default = "standard_entry_columns")]
    pub entry_columns: String,
}
fn standard_entry_columns() -> String {
    "STANDARD".into()
}
