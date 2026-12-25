//! Neutral IPC data contracts shared by the domain, application and storage.
//! Field names and serde representations are part of the stable command boundary.

use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Debug, Deserialize, Serialize, PartialEq, Eq)]
pub enum InvoiceNumberingMode {
    #[serde(rename = "XL_FY")]
    XlFinancialYear,
    #[serde(rename = "INV_CONTINUOUS")]
    InvContinuous,
}

/// Who a Party is to the business. Stored in `parties.party_type` (migration 0012).
#[derive(Clone, Copy, Debug, Default, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum PartyType {
    #[default]
    Customer,
    Supplier,
    Both,
}

impl PartyType {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Customer => "CUSTOMER",
            Self::Supplier => "SUPPLIER",
            Self::Both => "BOTH",
        }
    }
    pub fn parse(value: &str) -> Result<Self, String> {
        match value {
            "CUSTOMER" => Ok(Self::Customer),
            "SUPPLIER" => Ok(Self::Supplier),
            "BOTH" => Ok(Self::Both),
            _ => Err("Party type must be Customer, Supplier or Both".into()),
        }
    }
    /// Keeps request hashes of Customer parties identical to schema 11 requests.
    pub fn is_customer(&self) -> bool {
        *self == Self::Customer
    }
}

macro_rules! dto {
    ($name:ident { $($(#[$meta:meta])* $field:ident: $ty:ty),* $(,)? }) => {
        #[derive(Clone, Debug, Deserialize, Serialize, PartialEq, Eq)]
        #[serde(rename_all = "camelCase", deny_unknown_fields)]
        pub struct $name { $($(#[$meta])* pub $field: $ty),* }
    };
}

dto!(InvoiceNumberingConfiguration {
    mode: InvoiceNumberingMode
});
dto!(InvoiceNumberPreview {
    mode: InvoiceNumberingMode,
    invoice_date: String,
    next_number: String
});

dto!(DashboardPeriod {
    from_date: String,
    to_date: String
});
dto!(DashboardPoint {
    date: String,
    sales_paise: String,
    invoice_count: i64
});
dto!(DashboardSnapshot {
    period: DashboardPeriod,
    sales_paise: String,
    invoice_count: i64,
    receipts_paise: String,
    reversals_paise: String,
    payments_received_paise: String,
    non_cash_discounts_paise: String,
    outstanding_paise: String,
    receivable_count: i64,
    series: Vec<DashboardPoint>,
    recent_invoices: Vec<ReportRow>
});
dto!(SalesBenchmark {
    achieved_percent: String,
    remaining_percent: String,
    exceeded_percent: String,
    remaining_paise: String,
    state: String
});
dto!(DashboardComparison {
    baseline: DashboardSnapshot,
    sales_delta_paise: String,
    payments_delta_paise: String,
    outstanding_delta_paise: String,
    benchmark: Option<SalesBenchmark>
});
dto!(DashboardProjection {
    #[serde(flatten)]
    current: DashboardSnapshot,
    comparison: Option<DashboardComparison>,
    due_now_paise: String,
    due_now_count: i64
});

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
    // Audit snapshots written before schema 12 have no type: they were customers.
    #[serde(default)]
    party_type: PartyType,
    outstanding_paise: String
});
dto!(PartyDueTotal {
    party_count: usize,
    /// Checked sum of the Due of the asked Parties.
    due_paise: String
});
dto!(PartyCreation {
    idempotency_key: String,
    opening_balance_paise: String,
    opening_date: String
});
dto!(PartyInput {
    #[serde(default)]
    creation: Option<PartyCreation>,
    #[serde(default)]
    city: String,
    #[serde(default, skip_serializing_if = "PartyType::is_customer")]
    party_type: PartyType,
    name: String,
    phone: String,
    address: String
});
dto!(PartyCityInput {
    party_id: String,
    city: String
});
dto!(PartyUpdateInput {
    party_id: String,
    name: String,
    phone: String,
    address: String,
    city: String,
    /// Missing keeps the saved type.
    #[serde(default)]
    party_type: Option<PartyType>
});
dto!(ItemUpdateInput {
    item_id: String,
    name: String,
    brand: String,
    packing: String,
    sale_rate_paise: String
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
dto!(ImportedInvoiceInfo { source_id: String, batch_id: String, source_version: String, source_state: String, source_balance_paise: String, source_paid_paise: String, tax_paise: String, settlement_discount_paise: String, payment_terms: String, dispatch_status: String, unresolved_item_lines: Vec<usize> });
dto!(Invoice { #[serde(default, skip_serializing_if = "Option::is_none")] imported: Option<ImportedInvoiceInfo>, id: String, invoice_number: String, invoice_date: String, due_date: Option<String>, notes: String, party_id: String, party_name: String, party_address: String, party_phone: String, business: Business, revision: i64, status: String, lines: Vec<InvoiceLine>, subtotal_paise: String, discount_paise: String, total_paise: String, received_paise: String, balance_paise: String });
dto!(InvoiceSummary {
    #[serde(default)]
    imported: bool,
    id: String,
    invoice_number: String,
    invoice_date: String,
    due_date: Option<String>,
    party_name: String,
    status: String,
    total_paise: String,
    received_paise: String,
    balance_paise: String
});
dto!(PartyInvoiceHistory { invoices: Vec<InvoiceSummary>, latest_eligible_invoice_id: Option<String> });
dto!(ItemRateHistory {
    invoice_id: String,
    invoice_number: String,
    invoice_date: String,
    imported: bool,
    position: i64,
    quantity: String,
    unit: String,
    rate_paise: String
});
#[derive(Clone, Debug, Default, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ItemSalesTraceFilter {
    pub item_id: Option<String>,
    pub search: Option<ItemSalesTraceSearch>,
    pub offset: i64,
    pub limit: i64,
}

#[derive(Clone, Debug, Default, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ItemSalesTraceSearch {
    pub item_name: Option<String>,
    pub party_name: Option<String>,
    pub from_date: Option<String>,
    pub to_date: Option<String>,
    pub sort: Option<ItemSalesTraceSort>,
    pub descending: Option<bool>,
}

#[derive(Clone, Copy, Debug, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum ItemSalesTraceSort {
    Date,
    Item,
    Party,
    Rate,
}
dto!(ItemSalesTraceRow {
    invoice_id: String,
    invoice_number: String,
    invoice_date: String,
    imported: bool,
    position: i64,
    quantity: String,
    unit: String,
    rate_paise: String,
    item_name: String,
    party_name: String,
    amount_paise: String
});
dto!(ItemSalesTracePage { rows: Vec<ItemSalesTraceRow>, has_more: bool });
dto!(ImportedProfile {
    batch_id: String,
    source_sha256: String,
    cutoff_date: String,
    synthetic_only: bool
});
dto!(Bootstrap { business: Option<Business>, parties: Vec<Party>, items: Vec<Item>, invoices: Vec<InvoiceSummary>, draft: Option<InvoiceInput>, #[serde(default, skip_serializing_if = "Option::is_none")] imported_profile: Option<ImportedProfile> });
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
dto!(OpeningAllocation {
    opening_receivable_id: String,
    amount_paise: String
});
dto!(PaymentInput { idempotency_key: String, party_id: String, payment_date: String, amount_paise: String, method: String, reference: String, notes: String, allocations: Vec<PaymentAllocation>, #[serde(default, skip_serializing_if = "Vec::is_empty")] opening_allocations: Vec<OpeningAllocation> });
dto!(Payment { #[serde(default, skip_serializing_if = "Option::is_none")] source_mode: Option<String>, #[serde(default)] imported: bool, id: String, party_name: String, idempotency_key: String, party_id: String, payment_date: String, amount_paise: String, method: String, reference: String, notes: String, allocations: Vec<PaymentAllocation>, #[serde(default, skip_serializing_if = "Vec::is_empty")] opening_allocations: Vec<OpeningAllocation>, status: String, reversal_reason: Option<String>, reversed_at: Option<String>, created_at: String });
dto!(ListFilter { party_id: Option<String>, from_date: Option<String>, to_date: Option<String>, offset: i64, limit: i64 });
dto!(PaymentPage { rows: Vec<Payment>, total_rows: i64, active_total_paise: String });
dto!(ReversePaymentInput {
    payment_id: String,
    idempotency_key: String,
    reason: String
});
dto!(MovePaymentToBinInput {
    payment_id: String,
    idempotency_key: String,
    reason: String
});
dto!(MoveInvoiceToBinInput {
    invoice_id: String,
    expected_revision: i64,
    idempotency_key: String,
    reason: String
});
#[derive(Clone, Debug, Deserialize, Serialize, PartialEq, Eq)]
pub enum RecycleBinTransactionType {
    Sale,
    #[serde(rename = "Payment-In")]
    PaymentIn,
}
dto!(RecycleBinFilter {
    party_id: Option<String>,
    from_date: Option<String>,
    to_date: Option<String>,
    offset: i64,
    limit: i64,
    #[serde(default)] transaction_type: Option<RecycleBinTransactionType>,
    #[serde(default)] search: Option<String>
});
impl From<ListFilter> for RecycleBinFilter {
    fn from(page: ListFilter) -> Self {
        Self {
            party_id: page.party_id,
            from_date: page.from_date,
            to_date: page.to_date,
            offset: page.offset,
            limit: page.limit,
            transaction_type: None,
            search: None,
        }
    }
}
impl From<&RecycleBinFilter> for ListFilter {
    fn from(filter: &RecycleBinFilter) -> Self {
        Self {
            party_id: filter.party_id.clone(),
            from_date: filter.from_date.clone(),
            to_date: filter.to_date.clone(),
            offset: filter.offset,
            limit: filter.limit,
        }
    }
}
dto!(RecycleBinEntry {
    id: String,
    transaction_date: String,
    reference: String,
    party_name: String,
    transaction_type: RecycleBinTransactionType,
    payment_method: Option<String>,
    amount_paise: String,
    deleted_on: String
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
    /// None on save retains the previously stored A5 print options.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub print_options: Option<InvoicePrintOptions>,
    pub density: String,
    pub sales_columns: String,
    #[serde(default = "standard_entry_columns")]
    pub entry_columns: String,
    /// None preserves existing widths on save; an empty object resets them.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub sales_column_widths: Option<SalesColumnWidths>,
}

#[derive(Clone, Debug, Default, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct SalesColumnWidths {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub sr_no: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub invoice: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub date: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub party: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub total: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub received: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub due: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub status: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub actions: Option<i64>,
}
#[derive(Clone, Debug, Default, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
pub enum InvoicePrintTemplate {
    #[default]
    Classic,
    CompactWholesaleA5,
}

#[derive(Clone, Debug, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct InvoicePrintOptions {
    /// Older schema-9 option documents omit this field and use Classic.
    #[serde(default)]
    pub default_template: InvoicePrintTemplate,
    #[serde(default = "default_true")]
    pub business_contact: bool,
    #[serde(default = "default_true")]
    pub party_contact: bool,
    #[serde(default = "default_true")]
    pub due_date: bool,
    #[serde(default = "default_true")]
    pub packs: bool,
    #[serde(default = "default_true")]
    pub qty: bool,
    #[serde(default = "default_true")]
    pub final_qty: bool,
    #[serde(default = "default_true")]
    pub unit: bool,
    #[serde(default = "default_true")]
    pub rate: bool,
    #[serde(default = "default_true")]
    pub brand_packing: bool,
    #[serde(default = "default_true")]
    pub subtotal_discount: bool,
    #[serde(default = "default_true")]
    pub received: bool,
    #[serde(default = "default_true")]
    pub notes: bool,
    #[serde(default = "default_false")]
    pub packing_summary: bool,
    #[serde(default = "default_true")]
    pub footer: bool,
    #[serde(default = "default_true")]
    pub signature: bool,
}
fn default_true() -> bool {
    true
}
fn default_false() -> bool {
    false
}
impl Default for InvoicePrintOptions {
    fn default() -> Self {
        Self {
            default_template: InvoicePrintTemplate::Classic,
            business_contact: true,
            party_contact: true,
            due_date: true,
            packs: true,
            qty: true,
            final_qty: true,
            unit: true,
            rate: true,
            brand_packing: true,
            subtotal_discount: true,
            received: true,
            notes: true,
            packing_summary: false,
            footer: true,
            signature: true,
        }
    }
}

fn standard_entry_columns() -> String {
    "STANDARD".into()
}

fn legacy_opening_source() -> String {
    "LEGACY".into()
}
dto!(OpeningReceivable {
    #[serde(default = "legacy_opening_source")]
    source: String,
    id: String,
    party_id: String,
    party_name: String,
    cutoff_date: String,
    amount_paise: String,
    paid_paise: String,
    balance_paise: String,
    revision: i64,
    batch_id: Option<String>,
    source_references: String,
    updated_at: String
});
dto!(OpeningCorrectionInput {
    id: String,
    expected_revision: i64,
    amount_paise: String,
    reason: String,
    idempotency_key: String
});
dto!(LegacyPreviewInput {
    #[serde(default)]
    independent_openings_approved: bool,
    source_path: String,
    cutoff_date: String,
    #[serde(default)]
    party_mappings: std::collections::BTreeMap<String, String>
});
dto!(LegacyImportInput {
    #[serde(default)]
    independent_openings_approved: bool,
    source_path: String,
    cutoff_date: String,
    source_sha256: String,
    destination_parent: String,
    confirmation: String,
    synthetic_only: bool,
    #[serde(default)]
    party_mappings: std::collections::BTreeMap<String, String>
});
dto!(LegacyPreviewParty {
    source_id: String,
    name: String,
    opening_paise: String
});
dto!(LegacyPartyResolution { invoice_source_id: String, reference: String, source_party_id: Option<String>, party_name: String, outstanding_paise: String, mapped_party_source_id: Option<String> });
dto!(LegacyImportPreview { independent_openings_approved: bool, invoice_count: usize, payment_count: usize, invoice_outstanding_paise: String, settlement_discount_paise: String, source_sha256: String, created_at: String, cutoff_date: String, business: BusinessInput, collection_counts: std::collections::BTreeMap<String, usize>, source_total_paise: String, source_paid_paise: String, opening_total_paise: String, parties: Vec<LegacyPreviewParty>, item_count: usize, archive_count: usize, cancelled_count: usize, warnings: Vec<String>, errors: Vec<String>, party_mappings: std::collections::BTreeMap<String, String>, party_resolutions: Vec<LegacyPartyResolution> });
dto!(LegacyImportResult { invoice_count: usize, payment_count: usize, directory: String, batch_id: String, source_sha256: String, party_count: usize, item_count: usize, archive_count: usize, opening_total_paise: String, #[serde(skip_serializing_if = "Option::is_none")] executable_path: Option<String> });
dto!(LegacyArchiveFilter { search: String, collection: Option<String>, offset: i64, limit: i64 });
dto!(LegacyArchiveRecord { id: String, batch_id: String, collection: String, source_id: String, reference: String, date: Option<String>, party_name: String, status: String, total_paise: String, paid_paise: String, body_json: String });
dto!(LegacyArchivePage { rows: Vec<LegacyArchiveRecord>, total_rows: i64 });

// Stock ledger (#92, migration 0013). Quantities are decimal strings in item units,
// money is decimal-string paise (signed for ledger rows), unit cost is millipaise per unit.
dto!(OpeningStockLine {
    item_id: String,
    qty: String,
    /// Paise per unit. None means "Cost missing" until Fix Cost (owner answer 6b).
    #[serde(default)]
    cost_rate_paise: Option<String>
});
dto!(OpeningStockInput {
    idempotency_key: String,
    start_date: String,
    lines: Vec<OpeningStockLine>
});
dto!(StockCorrectionLine {
    position: i64,
    item_id: String,
    item_name: String,
    unit: String,
    /// Entered qty: opening or counted qty; for Fix Cost the stock qty that was revalued.
    qty: String,
    /// Paise per unit (up to 3 decimals) entered for this line, if any.
    cost_rate_paise: Option<String>,
    /// Signed value change posted by this line ("0" when nothing was posted).
    value_paise: String,
    /// EXACT, ESTIMATED or MISSING; NONE when the line posted nothing (counted = stock).
    cost_status: String,
    #[serde(default)]
    qty_change: String,
    #[serde(default)]
    before_qty: String,
    #[serde(default)]
    after_qty: String,
    /// Average cost before and after the line (millipaise per unit); null if unknown or nothing posted.
    #[serde(default)]
    before_unit_cost_millipaise: Option<String>,
    #[serde(default)]
    after_unit_cost_millipaise: Option<String>
});
dto!(StockCorrection {
    id: String,
    kind: String,
    /// `SC/<FY>/0001` for Stock Count; null for the other kinds.
    #[serde(default)]
    number: Option<String>,
    business_date: String,
    reason: String,
    created_at: String,
    /// Sum of the lines' signed value changes, in paise.
    #[serde(default)]
    value_change_paise: String,
    lines: Vec<StockCorrectionLine>
});
// Manual corrections (#93, spec #48 section 4, FIN-13). Reason is one of DAMAGED,
// LOST_MISSING, COUNT_DIFFERENCE, OPENING_MISTAKE or OTHER; OTHER needs a note.
// Cost rates are paise per unit with up to 3 decimals ("48", "0.333").
dto!(StockAdjustInput {
    idempotency_key: String,
    item_id: String,
    counted_qty: String,
    /// Rate for added units only; blank uses the current average, or Cost missing if none.
    #[serde(default)]
    cost_rate_paise: Option<String>,
    reason: String,
    #[serde(default)]
    note: String
});
dto!(StockCountLineInput {
    item_id: String,
    counted_qty: String,
    #[serde(default)]
    cost_rate_paise: Option<String>
});
dto!(StockCountInput {
    idempotency_key: String,
    reason: String,
    #[serde(default)]
    note: String,
    lines: Vec<StockCountLineInput>
});
dto!(FixCostInput {
    idempotency_key: String,
    item_id: String,
    cost_rate_paise: String,
    reason: String,
    #[serde(default)]
    note: String
});
dto!(StockCorrectionFilter {
    /// OPENING, ADJUST, COUNT or FIX_COST; null lists every kind.
    #[serde(default)]
    kind: Option<String>,
    /// Inclusive business date range (YYYY-MM-DD); null means open.
    #[serde(default)]
    from_date: Option<String>,
    #[serde(default)]
    to_date: Option<String>,
    offset: i64,
    limit: i64
});
dto!(StockCorrectionPage {
    rows: Vec<StockCorrection>,
    total_rows: i64
});
dto!(ItemStockRow {
    item_id: String,
    item_name: String,
    unit: String,
    qty_precision: u8,
    active: bool,
    qty: String,
    value_paise: String,
    unit_cost_millipaise: Option<String>,
    cost_missing: bool,
    has_opening: bool,
    has_movements: bool,
    purchase_rate_paise: Option<String>,
    /// Cost typed by the owner, on an item without stock rows, when it is newer than the last buy.
    typed_cost_paise: Option<String>,
    min_stock: Option<String>
});
dto!(ItemStockList {
    start_date: Option<String>,
    rows: Vec<ItemStockRow>
});
dto!(StockMovementFilter {
    item_id: String,
    offset: i64,
    limit: i64
});
dto!(StockMovementRow {
    id: String,
    seq: i64,
    business_date: String,
    kind: String,
    source_type: String,
    source_id: String,
    source_reference: String,
    source_revision: i64,
    qty: String,
    value_paise: String,
    cost_status: String,
    balance_qty: String,
    balance_value_paise: String,
    balance_unit_cost_millipaise: Option<String>,
    balance_cost_missing: bool,
    reverses_id: Option<String>,
    reason: String,
    created_at: String
});
dto!(StockMovementPage {
    rows: Vec<StockMovementRow>,
    total_rows: i64
});
dto!(StockWarning {
    item_id: String,
    item_name: String,
    unit: String,
    before_qty: String,
    after_qty: String,
    cost_status: String
});

// Item costs for profit (#242, migration 0017, FIN-19). Decimal-string paise per unit.
dto!(ItemCostInput {
    item_id: String,
    cost_paise: String
});
dto!(ItemCostsInput {
    idempotency_key: String,
    lines: Vec<ItemCostInput>,
    /// Give the same costs to old bills, in the same save.
    #[serde(default)]
    old_bills: Option<OldBills>
});
dto!(OldBills {
    /// First bill date (YYYY-MM-DD).
    from_date: String,
    /// Also bills with a typed or filled cost that is different now.
    #[serde(default)]
    replace_estimates: bool
});
dto!(TypedCost {
    item_id: String,
    cost_paise: String,
    saved_at: String
});
dto!(ItemCostsSaved {
    /// Items without stock rows: the typed cost is saved on the item.
    typed: Vec<TypedCost>,
    /// Items whose stock had no cost: this many Fix Cost corrections.
    fixed: i64,
    old_bills: Option<CostFillResult>
});
dto!(CostFillInput {
    /// First bill date (YYYY-MM-DD).
    from_date: String,
    lines: Vec<ItemCostInput>,
    /// Also correct lines with a typed or filled cost. Stock and last buy costs never change.
    #[serde(default)]
    replace_estimates: bool,
    /// No lines typed: every item gives the cost it has now to its bills without one.
    #[serde(default)]
    known_costs: bool
});
dto!(SaveCostFillInput {
    idempotency_key: String,
    fill: CostFillInput
});
dto!(CostFillResult {
    bills: i64,
    lines: i64,
    /// Bills with a typed or filled cost that is different; changed only on request.
    old_cost_bills: i64
});
// The Item costs page (#243).
dto!(ItemCostList {
    /// The last 30 days, today included.
    from_date: String,
    to_date: String,
    /// Sale of these items in those days after bill discount, without imported bills.
    sale_paise: String,
    /// Sale of the items with a known cost as a whole percent, rounded down; None without a sale.
    known_percent: Option<i64>,
    /// Active items, most sold first.
    rows: Vec<ItemCostRow>
});
/// Average: from stock. Estimated: the last buy cost or the typed cost.
#[derive(Clone, Copy, Debug, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum ItemCostStatus {
    Average,
    Estimated,
    Missing,
}
dto!(ItemCostRow {
    item_id: String,
    item_name: String,
    unit: String,
    sale_paise: String,
    last_buy_rate_paise: Option<String>,
    /// Cost per unit that a new bill uses now; None means Cost missing.
    cost_millipaise: Option<String>,
    status: ItemCostStatus,
    /// Stock itself needs a cost: units without one are in stock, or sold out at ₹0.
    stock_cost_missing: bool
});

// Purchase bills (#97, migration 0014, spec #48 section 5, FIN-14). Money is decimal-string
// paise; round-off is signed ("-40", "40"). Nothing is paid yet: Payment-Out comes in #100.
dto!(PurchaseLineInput {
    item_id: String,
    /// Blank means Open Box (FIN-02). Required for a PACK rate.
    packs: String,
    /// Qty per pack (or the Open Box qty) at the Item's precision.
    qty: String,
    /// UNIT: rate per final unit, amount = round(final qty × rate). PACK: rate per pack,
    /// amount = packs × rate (owner answer 1b).
    rate_kind: String,
    rate_paise: String
});
#[derive(Clone, Debug, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct PurchaseInput {
    pub idempotency_key: String,
    pub supplier_id: String,
    /// Supplier's own bill no.; optional. A typed duplicate for the same supplier in the
    /// same financial year is refused (case and spaces ignored; owner answer 3b).
    #[serde(default)]
    pub supplier_bill_no: String,
    pub bill_date: String,
    #[serde(default)]
    pub due_date: Option<String>,
    #[serde(default)]
    pub notes: String,
    pub lines: Vec<PurchaseLineInput>,
    pub discount: DiscountInput,
    #[serde(default)]
    pub other_charges_label: String,
    /// Blank means 0.
    #[serde(default)]
    pub other_charges_paise: String,
    /// Signed paise between -99 and 99. None: auto to the nearest rupee.
    #[serde(default)]
    pub round_off_paise: Option<String>,
    /// Screen-only draft data (raw typed text); never part of the saved bill or its hash.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub editor_state: Option<serde_json::Value>,
    /// "Paid now" on a new bill: an allocated Payment-Out to this bill in the same save
    /// (#100). Not allowed on an edit. Omitted when nothing is paid.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub paid_now: Option<PaidNowInput>,
}
dto!(PurchaseLine {
    item_id: String,
    item_name: String,
    unit: String,
    brand: String,
    packing: String,
    packs: String,
    qty: String,
    final_qty: String,
    rate_kind: String,
    rate_paise: String,
    amount_paise: String,
    /// Rate per final unit (half-up); equals the rate for UNIT lines.
    unit_rate_paise: String,
    /// Item cost: amount plus its share of other charges − discount (#242). Null on a bill
    /// saved before schema 17: its cost was the amount only.
    #[serde(default)]
    cost_paise: Option<String>
});
dto!(PurchaseTotals {
    lines: Vec<PurchaseLine>,
    subtotal_paise: String,
    discount_paise: String,
    other_charges_paise: String,
    round_off_paise: String,
    total_paise: String
});
dto!(PurchaseBill {
    id: String,
    purchase_number: String,
    supplier_id: String,
    supplier_name: String,
    supplier_phone: String,
    supplier_address: String,
    supplier_bill_no: Option<String>,
    bill_date: String,
    due_date: Option<String>,
    notes: String,
    /// ACTIVE or CANCELLED.
    status: String,
    revision: i64,
    lines: Vec<PurchaseLine>,
    subtotal_paise: String,
    discount: DiscountInput,
    discount_paise: String,
    other_charges_label: String,
    other_charges_paise: String,
    round_off_paise: String,
    total_paise: String,
    /// Active Payment-Out allocated to this bill.
    paid_paise: String,
    /// Total − paid; 0 for a cancelled bill.
    to_pay_paise: String
});
dto!(PurchaseRevision {
    revision: i64,
    /// SAVED, AMENDED or CANCELLED.
    action: String,
    reason: String,
    created_at: String,
    purchase: PurchaseBill
});
dto!(PurchaseBinEntry {
    id: String,
    purchase_id: String,
    purchase_number: String,
    bill_date: String,
    supplier_name: String,
    total_paise: String,
    reason: String,
    deleted_at: String
});
dto!(PurchaseDetail {
    purchase: PurchaseBill,
    /// Oldest first.
    revisions: Vec<PurchaseRevision>,
    bin_entry: Option<PurchaseBinEntry>,
    /// False for bills outside stock (dated before the stock start, or saved before stock started).
    stock_posted: bool
});
dto!(AmendPurchaseInput {
    purchase_id: String,
    expected_revision: i64,
    /// The edited bill; its idempotency key is this edit's request key.
    input: PurchaseInput,
    reason: String
});
dto!(CancelPurchaseInput {
    purchase_id: String,
    expected_revision: i64,
    idempotency_key: String,
    reason: String
});
dto!(MovePurchaseToBinInput {
    purchase_id: String,
    expected_revision: i64,
    idempotency_key: String,
    reason: String
});
dto!(PurchaseFilter {
    #[serde(default)]
    supplier_id: Option<String>,
    /// Inclusive bill date range (YYYY-MM-DD); null means open.
    #[serde(default)]
    from_date: Option<String>,
    #[serde(default)]
    to_date: Option<String>,
    /// ACTIVE or CANCELLED (includes Recycle Bin); null lists both.
    #[serde(default)]
    status: Option<String>,
    /// Our purchase no. or the supplier's bill no. (case and spaces ignored).
    #[serde(default)]
    search: Option<String>,
    offset: i64,
    limit: i64
});
dto!(PurchaseSummary {
    id: String,
    purchase_number: String,
    bill_date: String,
    due_date: Option<String>,
    supplier_id: String,
    supplier_name: String,
    supplier_bill_no: Option<String>,
    status: String,
    in_bin: bool,
    revision: i64,
    line_count: i64,
    total_paise: String,
    paid_paise: String,
    to_pay_paise: String
});
dto!(PurchasePage {
    rows: Vec<PurchaseSummary>,
    total_rows: i64,
    /// Sum of active bills' totals in this filter.
    active_total_paise: String
});
dto!(PurchaseRateHistory {
    purchase_id: String,
    purchase_number: String,
    bill_date: String,
    supplier_name: String,
    final_qty: String,
    unit: String,
    rate_kind: String,
    rate_paise: String,
    unit_rate_paise: String
});
dto!(ItemPurchaseRates {
    item_id: String,
    /// Last buy rate per unit from the newest active purchase; null if none.
    last_rate_paise: Option<String>,
    /// Up to 5 newest active purchase lines (Alt+Down history).
    history: Vec<PurchaseRateHistory>
});

// Payment-Out (#100, migration 0015, spec #48 section 6, FIN-15). Money is decimal-string
// paise. Method is CASH, BANK, UPI or OTHER.
dto!(PaidNowInput {
    /// More than 0 and at most the bill total.
    amount_paise: String,
    method: String,
    #[serde(default)]
    reference: String
});
dto!(OpeningPayableInput {
    idempotency_key: String,
    supplier_id: String,
    /// YYYY-MM-DD, not in the future.
    opening_date: String,
    /// More than 0.
    amount_paise: String,
    #[serde(default)]
    notes: String
});
dto!(OpeningPayable {
    id: String,
    supplier_id: String,
    supplier_name: String,
    opening_date: String,
    /// Latest version.
    amount_paise: String,
    paid_paise: String,
    due_paise: String,
    revision: i64,
    notes: String,
    updated_at: String
});
dto!(OpeningPayableCorrectionInput {
    id: String,
    expected_revision: i64,
    amount_paise: String,
    reason: String,
    idempotency_key: String
});
dto!(SupplierPaymentAllocationInput {
    /// PURCHASE or OPENING.
    kind: String,
    /// Purchase bill id or opening To pay id.
    target_id: String,
    amount_paise: String,
    /// The due the screen showed; refused when the bill changed since (stale balance).
    expected_due_paise: String
});
dto!(SupplierPaymentInput {
    idempotency_key: String,
    supplier_id: String,
    payment_date: String,
    amount_paise: String,
    method: String,
    #[serde(default)]
    reference: String,
    #[serde(default)]
    notes: String,
    /// 1–500 unique targets; the sum must equal the amount exactly (no advance).
    allocations: Vec<SupplierPaymentAllocationInput>
});
dto!(SupplierPaymentAllocation {
    kind: String,
    target_id: String,
    /// Purchase no. or "Opening To pay".
    reference: String,
    /// Bill date or opening date.
    date: String,
    amount_paise: String
});
dto!(SupplierPayment {
    id: String,
    supplier_id: String,
    supplier_name: String,
    payment_date: String,
    amount_paise: String,
    method: String,
    reference: String,
    notes: String,
    /// PAYMENT_OUT, or PAID_NOW when saved with its purchase bill.
    source: String,
    purchase_id: Option<String>,
    /// ACTIVE or REVERSED.
    status: String,
    idempotency_key: String,
    created_at: String,
    reversal_reason: Option<String>,
    reversed_at: Option<String>,
    allocations: Vec<SupplierPaymentAllocation>
});
dto!(SupplierPaymentBinEntry {
    id: String,
    payment_id: String,
    payment_date: String,
    reference: String,
    supplier_name: String,
    method: String,
    amount_paise: String,
    reason: String,
    deleted_at: String
});
dto!(SupplierPaymentDetail {
    payment: SupplierPayment,
    bin_entry: Option<SupplierPaymentBinEntry>
});
dto!(ReversePaymentOutInput {
    payment_id: String,
    idempotency_key: String,
    reason: String
});
dto!(SupplierPaymentFilter {
    #[serde(default)]
    supplier_id: Option<String>,
    /// Inclusive payment date range; null means open.
    #[serde(default)]
    from_date: Option<String>,
    #[serde(default)]
    to_date: Option<String>,
    /// ACTIVE or REVERSED; null lists both.
    #[serde(default)]
    status: Option<String>,
    offset: i64,
    limit: i64
});
dto!(SupplierPaymentPage {
    rows: Vec<SupplierPayment>,
    total_rows: i64,
    /// Sum of active payments in this filter.
    active_total_paise: String
});
dto!(SupplierToPay {
    supplier_id: String,
    supplier_name: String,
    /// Active purchase bill totals.
    purchases_paise: String,
    /// Opening To pay (latest version).
    opening_paise: String,
    /// Active Payment-Out allocations.
    paid_paise: String,
    /// purchases + opening − paid. Never netted with To receive.
    to_pay_paise: String
});
dto!(SupplierDue {
    /// OPENING or PURCHASE.
    kind: String,
    id: String,
    reference: String,
    supplier_bill_no: Option<String>,
    date: String,
    due_date: Option<String>,
    total_paise: String,
    paid_paise: String,
    due_paise: String
});
dto!(SupplierStatementFilter {
    supplier_id: String,
    #[serde(default)]
    from_date: Option<String>,
    #[serde(default)]
    to_date: Option<String>
});
dto!(SupplierStatementRow {
    id: String,
    date: String,
    /// OPENING_PAYABLE, OPENING_PAYABLE_CORRECTION, PURCHASE, PURCHASE_CANCELLED,
    /// PAYMENT_OUT or PAYMENT_OUT_REVERSED.
    kind: String,
    reference: String,
    /// Raises To pay.
    added_paise: String,
    /// Lowers To pay.
    paid_paise: String,
    /// Running To pay after this row.
    balance_paise: String
});
dto!(SupplierStatement {
    supplier_id: String,
    supplier_name: String,
    rows: Vec<SupplierStatementRow>,
    /// To pay before the from date.
    opening_balance_paise: String,
    added_paise: String,
    paid_paise: String,
    closing_balance_paise: String
});

// Stock and purchase reports (#102, spec #48 section 10). Read only. Money is
// decimal-string paise, quantities are item-unit text, unit costs are millipaise.
dto!(StockSummaryFilter {
    /// Stock as on this business date (rows dated on or before it); null means now.
    #[serde(default)]
    as_of_date: Option<String>
});
dto!(StockSummaryRow {
    item_id: String,
    item_name: String,
    unit: String,
    qty_precision: u8,
    active: bool,
    qty: String,
    value_paise: String,
    /// Average cost per unit; null when unknown.
    unit_cost_millipaise: Option<String>,
    min_stock: Option<String>,
    /// SHORT (below zero), LOW (at or below min stock), COST_MISSING or OK.
    status: String,
    short: bool,
    low: bool,
    cost_missing: bool
});
dto!(StockSummary {
    /// Null before opening stock started stock; rows are then empty.
    start_date: Option<String>,
    as_of_date: Option<String>,
    rows: Vec<StockSummaryRow>,
    /// Sum of every row's value (equals `item_stock` when as of now).
    total_value_paise: String,
    short_count: i64,
    low_count: i64,
    cost_missing_count: i64
});
dto!(ItemStockLedgerFilter {
    item_id: String,
    /// Inclusive business date range; null means open.
    #[serde(default)]
    from_date: Option<String>,
    #[serde(default)]
    to_date: Option<String>
});
dto!(ItemStockLedgerRow {
    id: String,
    seq: i64,
    business_date: String,
    kind: String,
    source_type: String,
    source_id: String,
    source_reference: String,
    in_qty: String,
    out_qty: String,
    /// Signed value change of this row.
    value_paise: String,
    cost_status: String,
    /// Running balance by business date, then posting order.
    balance_qty: String,
    balance_value_paise: String,
    reason: String
});
dto!(ItemStockLedger {
    item_id: String,
    item_name: String,
    unit: String,
    start_date: Option<String>,
    /// Balance of rows dated before the from date.
    opening_qty: String,
    opening_value_paise: String,
    in_qty: String,
    out_qty: String,
    in_value_paise: String,
    out_value_paise: String,
    closing_qty: String,
    closing_value_paise: String,
    rows: Vec<ItemStockLedgerRow>
});
dto!(PurchaseReportFilter {
    #[serde(default)]
    supplier_id: Option<String>,
    /// Inclusive bill date range; null means open.
    #[serde(default)]
    from_date: Option<String>,
    #[serde(default)]
    to_date: Option<String>
});
dto!(PurchaseReportRow {
    id: String,
    purchase_number: String,
    bill_date: String,
    due_date: Option<String>,
    supplier_id: String,
    supplier_name: String,
    supplier_bill_no: Option<String>,
    line_count: i64,
    subtotal_paise: String,
    discount_paise: String,
    other_charges_paise: String,
    round_off_paise: String,
    total_paise: String,
    paid_paise: String,
    to_pay_paise: String
});
dto!(PurchaseReport {
    /// Active bills only, oldest first.
    rows: Vec<PurchaseReportRow>,
    bill_count: i64,
    subtotal_paise: String,
    discount_paise: String,
    other_charges_paise: String,
    round_off_paise: String,
    total_paise: String,
    paid_paise: String,
    to_pay_paise: String
});
dto!(PaymentOutReportFilter {
    #[serde(default)]
    supplier_id: Option<String>,
    #[serde(default)]
    from_date: Option<String>,
    #[serde(default)]
    to_date: Option<String>,
    /// CASH, BANK, UPI or OTHER; null lists every method.
    #[serde(default)]
    method: Option<String>
});
dto!(PaymentOutReportRow {
    id: String,
    payment_date: String,
    supplier_id: String,
    supplier_name: String,
    method: String,
    reference: String,
    /// PAYMENT_OUT, or PAID_NOW when saved with its purchase bill.
    source: String,
    /// Purchase nos. (and "Opening To pay") this payment is allocated to.
    paid_for: String,
    amount_paise: String
});
dto!(PaymentOutMethodTotal {
    method: String,
    payment_count: i64,
    amount_paise: String
});
dto!(PaymentOutReport {
    /// Active payments only, oldest first.
    rows: Vec<PaymentOutReportRow>,
    payment_count: i64,
    total_paise: String,
    by_method: Vec<PaymentOutMethodTotal>
});
dto!(PayablesFilter {
    /// Ageing is counted up to this date; null means today. Amounts are always current.
    #[serde(default)]
    as_of_date: Option<String>
});
dto!(PayablesRow {
    supplier_id: String,
    supplier_name: String,
    supplier_phone: String,
    /// Bills and opening To pay still due.
    open_count: i64,
    /// Date of the oldest open bill or opening To pay.
    oldest_date: String,
    /// Earliest due date of the open bills (bill date when a bill has none).
    oldest_due_date: String,
    to_pay_paise: String,
    /// To pay by age of the bill date: 0–30, 31–60, 61–90 and over 90 days.
    days_0_to_30_paise: String,
    days_31_to_60_paise: String,
    days_61_to_90_paise: String,
    days_90_plus_paise: String
});
dto!(PayablesReport {
    as_of_date: String,
    /// Suppliers with To pay above 0, largest first.
    rows: Vec<PayablesRow>,
    to_pay_paise: String,
    days_0_to_30_paise: String,
    days_31_to_60_paise: String,
    days_61_to_90_paise: String,
    days_90_plus_paise: String
});
dto!(StockPurchaseOverview {
    stock_started: bool,
    /// Current value of all stock (sum of `item_stock`).
    stock_value_paise: String,
    short_count: i64,
    low_count: i64,
    cost_missing_count: i64,
    /// Total To pay to all suppliers.
    to_pay_paise: String,
    suppliers_to_pay: i64
});

// Profit (#103, FIN-20). Read only. Signed decimal-string paise; percent is text with one
// decimal, always of the sale after bill discount.
#[derive(Clone, Copy, Debug, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum ProfitGroup {
    Bill,
    Party,
    Item,
    Month,
}
/// Of a line: Exact, Estimated or Missing. Imported and Cancelled bills have no profit.
#[derive(Clone, Copy, Debug, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum ProfitStatus {
    Exact,
    Estimated,
    Missing,
    Imported,
    Cancelled,
}
dto!(ProfitFilter {
    /// Inclusive bill date range; null means open.
    #[serde(default)]
    from_date: Option<String>,
    #[serde(default)]
    to_date: Option<String>,
    group: ProfitGroup
});
dto!(ProfitItem {
    item_id: String,
    item_name: String
});
dto!(BillProfit {
    invoice_id: String,
    invoice_number: String,
    invoice_date: String,
    party_id: String,
    party_name: String,
    status: ProfitStatus,
    /// Bill total after bill discount.
    sale_paise: String,
    /// Null unless the bill is Exact or Estimated.
    cost_paise: Option<String>,
    profit_paise: Option<String>,
    /// Null without a profit or on a ₹0 bill.
    percent_of_sale: Option<String>,
    /// Items without a cost, each once.
    missing_items: Vec<ProfitItem>
});
dto!(ProfitLine {
    item_id: String,
    item_name: String,
    unit: String,
    final_qty: String,
    amount_paise: String,
    discount_share_paise: String,
    /// Amount less its discount share.
    sale_paise: String,
    status: ProfitStatus,
    /// STOCK, LAST_BUY, TYPED or FILLED; null when the cost is missing.
    source: Option<String>,
    /// Cost per unit, for display only.
    unit_cost_millipaise: Option<String>,
    cost_paise: Option<String>,
    profit_paise: Option<String>
});
dto!(InvoiceProfit {
    bill: BillProfit,
    /// Empty on an imported or cancelled bill.
    lines: Vec<ProfitLine>
});
dto!(ProfitRow {
    /// Party or Item id, or the month as YYYY-MM.
    id: String,
    name: String,
    /// Bills made in this app, and those of them in the sums.
    bill_count: i64,
    counted_count: i64,
    estimated_count: i64,
    sale_paise: String,
    cost_paise: String,
    profit_paise: String,
    percent_of_sale: Option<String>
});
dto!(ProfitReport {
    /// Group BILL: every issued bill, oldest first, also the ones outside the sums.
    bills: Vec<BillProfit>,
    /// Other groups: by name, or by month.
    rows: Vec<ProfitRow>,
    /// Issued bills made in this app; "3 of 4 bills counted".
    bill_count: i64,
    counted_count: i64,
    estimated_count: i64,
    need_cost_count: i64,
    imported_count: i64,
    sale_paise: String,
    cost_paise: String,
    profit_paise: String,
    percent_of_sale: Option<String>,
    /// Period lines, signed by what they do to profit (a charge is below 0).
    stock_cost_adjustments_paise: String,
    stock_corrections_paise: String,
    purchase_charges_paise: String,
    purchase_discounts_paise: String,
    /// Profit with the period lines.
    profit_after_paise: String
});

// Planner on Home (#188, migration 0016). Jobs to tick and short notes, no money.
#[derive(Clone, Copy, Debug, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum PlannerKind {
    Job,
    Note,
}
dto!(PlannerLine {
    id: String,
    kind: PlannerKind,
    text: String,
    /// The day to do the job, or null for any day. Always null for a note.
    day: Option<String>,
    /// The day the job was ticked. Always null for a note.
    done_on: Option<String>,
    created_at: String
});
dto!(PlannerLineInput {
    /// Made by the form. It is the request key too: the same line again adds nothing.
    id: String,
    kind: PlannerKind,
    text: String,
    day: Option<String>,
    done_on: Option<String>,
    /// Null for a new line. Undo sends the old time, so the line gets its old place.
    created_at: Option<String>
});
