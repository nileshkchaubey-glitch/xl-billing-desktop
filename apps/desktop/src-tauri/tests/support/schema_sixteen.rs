//! A synthetic database of app 0.3.1 (migrations 1-16 only): stock started, purchase
//! PUR/2026-27/000001 of spec Ex 1 saved under the old cost rule, and one unpaid sale.
use rusqlite::{params, Connection};
use std::path::Path;
use xl_billing_core::infrastructure::sqlite;

const MIGRATIONS: [&str; 16] = [
    include_str!("../../migrations/0001_core.sql"),
    include_str!("../../migrations/0002_finance.sql"),
    include_str!("../../migrations/0003_party_city.sql"),
    include_str!("../../migrations/0004_legacy_openings.sql"),
    include_str!("../../migrations/0005_unified_legacy.sql"),
    include_str!("../../migrations/0006_manual_openings.sql"),
    include_str!("../../migrations/0007_numbering.sql"),
    include_str!("../../migrations/0008_sales_column_widths.sql"),
    include_str!("../../migrations/0009_invoice_print_options.sql"),
    include_str!("../../migrations/0010_recycle_bin.sql"),
    include_str!("../../migrations/0011_invoice_recycle_bin.sql"),
    include_str!("../../migrations/0012_party_type.sql"),
    include_str!("../../migrations/0013_stock.sql"),
    include_str!("../../migrations/0014_purchases.sql"),
    include_str!("../../migrations/0015_payment_out.sql"),
    include_str!("../../migrations/0016_planner.sql"),
];

/// The saved purchase exactly as 0.3.1 wrote it: no `costPaise` on the lines.
const PURCHASE: &str = r#"{"id":"pb","purchaseNumber":"PUR/2026-27/000001","supplierId":"s","supplierName":"Synthetic Old Supplier","supplierPhone":"","supplierAddress":"","supplierBillNo":null,"billDate":"2026-12-10","dueDate":null,"notes":"","status":"ACTIVE","revision":1,"lines":[{"itemId":"container","itemName":"Synthetic Container","unit":"pcs","brand":"","packing":"","packs":"10","qty":"50","finalQty":"500","rateKind":"UNIT","ratePaise":"137","amountPaise":"68500","unitRatePaise":"137"},{"itemId":"foil","itemName":"Synthetic Foil","unit":"pcs","brand":"","packing":"","packs":"","qty":"12","finalQty":"12","rateKind":"UNIT","ratePaise":"4875","amountPaise":"58500","unitRatePaise":"4875"}],"subtotalPaise":"127000","discount":{"kind":"PERCENT","value":"2"},"discountPaise":"2540","otherChargesLabel":"Freight","otherChargesPaise":"15000","roundOffPaise":"40","totalPaise":"139500","paidPaise":"0","toPayPaise":"139500"}"#;

pub fn fixture(path: &Path) {
    let mut c = Connection::open(path).unwrap();
    c.execute_batch("CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY, checksum TEXT NOT NULL, applied_at TEXT NOT NULL);").unwrap();
    let tx = c.transaction().unwrap();
    for (index, sql) in MIGRATIONS.iter().enumerate() {
        tx.execute_batch(sql).unwrap();
        tx.execute(
            "INSERT INTO schema_migrations VALUES(?1,?2,'2026-12-24T00:00:00.000Z')",
            params![index as i64 + 1, sqlite::checksum(sql.as_bytes())],
        )
        .unwrap();
    }
    tx.execute_batch("
        INSERT INTO businesses(id,name,created_at,updated_at) VALUES('b','Synthetic Sixteen','2026-11-01','2026-11-01');
        INSERT INTO parties(id,business_id,name,party_type,created_at,updated_at) VALUES('s','b','Synthetic Old Supplier','SUPPLIER','2026-11-01','2026-11-01'),('c','b','Synthetic Old Customer','CUSTOMER','2026-11-01','2026-11-01');
        INSERT INTO items(id,business_id,name,unit,sale_rate_paise,qty_precision,created_at,updated_at,purchase_rate_paise) VALUES('container','b','Synthetic Container','pcs',180,0,'2026-11-01','2026-11-01',137),('foil','b','Synthetic Foil','pcs',6000,0,'2026-11-01','2026-11-01',4875);
        INSERT INTO stock_settings VALUES('b','2026-11-01','2026-11-01T00:00:00.000Z','2026-11-01T00:00:00.000Z');
        INSERT INTO stock_corrections VALUES('o','b','OPENING',NULL,'2026-11-01','Opening stock','2026-11-01T00:00:00.000Z');
        INSERT INTO stock_correction_lines VALUES('o',0,'container',200000,130000);
        INSERT INTO purchase_series VALUES('ps','b','2026-27',2);
        INSERT INTO purchase_bills(id,business_id,supplier_id,series_id,financial_year,purchase_number,idempotency_key,request_hash,bill_date,subtotal_paise,discount_kind,discount_value,discount_paise,other_charges_label,other_charges_paise,round_off_paise,total_paise,supplier_name_snapshot,supplier_phone_snapshot,supplier_address_snapshot,created_at,updated_at)
          VALUES('pb','b','s','ps','2026-27','PUR/2026-27/000001','old-purchase','h','2026-12-10',127000,'PERCENT','2',2540,'Freight',15000,40,139500,'Synthetic Old Supplier','','','2026-12-10T00:00:00.000Z','2026-12-10T00:00:00.000Z');
        INSERT INTO purchase_lines VALUES('pl0','pb',0,'container','Synthetic Container','pcs','','',0,10,'50','500',500000,'UNIT',137,68500,137),('pl1','pb',1,'foil','Synthetic Foil','pcs','','',0,NULL,'12','12',12000,'UNIT',4875,58500,4875);
        INSERT INTO invoice_series VALUES('is','b','2026-27','XL',2);
        INSERT INTO invoices(id,business_id,party_id,series_id,invoice_number,idempotency_key,request_hash,invoice_date,subtotal_paise,discount_paise,discount_kind,discount_value,total_paise,party_name_snapshot,party_phone_snapshot,party_address_snapshot,business_name_snapshot,business_phone_snapshot,business_address_snapshot,created_at,updated_at)
          VALUES('i','b','c','is','XL/2026-27/1','old-sale','h','2026-12-11',36000,1000,'AMOUNT','1000',35000,'Synthetic Old Customer','','','Synthetic Sixteen','','','2026-12-11T00:00:00.000Z','2026-12-11T00:00:00.000Z');
        INSERT INTO invoice_lines VALUES('il','i',0,'container','Synthetic Container','pcs','','',0,NULL,'200','200',180,36000);
        INSERT INTO stock_movements(id,business_id,item_id,seq,business_date,kind,source_type,source_id,source_revision,source_position,qty_milli,value_paise,cost_status,balance_qty_milli,balance_value_paise,balance_unit_cost_millipaise,balance_cost_missing,created_at) VALUES
          ('m1','b','container',1,'2026-11-01','OPENING','STOCK_CORRECTION','o',1,0,200000,26000,'EXACT',200000,26000,130000,0,'2026-11-01T00:00:00.000Z'),
          ('m2','b','container',2,'2026-12-10','PURCHASE','PURCHASE','pb',1,0,500000,68500,'EXACT',700000,94500,135000,0,'2026-12-10T00:00:00.000Z'),
          ('m3','b','foil',3,'2026-12-10','PURCHASE','PURCHASE','pb',1,1,12000,58500,'EXACT',12000,58500,4875000,0,'2026-12-10T00:00:00.000Z'),
          ('m4','b','container',4,'2026-12-11','SALE','INVOICE','i',1,0,-200000,-27000,'EXACT',500000,67500,135000,0,'2026-12-11T00:00:00.000Z');
        INSERT INTO item_stock VALUES('container','b',500000,67500,135000,0,4,'2026-12-11T00:00:00.000Z'),('foil','b',12000,58500,4875000,0,3,'2026-12-10T00:00:00.000Z');
    ").unwrap();
    tx.execute(
        "INSERT INTO purchase_revisions VALUES('pb',1,'SAVED','Original saved purchase',?1,'2026-12-10T00:00:00.000Z')",
        [PURCHASE],
    )
    .unwrap();
    tx.commit().unwrap();
    sqlite::validate_database_version(&c, 16).unwrap();
}
