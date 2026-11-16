# Excel / CSV screen redesign — owner references (23 October 2026)

## Input references — read-only, never imported

- Three screenshots of the owner's existing **`Xl-billing` GitHub Pages web app**, showing downloadable invoices/purchases/parties/items/retail CSV, CSV upload area and an example Google Apps Script Web App Sync flow. Treat as **UI/workflow references only**, not trusted sync or financial persistence code.
- One screenshot of the newer XL Billing Desktop Settings page, which exposed excessive technical details about OAuth/WinHTTP/SHA and separate cloud panels.
- Uploaded **`bill.xlsx`** is a real legacy-content format reference, **never a synthetic test fixture**. Its six worksheet names are: `settings`, `items`, `parties`, `invoices`, `purchases`, `retail`. Only these metadata/schema facts were inspected for project notes; **do not commit, ingest or stage its records**. `items` uses header names including `id,name,unit,saleRate,purchaseRate,gst,hsn,updatedAt`; `parties` has `id,name,phone,address,area,description,desc,type,openingBal,createdAt`; `invoices` includes embedded JSON `items` and `payments`, amount/tax/paid/balance columns. This legacy workbook is **NOT the native C10 CSV import format** and cannot safely be imported as an invoice/payment ledger without a separately approved migration/reconciliation specification.

## Implemented UI (no new financial engine)

- Settings navigation and screen title use **Excel / CSV**.
- Two high-contrast, compact blue/green sections: **Download** (Items CSV / Parties CSV) and **Import changes** (choose Items/Parties and a CSV file).
- Small, direct explanation, accessible labelled buttons/file selector, status counts, clear Before/After preview in **rupees** (while keeping on-disk CSV fields and Rust integer-paise values unchanged), approval checkbox and Save changes/Cancel actions.
- Existing C09 Items/Parties CSV export and **C10 native revision-checked, atomic, audited apply** are reused. File limits and record-ID checks unchanged. `.xlsx` is rejected: save as **CSV UTF-8** first, and use a _fresh XL Billing export_, not the unrelated legacy workbook.
- Screens hide unfinished Google OAuth/Drive backup behind a collapsed **Cloud backup · Later** section. Shorter help text uses familiar billing terms; source OAuth/backend implementation remains in place but is **paused**. No background sync, no customer data upload, no Google credentials or new endpoint.
- No Purchases/Retail/Inventory support: they are explicitly deferred. Sales/payments are not editable through this CSV import. Old web app's **Apps Script "Anyone" share + clearContents() overwriting sheets is NOT copied**.

## Safety and follow-up

- No database schema, invoice, payments, backup, financial calculation or cloud handler changed for this UX milestone.
- New owner-facing CSV flows require Windows UI/visual acceptance at 1366×768 and display scaling before final installer.
- Future owner-approved separate task (not part of this screen): determine **read-only full Sales invoice export** and **controlled legacy XLSX import/migration** with matching invoice snapshots, payment allocations and audit. Do not imply invoice XLSX import is ready.
- Tests use synthetic fixtures only. This local work has **no installer, installation, E2E/WebDriver, GitHub push/merge or customer file access**.
