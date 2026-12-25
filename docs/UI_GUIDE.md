# UI guide

Rules for screens. Keys are in [SHORTCUTS](SHORTCUTS.md); money rules in [DECISIONS](DECISIONS.md). The [UX skill](../.agents/skills/xl-billing-ux/SKILL.md) has the same rules for agents.

**One design style (#122, 0.3.0).** Every screen uses one design style with simple English text and the same save, confirm, Back and Esc behaviour. The rules are in the [UX skill](../.agents/skills/xl-billing-ux/SKILL.md), sections 1 to 9: base text 14px, a "saved" toast after save and no "Are you sure?" before a plain save, "Discard changes?" when leaving with unsaved changes.

## Look and layout

- Compact, keyboard-first desktop layouts with readable type, visible focus and text status (not colour only).
- Screen styles live in `workspace.css` inside `@media screen`; `print.css` loads last and stays independent. Colours, text sizes, spacing and corners come from `tokens.css` (screen only; older names point to it), with system fonts and local icons.
- Money is right-aligned with tabular figures, never wrapped, and sorts by exact value.
- The app fits the PC screen by itself (#207): `lib/wordSize.ts` has the rule and `services/word-size.ts` sets the zoom of the web view before the first picture. Never write sizes for one screen or a Windows text size into a page. Settings > Screen layout has Small, Normal and Big; the choice stays on the PC, not in a backup.
- Check at 1024×768, 1366×768 and 1920×1080. Page-level vertical scroll; horizontal overflow stays inside the grid or table. Real Windows scaling is checked once on a release candidate, only if that release changed billing screen layout.

## Sidebar

- Pages sit in `navigationGroups` in `app/App.tsx`. Plain pages (Home, Parties, Reports, Settings) have no header; work groups (Sale, Purchase, Items & Stock, Old records) have a header button with a colour dot and chevron (`aria-expanded`; Enter or Space opens or closes it).
- Every page opens at its top (`App.tsx`), also from a list that was scrolled down; going back to a list then goes to the row that was opened. The menu never scrolls sideways.
- Only one group is open at a time (#184). Pressing a header opens its group and closes the one that was open; pressing it again closes it. A page that opens (link, Ctrl+K, shortcut, Back) opens its own group. Pages without a group (Home, Parties, Reports, Settings) keep the open group as it is.
- The open group is remembered with `usePageMemory` until the app closes (never on disk), also while Focus Mode hides the sidebar. Pages of a closed group leave the Tab and arrow-key order. Ctrl+K still finds every page. If the focus was on a page in a group that closes, it goes to the header of that group.
- The open group is one light block. The header of a closed group shows the white bar (`aria-current="true"`) when the page on screen is inside it. The groups move for 160 ms after a press on a header (`data-moving` on the `nav`), not when Windows asks for less motion. The second press of a double-click on a header does nothing, because another page can be under the mouse by then.
- Tests: use `openPage` (unit), `goToPage` or `clickPageLink` (`tests/e2e/helpers.ts`), `goToSidebarPage` or `button` (`tests/windows`). They open a closed group first; a page inside it cannot be clicked.
- A `quickNew` name adds a small "+" button that opens the page's new-entry form (Payment-In now; New Sale is itself the new-entry page).
- Work-type colours are CSS tokens in `brand.css`: `--work-<type>`, `--work-<type>-soft` and `--work-<type>-dot` for sale, purchase, payment-out, payment-in, stock, reports and old. Text colours keep at least 4.5:1 on white and on their soft tint. Always show a text label next to a colour.

## Reuse components

Use `ListHeading`, `ActionMenu`, `StatusBadge`, `Autocomplete`, `Field`, `ErrorBanner`, `Modal`, `EmptyState` and the shared [`RegisterSearch`](../apps/desktop/src/components/RegisterSearch.tsx). Do not build a second version of an existing control.

Use these on every screen. Payment-In (`features/payments/Payments.tsx`) is the first one: copy its pattern.

- `Field` with `required` (shows `*`) and `error` (shows under the control). `Input`, `Select` and `Button` from `FormControls` read their name, hint and error from it; another control can call `useFieldControl`.
- `DateInput` for a date of a filter or a dialog: it always shows and reads DD/MM/YYYY, never in the order of the Windows language, and gives YYYY-MM-DD. The small button opens the calendar. While the text is not a full date the value is empty, a note says what to type, and a form around it does not send. Do not use `type="date"` anywhere else.
- `useToast` from `SaveMessages`: `saved(…)` shows for 4 seconds, `notSaved(…)` stays until closed. `LastSaved` is the line in the Save bar. `App` holds the `ToastProvider`; a unit test of one screen needs its own.
- `DiscardDialog` asks "Discard changes?" with Keep editing focused. Enter and Esc both keep editing. Bills and purchases use it too; `busy` locks it while the draft is removed.
- Add and edit dialogs: `useFormDialog` and `FormDialog` (`components/FormDialog.tsx`). Enter saves, mistakes show under their fields, a failed save keeps what was typed, and Esc, × and Cancel ask "Discard changes?" only when something was changed. Styles are in `screen-items.css`. The caller shows the saved toast.
- Amount, rate and quantity boxes: use `inputMode="decimal"` (`Input money` has it) or `data-number-box`. The first click selects the old number (`useAmountClick`), so typing replaces it; a second click places the cursor. A key that goes to a box uses `goToField`, which selects too.
- `StatusBadge` tones `paid`, `part`, `due` and `off`.
- Lists: `ListHeading`, `ListSearch`, `ListDates`, `ListMatches`, `ListPages` and `NoMatches` from `register/ListParts` put the title, search, dates and page buttons in the same place on every list, with the `.bill-list` styles in `screen-sales.css`. Sale, Pending Payments, Purchases and Items use them.
- The styles are in `form-parts.css`. Styles for one screen go in its own `screen-<name>.css`, which is already imported. Set `--screen-work` there to give the main button its work colour.

## Registers (Sales, Parties, Items, Payments)

- `ListHeading` holds the title and main action. Search, dates and status stay visible above the table; the other filters go under "More filters". Totals show once, in the Total row.
- Wide tables sit in a labelled, keyboard-focusable `register-scroll` region with semantic headers, `aria-sort`, stable ties and a useful empty state.
- Every list and report table is a [`ListTable`](../apps/desktop/src/components/register/ListTable.tsx) with its own `name`. It fills its box, and each row is one line: a long word ends with "…" and shows in full when the mouse rests on it or when the line between two headings is dragged (a double click on the line sets the widths back). Amounts are never cut. A small second text stands beside the first one; beside an amount it stands on its left. The styles are in `register.css`. Sale, Purchases and Payment-In have the same look with their own resize handles; in Sale the Party column takes the room that is left until the owner sets its width.
- Search placeholders name the fields searched. Clear or Escape resets the search and returns focus to it. Search is independent of balance filters. A paginated register resets to page 1 when the query changes.
- Every list page (and any new one) keeps its search, filters, sort, page and selected row with `usePageMemory` from [`pageMemory`](../apps/desktop/src/components/pageMemory.tsx), not `useState`, so they survive opening an invoice and coming back. Memory lasts until the app closes and is never written to disk. Forms that enter money (Payment-In receipt, opening amounts) start fresh instead.
- The invoice page's Back button and Esc return to the page the invoice was opened from; App tracks it, so a new page that opens invoices only needs a label in `detailReturnLabels`.
- Date after today: the Bill date and Payment date fields show "This date is in the future. Check it." (`lib/futureDate.ts`, `warning` of `Field`), and a bill also shows it in the Save bar. It never stops the save and opens no dialog. A Due date has no such warning (FIN-18). Home counts such bills and payments in To receive and Ask for payment, as Parties does, but the payment reminder never asks for a bill before its own date. Pending Payments and the reports show the due on their day.
- Late: an unpaid bill is late from the day after its Due date. A bill without a Due date is late from the day after its Bill date (`lib/lateBill.ts`, FIN-17). Pending Payments, Home, Business Summary and the Ageing report all say the same. The payment reminder of such a bill shows the Bill date and never says that a due date has passed.

## New Sale and Edit Invoice

- Open in Focus Mode (sidebar hidden); Show navigation or Ctrl+K opens the sidebar, Full width keeps it hidden.
- Focus starts on Party; choose by keyboard; quick-create keeps the draft. Bill date shows India-local date as DD/MM/YYYY.
- An invoice number is reserved only on successful save. Suggest the Party's last rate or the master rate; the user can override.
- Show Packs, Qty, Final Qty and Rate separately. After stock starts, "Stock now" and "Short: will be …" pop up under the Item while its row is in use, as plain text (never focusable, never blocks Save); a short item keeps an amber box with "Short" in it. A strange rate says why in the same popup, keeps "Check rate" on the Item box and makes the Rate box amber. So every row stays one line of 37px; saved-bill stock warnings use the existing message above the saved invoice. Totals, discount, Received now and balance stay visible. The opaque Save/Print bar keeps clearance; `revealRow` keeps the focused row and its popup above it.
- A save that is refused shows "Not saved." and the reason in the Save bar, red text at each wrong field (`invoiceProblems.ts`) and puts the focus on the first one. Changing a field clears its text. `findProblems` only says where the mistakes are; the save checks and Rust decide. After a failed save the focus returns to the field in use.
- The totals card with Notes stands beside the items. When the form is under 1240px wide it is a strip above the Save bar (`screen-new-sale.css`); `useEntryBars` gives CSS the real height of both, so Total and Save are always in view. A held Enter never runs through the fields to Save (`entryKeys.ts`).
- Keys: F4 goes to Discount. Enter goes Bill date → Due date → Item 1, and Discount → Received now → Payment method (when shown) → Save.
- Styles are in `screen-bills.css`, in the Sale blue, and `screen-new-sale.css` (row height, popups, totals). Column widths, the place of the totals card and the sticky parts stay in `billing-focus.css`. New Purchase and Edit Purchase use the same rules in teal; only their columns and totals are in `screen-purchase-entry.css`. Their strip has two lines, and "Last buy" with a rate jump pops up under the Item like the stock.
- Inputs keep stable focus during live calculation. Reject invalid quantity precision, dates, overpayment and negative values through the existing rules.
- Drafts survive debounce, guarded navigation and save errors with explicit Resume or Discard. Save submits once while pending, clears the matching draft, then opens the saved invoice and shows "Bill … saved". The next New Sale shows "Last saved" in its Save bar until something is typed. Print only confirmed saved data.

## Invoice page

- `features/invoices/InvoiceDetail.tsx`: title line with the status, then the actions, then the print bar, then the bill as it prints. Page styles are in `screen-bills.css`; the bill itself belongs to the print layouts.
- Cancel invoice and Delete open a dialog with a reason. The focus starts in the reason, never on the red button, and a toast says when it is done. A failed cancel or delete keeps the reason and the request key.

## Opening stock

- One page (`features/stock/OpeningStock.tsx`) for the stock start date and a grid of active items: Qty (item qty precision) and an optional Cost rate in ₹ per unit, prefilled from the last buy rate, or from the cost typed on Item costs when that is newer. A blank cost shows a Cost missing chip. Value is a labelled preview (qty × rate, half-up like Rust); Rust saves the real numbers.
- Before stock starts, the start date is typed as DD/MM/YYYY and cannot be after today; afterwards it is shown read-only. Items that already have stock rows are read-only ("Already started", use Adjust Stock).
- CSV import (`item_id` or `item_name`, `qty`, `cost_rate` in ₹) shows a preview first; unknown, inactive, started or duplicate items and bad numbers block it. Confirm only fills the grid; nothing is saved until Save.
- Save (F8 / Ctrl+S) sends all filled lines in one `save_opening_stock` request; a retry of the same lines reuses the request key. Rust errors are shown as they are. The sticky Save bar never hides the focused row. A toast and the "Last saved" line say what was saved; F8 with nothing new typed saves nothing (#136).
- Opening stock, Stock Count and Item costs share keys, focus after a save and the Save bar in `features/stock/stockSheet.tsx`, and styles in `screen-stock.css` with the purple `var(--work-stock)`. What is typed there has no draft: Esc, Cancel, a page link or closing the app asks the shared "Discard changes?" (#136). Opening stock and Stock Count sit in the Items & Stock sidebar group with Items.

## Stock Count, Adjust stock and Fix cost

- Stock Count (`features/stock/StockCount.tsx`) lists active items that have stock: In app, Counted (blank = not counted, stays as it is), Difference, Value change (preview) and a status. Before stock starts it shows only a link to Opening stock.
- Previews in `stockCountModel.ts` copy Rust's `adjust_to_count` and `fix_cost` (removed units at the current average, added units without a cost show Cost missing); Rust saves the real numbers.
- One reason for the whole count (Damaged, Lost/Missing, Count difference, Opening mistake, Other + note). Save (F8 / Ctrl+S) sends one `save_stock_count` request; a retry of the same count reuses the request key, any change gets a new one. The saved number (`SC/…`) and value change are shown in a toast and in "Last saved"; Rust errors are shown as they are. Saved corrections are listed below, newest first.
- Items register rows get Adjust stock and Fix cost buttons once stock has started (`StockCorrectionDialogs.tsx`). The dialogs are `FormDialog`s with the stock now, a preview and a reason; the saved line is a toast.

## Item costs

- One list (`features/stock/ItemCosts.tsx`, #243) of active items, most sold in the last 30 days first: Sale, Last buy rate, Cost (₹) and a status with text (Average, Estimated, Cost missing). "Cost is set for 86% of your sale" is rounded down in Rust. The filter "Cost missing only" also shows items whose stock has no cost; Home and the stock reports open it with "Fill costs".
- Cost is a box when stock has no cost for the item: Rust saves it as the typed cost, or as a Fix Cost when the item has stock. An average from stock is only read here, with the Fix cost dialog next to it. Up to 2 decimals.
- The line above Save says what happens to old bills: "Give this cost to old bills" (on), Bills from (1 April of this financial year) and the count from Rust. Bills with an older typed or filled cost change only with their own tick. When nothing is typed, a button gives the cost of now to the old bills of items that have one.
- Save (F8 / Ctrl+S) is one `save_item_costs` request for costs and old bills together, with the request key, messages, focus and Discard question of the other stock pages.

## New Purchase

- Same Focus Mode, look, red text, saved message and draft rules as New Sale, in teal (`--work-purchase`): PURCHASE chip, count, Total and Save button. The look comes from `screen-bills.css`; `screen-purchase-entry.css` has what is only here (columns, more totals, the page after a save).
- Supplier lookup lists only Supplier and Both parties; quick-create offers Supplier first. The number shows as "PUR/… given on save" and is taken only on save.
- Every amount (line Amount, Final Qty, Subtotal, Discount, Round-off, Total) comes from Rust `preview_purchase`; React only sends what was typed. The note "Discount and freight are part of item cost" stays under the totals card; on a small window, where the totals are a strip, it is hidden.
- Under the Item, while its row is in use: last buy rate per unit, its date and % change (text only, never focusable). Over 25% either way it is amber with a warning text, and the Item box keeps "Check rate"; it never blocks Save.
- Notes stand under the totals. F4 goes to Discount; Enter goes Bill date → Due date → first Item.
- Request key: a retry of the same bill reuses it; after a change the next save gets a new one. Rust messages (for example a duplicate supplier bill no.) are shown as they are in the Save bar and the bill stays on screen. `findPurchaseProblems` (`purchaseProblems.ts`) then puts red text at the fields it can name; it never decides whether a purchase can be saved. A row with something typed but no Item stops the save (`purchaseToSave`), as on New Sale; only an empty row is left out.
- F8 shows the saved bill; F9 opens a fresh form. Both show "Purchase PUR/… saved", and the next form shows "Last saved" in its Save bar until something is typed. The purchase draft is separate from the sale draft.
- Esc (or Cancel / Back, or Done on the saved bill) goes to Purchases.
- The supplier line shows the supplier's To pay (Rust `supplier_to_pay`). Footer: Paid now (₹), its method and reference (Enter moves Discount → Other charges → Round-off → Paid now → Method → Reference → Save button) and a Balance preview. Paid now is sent as `paidNow` only when more than 0; Rust saves it as an allocated Payment-Out in the same save. Edit Purchase does not show Paid now. The saved bill shows Paid now and To pay, and Quick Pay when something is left to pay.

## Purchases and the purchase page

- Purchases (`features/purchases`) sits after New Purchase in the Purchase group. It uses the shared register pieces like Sales: search (our no., supplier bill no. or supplier), bill date range, status filter (Active, Cancelled, In bin — always as text), sortable columns with funnel filters, a sticky Total row of active bills only, Export CSV and Print, ↑ ↓ Home End and Enter to open. Its filters, sort, page and last opened row stay in page memory.
- The purchase page shows the supplier, bill no., dates, lines (per unit or per pack, with the unit rate of a pack line), Subtotal, Discount, Other charges, Round-off, Total, Paid, To pay and every saved version. Back and Esc return to Purchases with its filters.
- Edit purchase opens the New Purchase editor in edit mode (Focus Mode, no draft, supplier fixed, reason required, no Save & New). It sends `amend_purchase` with the expected version and a request key that a retry reuses. Cancel purchase and Move to Recycle Bin each need a reason (the dialog opens with the focus in it) and show a saved message when done. While a payment is on the bill all three are off, with a line that says to reverse the payment first, like on a paid sale. Rust messages are shown as they are.
- Purchase bills in the Recycle Bin show read-only in their own table on the Recycle Bin page, labelled Purchase; the Transaction type filter has a Purchase choice. New styles go in `screen-purchases.css`.

## Payment-Out

- One page (`features/payments-out`) after Purchases in the Purchase group, in amber (`--work-payment-out`). The form is the Payment-In form (`.receipt-*` styles in `screen-payment-in.css`): same keys, toast, "Last saved" line, errors under the field and "Discard changes?". The sidebar "+" opens it on Supplier.
- Form: Supplier (Supplier and Both parties only) with its To pay under it, Amount, Method (Cash, Bank, UPI, Other), Payment date, Reference, Notes. Unpaid bills and the opening To pay come from Rust `supplier_open_bills`, oldest first: Date, Our no., Supplier bill no., Total, Due, Pay now. After a save the supplier stays, so its new To pay shows.
- "Fill oldest first" (Alt+A) fills Pay now from the oldest row until the amount is used; it never runs by itself. The Save bar says "₹X matched ✓" (or what is left or too much). Save (F8 / Ctrl+S) works only when the bills match the full amount (no advance); each bill sends the due it showed (`expectedDuePaise`) and Rust checks everything again.
- Request key: a retry of the same payment reuses it; any change gets a new one. Rust messages (for example "changed: To pay is now …") are shown as they are, and the bills are read again; typed amounts stay only on rows whose due did not change.
- Quick Pay (New Purchase saved bill, purchase page) opens the page with the supplier and the bill; its due is read again from Rust before the amount is prefilled, and focus starts on Amount. Back opens the purchase page with its new To pay.
- The Payment-Out register below is a bill list (date range, status, sort, Total row of active payments, Export CSV and Print, row keys). View shows `get_payment_out`; Reverse needs a reason and is audited; the payment stays in the list as Reversed and its bills are due again. The Recycle Bin page does not list it yet (#120), so no message says that it does.

## Parties: To pay and supplier side

- The Parties list sorts by Party and by exact Due (equal amounts stay in name order) and uses the shared row keys. Its Total row shows the Due of every row that matches search, type and All / Due. Rust `party_due_total` adds it up from the shown Party ids; the row shows "…" until the total of the new list arrives, never the old one.
- The Parties list has a To pay column (Rust `supplier_to_pay` per Supplier and Both party; "—" for Customers). A Both party shows To receive and To pay as two separate cards, never netted.
- A Supplier or Both party has a supplier panel: Pay supplier, opening To pay (set once with date and amount; a correction needs a reason and the current version; errors show under the field, the toast says it is saved, and another Party, page or closing the app asks "Discard changes?" while something typed is not saved) and the supplier statement (opening, purchases, cancellations, Payment-Out, reversals and the running To pay). Print supplier statement reuses `StatementPrintPreview` with a supplier view. A Supplier only party shows no customer statement.

## Items

- Items (`features/masters/ItemRegister.tsx`) has two views: Item list and Sales history. The item name is the row button: Enter or a click opens Edit Item. Edit, Sales history, Adjust stock and Fix cost stay on the row.
- Sales history (`ItemSalesTrace.tsx`) shows the rate and names saved on each bill, for one Item (from its row) or for a search by Item, Party and dates. Esc clears the search, then goes back to the Item list and to the row it was opened from.

## Reports

- One layout for every report (`features/reports/ReportParts.tsx`, styles in `screen-reports.css`): `ReportHeading` with its work colour and chip, one `ReportFilters` row, the "Showing" line, `ReportCards`, then `ReportResults` with one table in the list style. The report list on the left is the only place to choose a report; its name is also the heading.
- Most reports load only after Run report. Daily Cash Collection and the stock and purchase reports open with their first filters already run. After a filter is changed, the old numbers stay with "Filters changed" and Export, Print and the page buttons are locked. Numbers of one report never show under the heading of another one.
- `ReportPartyField` (with `suppliers` for suppliers only) and `ReportItemField` search by typing; the choice changes only when a name (or "All parties") is picked. `ReportDates` has the quick dates; From date and To date show for "Choose dates". Mistakes show under the field.
- Amounts, the cards and the Total row come from Rust and are for all rows, not only the page on screen. CSV files keep their own headings and paise. The printed statement and receipt have their own styles in `statement-print.css`; `ShopHeading` puts the shop name, address and phone of Settings on top, and `paperReference` keeps internal codes off the paper (#216).
- The customer statement inside Parties is the same report without heading and filters.
- Business tips use the reports colour and shop words: bill, sale, "This period" and "Period before", "Late" and "Due soon". What customers buy is called a sale; Purchase is only for what the shop buys. `TipsParts` has the bill button and the line about old records. The customer types are explained under the table. ↑ and ↓ move between the bills of the rows.
- In a CSV (`lib/csv.ts`) text that starts with = + - or @ gets a guard; a cell that is only a minus number stays a number, so a spreadsheet counts it.

## Stock and purchase reports

- The Reports list has a Purchase group (Purchase Report, Payment-Out Report, Who I have to pay) and a Stock group (Stock Summary, Item Stock Ledger, Low / Short / Cost missing, Stock corrections). These say Purchase bill and Supplier.
- They use the one report layout above, with purple STOCK, teal PURCHASE and amber PAYMENT-OUT / TO PAY headings. `ReportTable` gives the table: shared `SortHeader`, pinned `RegisterTotalRow`, `RegisterExport` CSV and Print of every shown row. `useReportDates` keeps and checks From and To.
- Every row and total comes from Rust; React only filters the Stock Summary list by item name or status, and then totals the shown rows exactly (BigInt). Filters stay with `usePageMemory` while the app is open.

## Profit report

- Reports > Profit has four reports of one screen (`features/reports/ProfitReport.tsx`, #105): Bill wise, Item wise, Party wise and Month wise Profit. The dates stay when another one is chosen, and all four have the same total (FIN-20).
- It opens with this month. Show has All, Loss only and Cost missing (in a group: Not fully counted) and reads nothing again. A loss is red with a minus sign.
- Cards: Profit with % of sale, Sale, Cost, and Bills counted ("3 of 4") with "1 bill needs a cost", which opens Item costs. A bill without a cost shows "Cost missing" in Cost (its items in the tooltip and the CSV), never ₹0, and an estimated cost says so beside the amount; when sorting it stays last. Old records are left out, with a note.
- What belongs to no bill (stock cost adjustments, stock corrections, freight and discounts of old purchases) stands below the table with "Profit after these", only when it is not 0; it is also in the CSV and on paper.
- `ReportTable` can show 50 rows at a time (`pages`), start with an order (`firstSort`), keep rows without a value last (`blank`) and show such a sum (`sum`). Export and Print always have every row.

## Home

- Four `NowCard`s on top are of now: Sale today and Money received today (each with yesterday), To receive and To pay. The whole card opens its page. The icon has the work colour of that page (`brand.css`); it is the only colour on Home that is not a status.
- Below, left is one panel for the chosen period: its name and dates, Period, Compare with, Sale and Money received (each with the amount of the time before), and the chart. A period that ended before today also shows To receive on its last day. Right is what needs work now: Planner, Ask for payment and Stock (short, low and cost missing items, worst first). Both sides are equally high, and Last bills goes below them over the full width, so no part of the page stays empty (#205); the chart grows into the room that is left beside a long right side. In a window under 1280px all parts come one below the other.
- Each part has its own read (`useRead`): grey blocks while it loads, and a message with its own "Load again" if it fails. One failed read never hides the others.
- A period that includes today is still running, so it shows no red or green change. It says how far it is: "24% of last week. ₹760.00 more to match it."
- Colour is only for a status, always with text: for a period that is over, the change against the time before (green is good, red is bad; for To receive less is good) and Short, Low, Cost missing or All items OK.
- Period and Compare with sit in the heading of that panel; "Choose dates" (`DateRange`) opens the date boxes there, and a mistake shows under the field. Choose what shows (`ShowMenu`) has one On/Off switch for each part, with a line that says what it holds; the button says how many are hidden, and Esc, Close or a click outside closes it. Line, Bar and Table are buttons on the chart. Both choices stay until the app closes.
- The user can move every part up and down (`HomeParts`, #239): only the handle with dots on its top edge drags it, or Up, Down, Home and End on the handle. A click on a card still opens its page. While dragging only that part moves and a blue line shows its new place; Esc stops it. `homeOrder.ts` gives each part its place: in a wide window the sale takes 6 of 10 columns with the small parts beside it, small parts without it stand two in a row, and no order leaves a hole. A hidden part keeps its place. The order is a small file on the PC (`home_order.rs`), like the word size, not in a backup; Normal order in Choose what shows puts it back. Moving a part reads nothing again. A new part of Home goes in `homeParts`.
- The chart (`SalesTrend`) starts as bars: this period in blue, the time before as a wider grey bar behind it, today as a light blue column named Today. The lines of the scale are round amounts. Short amounts (`chartMoney.ts`: ₹24.9K, ₹1.2L) are only for the chart, cut and never rounded up; the exact money is in the line above the chart and in Table. It is one Tab stop; the arrow keys move between the days.
- Ask for payment (`AskForPayment`) shows up to 5 parties, one row each with the amount and the buttons at the right end (in a narrow panel the buttons go below the amount): late ones first, then dues of ₹10,000 or more, with how many days late. The name opens the statement, Receive opens Payment-In. Reminder opens a ready message (`reminder.ts`, English or Hinglish) that the owner can change and copy. The app sends nothing and saves nothing; "Reminder copied" stays only until the app closes.
- Planner (`Planner`, #188) is first on the right: jobs to tick for Today, Tomorrow or Any day, and short notes. Late jobs come first ("From 22 Dec"), then by day; 5 show, the rest behind "See more jobs". A tick stays 0.9 seconds in its place, then the job goes to Done (last 7 days). The words change in place. Every change shows at once and is saved behind it (`usePlannerLines`); a save that fails puts the line back and says "Not saved". Delete works at once with Undo until the next step: only planner lines do this, because they are not records (owner choice 3A, 23 Dec 2026). It reads after the money numbers. Rows glide to a new place with the browser's own animation, off when Windows has animations off. Styles: `screen-home-planner.css`.
- Last bills is a `bill-table`: Up/Down moves between bills, Enter opens the bill, Receive opens Payment-In for it. Styles live in `screen-home.css`.

## Settings

- The list of sections on the left, the open section on the right (`features/settings/Settings.tsx`, styles in `screen-settings.css`). A section that is not open stays in memory, so nothing typed there is lost; the list then says "Not saved yet".
- Every form is a `SettingsForm`: F8 / Ctrl+S saves the changed forms of the open section, a toast and "Last saved" say so, a failed save keeps what was typed. Leaving Settings or closing the app with a change asks "Discard changes?". An app update waits until the change is saved.
- Bill numbers shows the next number of the chosen style before Save. Rust gives the real number when the bill is saved.
- Backup & Restore has one card for this PC or a USB drive and one for OneDrive. The state of OneDrive shows its words with the colour. The steps, the ticks and the button names stay as they are: the Windows checks wait for them (`tests/windows`).
- Restore always says that it makes a separate copy, asks for a tick before it, and asks again before the app opens the copy. A backup time shows as 23/12/2026, 05:42 pm (`lib/displayTime.ts`).
- Excel / CSV shows two steps, Download and Bring the changes back. Every change shows as Before and After in a `bill-table` and is saved only after the tick; then a toast says how many were saved. The app reads the lists again; it does not start again, so the toast can be read.
- First setup uses the same `BusinessForm`. New Sale settings (`NewSaleSettingsDialog.tsx`) uses the same forms in a dialog.

## Old records

- Recycle Bin is a bill list (`ListHeading`, `ListSearch`, `bill-table`, page buttons) with the grey Old records colour. It is only for reading: Restore and Delete Permanently stay locked. ↑ ↓ move the choice, Enter selects, Esc clears it, and Down in the search goes to the first row. Purchase bills have their own table below. Styles: `screen-old-records.css`.
- Old Import Records is a bill list too. View opens the saved record under the list with the focus on Close snapshot; Esc closes it and goes back to its row. The printed record keeps its own style.
- Opening receivables (in the Sale group) opens the correction in a `FormDialog`: mistakes under the fields, "Discard changes?" when something is typed, and a toast after the save. A retry of the same correction keeps its request key.
- First setup shows the business form first and "Do you already have a backup?" below it.

## Print

Saved Classic and Compact A5 use the stored invoice snapshot and totals. Check long rows, headers, page breaks, packing, Unicode and margins when print styles change.

Lists with a Print button and all Reports print on A4 (`print-lists.css`, #215): portrait, or landscape for a table with many columns. Whole names and amounts, headings on every page, the Total once after the last row, and no menu, filters or buttons. Statements and receipts stay on A5 (`statement-print.css`).

## Accessibility

Visible labels, clear errors, dialog focus trap and return, skip link, accessible scroll regions, full long names and exact Unicode.
