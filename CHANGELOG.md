# Changelog

## Unreleased

## 0.3.1 — 25 December 2026

The database changes from schema 15 to 16: one new table for the Planner. No old record changes.

- The first opening after the update takes a little longer, once, because the app first saves a safety copy of your data.
- After the update, 0.3.0 and older versions cannot open the data. Going back needs the backup from before the update, and that backup does not have the bills made after it. Press Backup Now before you update.

**Home**

- New Planner: write a job for Today, Tomorrow or Any day and press Enter, or add a short note with Shift + Enter. Late jobs come first. Tick a job when it is done. Delete works at once and has Undo. The Planner is saved with your shop data and is in every backup.
- Drag the dots on top of a part to move it up or down, or use the arrow keys on the dots. The order stays on this PC. Normal order in Choose what shows puts it back.
- Choose what shows can turn the Planner off.

## 0.3.0 — 24 December 2026

No database change since 0.2.0 (schema 15).

**New look**

- Every screen has one style, clearer text and simpler English words. The app opens in a full-size window and fits the size of the PC screen. Settings → Business & Layout → Screen layout has Small, Normal and Big words.
- Only one sidebar group is open at a time: opening one closes the other. Ctrl+K still finds every page.
- Lists and reports use the full width and keep each row on one line. Drag the line between two headings to see more of a long name. Amounts are never cut.

**Saving**

- A clear message shows after every save, for example "Bill … saved" or "Receipt saved". A save that is refused shows the mistake in red at its field.
- "Discard changes?" is asked before typed work is lost, now also in Payment-In, Payment-Out, Opening To pay, Settings and the small add and edit forms. Closing the app asks too, also with Add Party or Add Item open on a bill, and says what is not saved.
- A Bill date or Payment date in the future shows a warning. It does not stop the save.

**Sale**

- New Sale and Edit Invoice: one line for each item, so more items show at once. Stock and rate warnings are a small popup under the item. Total and Save are always on the screen.
- Sale and Pending Payments: search, dates and status are on top, the other filters are under More filters, and there is one Total row.
- An unpaid bill without a Due date is late from the day after its Bill date, on Home, Pending Payments and Business Summary, the same as in Overdue by days (Ageing). Amounts do not change.

**Payment-In and Payment-Out**

- Payment-In: search the party by name, city or phone. Fill oldest first (Alt+A) puts the amount on the oldest bills. F8 or Ctrl+S saves. Enter goes to the next field and never saves.
- Payment-Out works the same way. "Allocate oldest first" is now "Fill oldest first". The Reverse button in the list is whole, also on a small screen.

**Purchase and stock**

- New Purchase and Edit Purchase have the same layout as New Sale, with the last buy rate as a small popup.
- A purchase with a payment shows at once that it cannot be edited, cancelled or deleted, and why.
- Opening stock and Stock Count show a clear saved message.

**Home**

- Home shows today first: Sale today, Money received today, To receive and To pay. Press a card to open its page.
- One panel has the chosen period, its comparison and a new chart with bars. A week or month that is still running is no longer shown as a red minus.
- Ask for payment lists the late parties and the big dues, with a reminder in English or Hinglish to copy into WhatsApp. The app sends nothing by itself.
- Stock lists the items that are short or low. Choose what shows turns each part on or off.
- To receive counts every saved bill and payment, also those dated later, the same as Parties.

**Parties, Items, Reports and Settings**

- Parties: sort by name or Due, use the arrow keys, and see the total due of the parties shown.
- Items: "Sales Rate History" is now "Sales history". It shows the rate on every old bill.
- All reports have one layout, one row of filters and clearer names for the amounts.
- Settings: F8 or Ctrl+S saves. "Invoices" is now "Bills". Excel / CSV says how many changes are saved.

**Print**

- Lists and reports print on A4: whole names and amounts, headings on every page, and the Total once at the end. The bill still prints on A5 as before.
- Party statement, supplier statement and payment receipt show your shop name, address and phone, dates like 23/12/2026 and the real bill numbers.

**Keys**

- F2 opens New Sale from every page. On a sale, purchase or payment form it goes to the Party or Supplier box.
- F4 goes to Discount in New Sale, Edit Invoice, New Purchase and Edit Purchase.
- Esc goes back from Payment-In and Payment-Out. In "Resume your saved draft?" Esc or × closes the box and the draft stays.
- New Purchase: Enter now goes on from Discount to the Save button.

**Fixed**

- Amount, rate and quantity boxes: a mouse click and then 20 could become 200. Now a click selects the old number, so the typed amount replaces it. Click again to correct one digit.
- Payment-In filled in the same bill and amount again when you came back from a bill after a saved receipt. Now the form is empty.
- Enter could change a Party, Supplier or Item that was already chosen. Now Enter keeps it and moves on.
- A purchase row that was filled but had no Item was left out without a message. Now the save stops and shows the row.
- A receipt saved with a wrong future date blocked the right one, also after it was reversed. Payment-In now always shows what is really due.
- Bills of the same day were in the wrong order in the Sale and Purchases lists, on Home and in the Party statement. Now they are in the order they were saved.
- Date boxes in reports, lists, Recycle Bin, Home and Add Party always show the day first. Type the / yourself: 05/01/2026.
- The Item list and the old prices no longer cover the Party or the Total.
- Pages open at the top, also from a list that was scrolled down.
- Minus numbers in an exported CSV count in Excel totals.
- The message after a reversed Payment-Out no longer says that it is in the Recycle Bin.
- Restore: a wrong password gives a clear message.

## 0.2.0 — 22 December 2026

- Reports: new Purchase group (Purchase Report with discount, other charges, round-off, paid and To pay; Payment-Out Report with totals by method; Who I have to pay with 0–30, 31–60, 61–90 and over 90 days) and Stock group (Stock Summary with qty, average cost, value, min stock and Short / Low / Cost missing, also as on a past date; Item Stock Ledger with opening, in, out and running balance; Low / Short / Cost missing; Stock corrections). Each has a Total row, Export CSV and Print. Home shows To pay and Stock value cards. Cancelled bills and reversed payments are left out.
- New Payment-Out page in the Purchase group (amber, also in Ctrl+K and the sidebar +): choose a Supplier (or Both party) to see its To pay and open bills oldest first, type the amount, press Allocate oldest first (Alt+A) or type Pay now per bill, and save with F8 / Ctrl+S once "Allocated ₹X of ₹Y ✓" (no advance). The register below lists every payment with View and Reverse (reason needed; the bills are due again). New Purchase now has Paid now (amount, method, reference) with a Balance, shows the supplier's To pay, and the saved bill and the purchase page have Quick Pay. Parties show a To pay column; a Both party shows To receive and To pay separately; Supplier and Both parties have a supplier statement (with print), Pay supplier and an opening To pay that can be set once and corrected with a reason.
- New Purchases page in the Purchase group (after New Purchase, also in Ctrl+K): every purchase bill with Date, Our no., Supplier bill no., Supplier, Items, Total and Status (Active, Cancelled, In bin). Search by our no., supplier bill no. or supplier; date range and status filters; a Total row of active bills; Export CSV and Print; ↑ ↓ and Enter to open. The purchase page shows lines, totals and versions, with Edit purchase (reason needed), Cancel purchase and Move to Recycle Bin (each with a reason); its stock is taken out or posted again. Back and Esc return to Purchases with its filters. Esc in New Purchase now goes to Purchases. Deleted purchases show (read-only) on the Recycle Bin page.
- New Stock Count page in the Items & Stock group (also in Ctrl+K): after stock has started, type the counted qty for any items (blank items stay as they are), see the difference and a value change preview, choose one reason (Other needs a note) and save once with F8 / Ctrl+S as a numbered count like SC/2026-27/0001. The page also lists saved stock corrections, newest first. Items now has Adjust stock (one item, with an optional cost rate when adding units) and Fix cost (new average cost, up to 3 decimals) buttons per item once stock has started. Saved corrections cannot be edited; old bills keep their profit.
- New Purchase (teal Purchase group in the sidebar, also in Ctrl+K): enter a supplier's bill with Supplier (only Supplier and Both parties; Alt+N creates a Supplier), Supplier bill no., Bill date, Due date and Notes. Each line has Stock now, Packs, Qty, Final Qty, a per unit / per pack rate and Amount, and under it the last buy rate, its date and the % change; a change over 25% shows a warning but never blocks Save. Alt+↓ on Rate shows the last 5 buy rates. Footer: Subtotal, Discount ₹/%, Other charges, Round-off (auto, or type −0.99 to 0.99) and Total, all worked out by the app's Rust core. The number (PUR/2026-27/000001) is given only on save. Keys: F2 Supplier, Enter to the next cell, F8 / Ctrl+S Save, F9 / Ctrl+Shift+S Save & New, Esc back (asks first if not saved), ? keys. Its own draft, with Resume / Discard, separate from the New Sale draft. Payment and Purchases list come later.
- New Opening stock page in a new Items & Stock sidebar group (purple dot, with Items): set the stock start date once (not after today), then type Qty and an optional Cost rate per item, or import a CSV (check the preview first). A blank cost shows Cost missing; values are a preview until Rust saves them. Save (F8 / Ctrl+S) saves all lines at once; items that already have stock are read-only (use Adjust Stock).
- New Sale: after stock has started, each line shows "Stock now" for its Item, and a "Short: will be −4 roll" label when this bill (all lines of that Item together) would take stock below zero. It never blocks Save and adds no keys or tab stops. After saving, a short line like "Stock now short: Foil roll 8 → −4 roll" appears above the saved invoice. Nothing shows before stock starts, for Items without stock, or for bills dated before the stock start date.
- Parties now have a type: Customer, Supplier or Both (new Parties start as Customer; all existing Parties are Customers). Add/Edit Party has a Party type box, the Parties list has a type filter and shows the type, and New Sale lists only Customer and Both Parties. A Party with sale bills, an opening balance or Payment-In cannot become Supplier only (choose Both). The Parties CSV has a new `type` column (blank means Customer; older files without it still import and keep the saved type). Database schema 12.
- Sidebar in groups: a Sale group (New Sale, Sale, Payment-In, Pending Payments, Opening receivables) and an Old records group, each with a colour dot. Click the group name (or Enter / Space) to close or open it; the group of the open page opens by itself, and closed groups stay closed until the app closes. Payment-In has a small + that opens an empty receipt. Ctrl+K still finds every page.
- Encrypted backups (.xlbenc) made by an older app version stay restorable after updates: the restored copy is upgraded, and the backup file is not changed. A backup from a newer app version is refused with a message to update the app.
- Backup Now and App Updates: when the saved backup folder is gone (deleted folder or removed pendrive), the message now names the missing folder. Backup Now shows a Choose Backup Folder button, and App Updates shows Open Backup Settings. Nothing is saved or installed until a folder that exists is chosen.

## 0.1.17 — 15 December 2026

- Sale, Pending Payments, Parties and Items now keep their search, filters, sort, page and selected row while the app is open. The invoice page's Back (and Esc) returns to the page the invoice was opened from, and that invoice's row gets focus again.
- Payment-In history, Reports (also the statement on Parties), Item sales history, Recycle Bin, Old Import Records and Opening receivables also keep their filters and place while the app is open. The Payment-In receipt form still starts empty.
- New Sale and Edit Invoice: Esc now goes back like the Cancel / Back button once no list, price popup or dialog is open. Unsaved changes still ask "Discard?" first, and Esc there keeps the bill.
- Invoice detail: Esc goes back to Sales once no dialog or menu is open, so Esc from Edit Invoice reaches Sales in two steps.
- Settings menu: App Updates now says "Signed updates" (it said "Test only" by mistake).
- Sales and Pending Payments: a Total row at the bottom, Export CSV and Print of all matching invoices, and ↑ ↓ Home End to move between invoices (Enter opens, Esc returns to search).
- Sales rows: a Print icon, and the ⋮ menu now has Edit, Print, Duplicate, View history, Cancel invoice and Move to Recycle Bin. Duplicate opens a new unsaved sale with the same party, items, rates and discount, dated today.
- Sales column filters: a funnel on Invoice, Date, Party, Total, Received, Due and Status narrows the list, the Total row, CSV and Print. Clear filters resets them.
- One dark sidebar with an icon and name for every page (Home, New Sale, Sale, Payment-In, Parties, Items, Reports, Settings and more); the thin icon rail is gone. "Open anything (Ctrl+K)" at the top jumps to a page, party, item or invoice.
- Reports: the report list is now on the left in simple groups (Sales, Parties, Payments, Business tips) with short names like Sale Report, Party Statement and Who has to pay, plus a Find a report box. Report figures are unchanged.
- Reports: an open report now shows the same short name in its heading and Report dropdown as in the report list (for example Who has to pay (Outstanding) instead of Receivables). Report figures are unchanged.
- Payment-In receipt history: date range, sortable columns, a Total row for all matching receipts, Export CSV and Print of all matching receipts, ↑ ↓ Home End to move between receipts (Enter opens the receipt preview), and column widths you can drag (kept until the app closes).

## 0.1.16 — 12 December 2026

- App updates now come from `workers.dev` (some Indian internet providers block `pages.dev`), with `pages.dev` kept as a backup address. 0.1.15 was not given to customers.

## 0.1.15 — 11 December 2026

- App updates: Settings → App Updates checks for a new version, saves a checked backup first, then downloads, verifies the signature and installs. A small "Update ready" button appears when a new version is found.

- Reports: compact navigation and filters with keyboard-accessible results expansion and sticky desktop table context.

- Simplify startup recovery, Settings categories and update preview messages.

- Show the receipt, Party, amount and balance changes before payment reversal. Give receipt history the full workspace width so actions stay visible on desktop. Simplify wording on Dashboard, Pending Payments, invoices, business setup, opening balances and Recycle Bin.

- Group Reporting Center navigation into Financial, Sales & Purchase History, and Smart Business Intelligence. Move keyboard focus into the selected report, show report-specific applied scope and aggregate labels, and keep column headers visible in scrollable results.

- Reports add Demand Trends & Ranking, with equal-period saved purchase comparisons, exact quantities per saved unit, pre-discount line-value ranking, import coverage and source invoices.

- Reports add Cross-sell Intelligence for a selected Party, with exact co-purchase counts from complete invoice baskets, coverage and cutoff disclosure, and links to the Party purchase and a supporting invoice.

- Reports add Customer Value & Decline Analysis with equal adjacent periods, exact net invoice sales, separate invoice and purchase-day counts, observed cadence, explained signals, import coverage and source-invoice links.

- Reports: consolidate due and overdue reorder signals into a daily Party follow-up view with item previews and Party drill-down; restrict incomplete-history alert suppression to affected Parties when verified attribution is available.

- Reports: add offline smart reorder opportunities with separate Party and Item purchase cadence, days since last purchase, estimated next date, due/overdue signals, evidence and source invoices. Withhold alerts for sparse, irregular or incomplete imported history.

- Reports: add daily, monthly and calendar-year net sales summaries with Party/date/as-of filters, explicit partial-period coverage, invoice counts and consistent full CSV export.

- Reports: switch between purchase summaries and saved invoice-line details, inspect historical rates and source invoices, and export the complete applied result as CSV within the 10,000-row safety limit.

- Reports: add a read-only Party & Item purchase summary with combined search and dates, exact saved quantities, pre-discount line values, purchase counts, first/last purchase dates, invoice links and consistent pagination.

- Reports: add consistent navigation icons, direct Aging access, Party search by name, city or phone, and quick date ranges without silently changing the selected Party, As of date or applied report.

- Reports: clearly identify applied Party and date filters, preserve the selected Party supplied by report navigation, and require applying edited filters before exporting, printing or changing result pages.

- Preserve the applied report scope and dataset checks while the opt-in updater tracks financial and purchase CSV downloads and statement print preparation.

- Keep the compact billing heading stable during background draft saves, and make the scrollable quick-navigation rail keyboard accessible. Align browser acceptance with the approved collapsed history and responsive billing layout; corrected release verification subsequently passed; see docs/RELEASE_0113_ACCEPTANCE.md.

- Redesign the Items register in Modern Purple with keyboard search, unit filtering, exact master-rate sorting and customizable columns. Sales Rate History searches by Item and Party name and filters by invoice date. Rows show saved rates, names, dates and invoice references.

### Engineering

- Require independent native successor approval and recheck exact staged signed bytes, Windows publisher, current-user installation and recovery before read-only restart assessment. Retain native ownership and recovery guards; never clear the durable fence automatically. Added a synthetic Windows cross-process exclusive-handle transfer probe and version-aligned predecessor fixtures. Updater activation remains disabled.

- Verified the existing, owner-approved synthetic Dell upgrade to the corrected unsigned 0.1.14 manual candidate, ordinary startup, keyboard, native CSV, A5 invoice/statement PDFs and separate-copy restore; all 29 tables and 80 original financial/profile identity files preserved. The clean-user harness remains unchanged; the package is QA only pending release gates.

- Restrict raw synthetic-profile startup to test-support builds. Production refuses unsafe explicit profile flags before workspace initialization. Verified restored copies reopen through the ordinary shortcut after GUI selection, and verified imported-profile shortcuts remain supported. See the [recovery steps](tests/windows/OWNER_TEST.md).

- Align the local manual Windows QA candidate to version 0.1.14 with the production Desktop feature and updater disabled. See the [candidate checkpoint](docs/START_HERE.md#v0114-production-profile-isolation-checkpoint).

- Publish and read back a DPAPI-protected update checkpoint under the native staging reservation. A durable workspace fence blocks normal opt-in restart if the checkpoint is missing or incomplete after publication begins. Installer ownership transfer requires separate authority.

- Stage the exact signed update in a fresh local Windows directory in the opt-in recovery build. Hold the package and recovery reservation while checking Windows publisher trust, fresh release approval and an approved disk budget for the installer.

- Verify current-user NSIS registration and pinned installed-file identity in the opt-in Windows build. Check the exact signed staged package through Windows Authenticode and require an approved certificate fingerprint before issuing publisher evidence.

- Rehearse guarded signed package staging on Windows with non-executable fixtures, fresh release-control checks, grouped volume capacity and safe cleanup. Test-only; no installer launch or activation.

- Add an opt-in independent recovery gate for update preparation. Verify the selected backup drive, restore a fresh verified copy and compare all 29 SQLite tables before issuing recovery evidence for the current update.

- Hold the opt-in synthetic update preview while an invoice editor, draft/save, print preview, PDF or CSV job is active. Reserve native admission before backup and require a fresh check after a refusal. The preview leaves edits and running jobs in place.

- Add opt-in Windows durable restart assessment of a user-bound protected checkpoint, signed release/target identity and read-only-source recovery reconciliation under native ownership. No production publication, installer execution or automatic checkpoint clearance.

- Verify separate release-key-signed installed-target metadata and bounded Windows file identity, and bind synthetic restart assessment to the authenticated release. No installer execution or activation.

- Reserve cooperative Windows workspace ownership before opt-in desktop database startup and transfer ownership safely during restored-workspace switching. No default-build behavior change or updater activation.

- Exercise synthetic updater handoff and post-restart snapshot reconciliation, rejecting changed checkpoint, wrong fixture target and intervening database writes. Test-only; no installer or checkpoint clearance.

- Reserve native database and detached backup jobs in the synthetic update preview build; refuse overlapping update preparation and reconcile verified snapshots while native guards are held. No installer execution or activation.

- Add opt-in read-only recovery reconciliation of verified same-schema snapshots, comparing exact typed stored records and schema objects rather than aggregate totals alone. No workspace selection, checkpoint clearance or installer execution.

- Refuse opt-in startup before opening SQLite when an interrupted-update checkpoint exists, including incomplete markers. Verify synthetic checkpoint identity and recovery-copy integrity without overwrite or automatic clearance; no live updater activation.

- Add synthetic-only App Updates Settings preview, native PDF reservation and mandatory workspace-volume disk budget including SQLite sidecars. Refuse low or unknown capacity before creating a backup. Normal billing hides the preview; no installer execution or activation.

- Add opt-in one-time native update consent and guarded verified backup preview. Reject expired, superseded and duplicate consent, refuse busy workspaces and saved drafts, and verify a separate synthetic recovery copy without launching an installer.

- Add opt-in bounded update feed and verified in-memory download with fresh nonce-bound release approval, pause/revocation checks and fail-closed transport limits. No live updater activation, UI or billing changes.

- Integrate the opt-in signed updater verifier with canonical HTTPS origin and release-path validation, bounded signature input and exact signed release identity. Preserve synthetic fixture bytes and current UI and billing source; no runtime activation.

- Add disabled-by-default pure updater handoff safety policy and conservative disk budget. No updater UI/runtime activation, dependency or schema changes.

- Consolidate current status, approved tasks and documentation navigation. Preserve historical source-specific evidence; no runtime or schema changes.

- Classify proven documentation-only hosted Quality runs before starting Rust, browser or Windows build work. Preserve full fallback, manual diagnostics and the existing Windows acceptance trigger. No runtime or database changes.

- Share Linux Quality checks with an isolated, on-demand Cloud PC runner. Record exact-source suite outcomes and compile the synthetic browser bridge once per run. Retain current risk-based QA, focused invoice-scroll diagnostics and Windows release gates; no application or schema changes.

- Complete v0.1.13 hosted Windows acceptance on f7f07fb: all 20 native scenarios, scoped NSIS lifecycle and independent PDF/owner-byte checks passed. Preserve source-matched Dell evidence, exact installer identities and approved internal-use holds; no runtime change or live-device release.

- Synchronize the native draft-close acceptance harness with actual modal dismissal and opener-focus restoration before the existing F2 assertion. Add readiness regression coverage and accurate reporting of skipped artifact validation. No application, financial, schema or CI-trigger changes.

- Adopt owner-only internal release rules, autonomous approved batches and risk-based consolidated QA. Keep financial/data protection and commercial release gates. No application or workflow changes.

- Prepare the local internal staging package from the existing verified
  unsigned installer with checksums and controlled upgrade checklist.
  No customer distribution or runtime change.

- Record installed future-schema refusal on an isolated synthetic fixture;
  database bytes and financial data preserved. No runtime or schema change.

- Record installed 40-row Edit Invoice verification at 150% Windows scaling,
  with preserved financial data; physical pendrive checks deferred by owner.

- Record independent extraction and installed-payload SHA-256 equality for the
  frozen Dell 0.1.13 installer; no runtime changes or new installation.

- Correct installed acceptance navigation to use WebView2's actual
  ExpandCollapse pattern for Show navigation; retain exact restored-business
  and database assertions. Test harness only, no application behavior change.

- Record the scoped Dell 0.1.13 acceptance evidence for installation, recovery,
  display scaling and storage faults. This is documentation only; hosted
  exact-candidate acceptance and release approval remain pending.

- Prepare a reusable low-memory Windows QA bootstrap with pinned tools,
  focused tests and an offline read-only Sandbox configuration. This changes
  development tooling only; it does not change the installed app or release gates.

### Added

- Improve subtitle contrast in the selected Party row.
- Keep the row actions inside the item grid to remove the extra horizontal scrollbar at normal billing widths.
- Use Ctrl+S to save, Ctrl+Shift+S to save and print, and Ctrl+P to print the saved invoice. New invoices and pending edits ask for confirmation before printing with Ctrl+P.

- Automatically open New Sale and Edit Invoice in Focus Mode with the icon
  rail. Expand navigation or switch to full width without leaving the invoice.
  Compact billing keeps totals and save actions visible while editing.

- Apply the Option 3 palette, typography and controls across the workspace.
  The purple icon rail complements searchable navigation. Sales adds visible
  payment counts, compact totals, a date range dropdown and staged column
  choices. Status and actions remain readable while scrolling.

- Keep Edit Invoice totals, Save Changes and Cancel accessible on smaller
  windows. Fit more item rows, make the reason field compact, and hide Recent
  Party Invoices on Edit Invoice.

- Keep keyboard focus at the report results heading when moving between report
  pages. Tab continues into the new results controls and records.
- Tab to Payment-In receipt history and use the arrow keys to scroll its
  records. Visible focus marks the table when it receives keyboard input.
- Search Parties by name, city or phone, including combined terms. Clear or
  Escape returns focus to search and keeps the current balance filter.
- Search Items by name, brand, unit or packing. Clear the search with Escape
  or Clear, and read full labels in the table.
- See saved due dates in Pending Payments and filter overdue, due today,
  upcoming or missing dates.
- Choose Line, Bar or Table for the Dashboard sales trend. Show or hide the sales
  trend, Smart Insights and Recent invoices sections during the current session.
- Find screens from the grouped sidebar with Ctrl+K. Open Pending Payments to see the count and remaining balance of issued invoices and access Aging or invoice-specific Payment-In.
- Access Sales column options and payment-state filters directly from the register toolbar.

- Back up to a signed-in OneDrive folder through Backup & Restore. Choose a schedule, check sync status and see recent backups.
- Restore a OneDrive backup into a separate verified local workspace from Settings or Business Setup. Opening the new copy requires a separate confirmation.

### Fixed

- Synthetic Windows sessions leave the normal user's retired credentials and migration marker alone.

- Show Safe for a verified OneDrive backup when Windows confirms that both files are in sync. Windows can hide this sync information from desktop apps by default.

### Removed

- Removed Google Drive backup uploads and account connection. Windows customers can still restore a schema 11 .xlbenc file offline from Business Setup or Settings → Backup & Restore → Cloud.

## 0.1.12 — Controlled customer pilot (November 2026)

- Tauri 0.1.12 with SQLite schema 11. PR #13 merged the pilot-era changes. See [current source and CI](docs/START_HERE.md).
- Eligible audited Sales Edit, Sales/Payment move-to-bin, Item Sales Trace, saved Classic/Compact A5, retained imported history and verified local recovery.
- The owner reports one successful customer pilot. Unsigned package identity, recovery and wider acceptance are tracked in the [release playbook](docs/RELEASE_PLAYBOOK.md).

## 0.1.11 — Intermediate development/QA (November 2026)

- Historical 0.1.11 source/QA checkpoints are retained in Git and local evidence. They do **not** independently certify 0.1.12; consult the [historical index](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/blob/8bf1ca4fce3d8e57d5e1d254d3341b4004266b4a/docs/archive/historical/README.md) for their exact test/source scope.

## 0.1.10 — Prior customer candidate (October 2026)

- Protected rollback worktree `C:\dev\xl-billing-manual-drive-20261028` on `release/0.1.10-customer-20261029` remains retained. The older app must never open schema-11 data; its historical pilot is not standing permission for new installation or release.

## 0.1.9 — Offline-first controlled customer pilot (owner approved 23 October 2026)

- Frozen application source commit `3bbbb5db37965c4ce56250065aff2b2fe26fe667`; per-user Windows NSIS owner-test package built once, unsigned; normal `desktop` feature excludes Google Drive production UI/IPC.
- Includes verified-in-source fast Sales/New Sale, numbering, local Payment-In and outstanding, guarded amendment/cancellation of eligible new invoices, unified historical invoice/payment import, draft recovery, reports, local verified backup/isolated restore, A5 print/PDF/settings and CSV/Excel UX. SQLite migrations through schema **9**.
- Owner approved one customer **controlled live pilot**, with owner-reported working A5 print, import, first invoices, backup/recovery and financial reconciliation. Dell selected approved dataset read-only snapshot: integrity ok, 0 foreign-key violations, **16/16** financial consistency checks and **185/185** imported snapshot SHA-256 matches. Do not extrapolate to all customer PCs.
- Remaining **not passed**: disposable native 0.1.9 NSIS/shortcut, long-item A5 PDF, independent in-place `0.1.8 -> 0.1.9` upgrade; the older gate was **4 BLOCKED** for lack of a safely isolated Windows environment/baseline. Full production approval not granted.
- Owner cancelled the former proposed extra A5 templates and imported invoice/date correction P1 on 24 October 2026; **do not implement them**. This does not reverse the already-built Premium Compact A5 0.1.10 candidate. See [current status](docs/START_HERE.md).
- Documentation organization/branch push updates do **not** constitute a new application version or installer.

## 0.1.0 — Phase 0 / Phase 1A preview

- Establish the independent desktop project, normalized SQLite migrations, exact money policy and narrow Rust IPC boundary.
- Implement business/party/item setup, fast invoice entry, atomic invoice/initial receipt persistence, sales detail, printable snapshots and SQLite draft resume.
- Add independent domain/persistence regression tests, UI tests and browser-to-Rust E2E checks using synthetic data.
- Leave later payment workflows, backup/restore, migrations, deployment and production acceptance gated.
