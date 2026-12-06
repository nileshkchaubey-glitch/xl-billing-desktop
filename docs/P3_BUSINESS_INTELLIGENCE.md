# P3 Smart Business Intelligence

Status: **IN PROGRESS.** The shared Party/Item/Unit Rust summary foundation is tested at [21279f7](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/commit/21279f7fb0f4da713e211ecc2b1ad46fe1e03398); initial cadence and reorder UI are implemented at [10f30dc](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/commit/10f30dc2b29db9378cb3e88a98622c7fb6cb47a0). Daily Party follow-up and Party-attributed import gaps are implemented at [cae8570](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/commit/cae85704a3fce1802d5346c595a824e244a0a5d5). Customer Value & Decline Analysis is implemented and locally tested at [`8ad487c`](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/commit/8ad487c01b15cafbf94342dbaf9a25454cbe0597). Cross-sell, demand analytics and rolling historical validation remain pending. Owner requested customer buying patterns, days since last purchase, recurring item needs and useful AI-style reports on 6 December 2026.

## Research and direction

- [SparkLayer B2B reorder intelligence](https://www.sparklayer.io/pulse/): customer-specific order cadence, overdue reorders and usual baskets.
- [Microsoft Customer Insights predictions](https://learn.microsoft.com/en-us/dynamics365/customer-insights/data/predictions): product recommendations and transactional churn; [product recommendation methods](https://learn.microsoft.com/en-us/dynamics365/customer-insights/data/predict-product-recommendation) include similar customers' purchase histories.
- [Salesforce B2B shopper analytics](https://help.salesforce.com/s/articleView?id=sf.comm_intelligence_dashboards_customer.htm&language=en_US&type=5): recency, frequency and monetary value (RFM).
- [Invoice-based B2B churn research](https://www.mdpi.com/2076-3417/12/10/5001): invoice-derived recency, frequency, product purchases and spending are useful features for identifying potentially declining customers.

These are inspiration, not imported models or validated accuracy claims for XL. First release uses explainable local rules and statistical signals, not a trained model or an LLM. No API, subscriptions, internet, background service or external disclosure. Actual predictive models are a separate future decision, contingent on data quality and validation.

## Reports and actions

| Report                         | Purpose and key fields                                                                                                                                                          |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Reorder Opportunities          | Party, last purchase, usual days between purchase dates, estimated next purchase, days late, confidence basis, recurring items.                                                 |
| Party Buying Pattern           | Party and Item, saved unit, distinct purchase days, invoices, quantity, pre-discount line value, last purchase and typical repeat interval.                                     |
| Missed Item Purchases          | Item previously purchased repeatedly but now late relative to that Party/Item cadence, including customers who have since purchased other items.                                |
| Inactive / Declining Customers | Customer's own order cadence; compare activity, distinct invoices and net invoice sales across equal periods, with dates and absolute change. Not a claim the customer is lost. |
| Cross-sell Suggestions         | Suggest an Item not observed for this Party from supported co-purchase patterns. Show supporting distinct invoices and why; never claim need or stock availability.             |
| Customer Value                 | Recency, distinct purchase dates/invoices and net invoice value across an explicit window; filter high-value, new, frequent and declining accounts.                             |
| Demand Trends                  | Historical item quantity and pre-discount line value, comparable unit and equal-period changes; not stock, procurement or guaranteed demand forecasts.                          |
| Daily Sales Opportunities      | Consolidated ranked follow-up list with Party and reasons; open detail and source invoices. No automatic outreach.                                                              |

UI: Reporting Center V2 > Smart Business Intelligence. Keep Modern Purple, React 19, shared offline SVG icons, keyboard-first navigation. Compact KPI cards, applied as-of/history scope, searchable Party/Item filters, stable sortable summary rows, details and original invoice references, readable signal strength and explicit empty/error states. Copy a suggested follow-up list only as an explicit local action; no contact automation or persistent CRM changes in this scope.

## Initial deterministic analytics policy

The following are initial implementation defaults, not new financial rules or calibrated probability estimates.

- Use currently valid, issued invoices from the authoritative Rust/SQLite read model, subject to the selected business-date window; follow existing source cancellation/deletion and import cutoff policy. Exclude drafts, cancelled/deleted and unresolved identities as appropriate; disclose exclusions and historical coverage. Do not treat an uncertain historical as-of status as verified.
- Distinguish current Party/Item identity from saved transaction names and units. No merging by display name, no mixed units, and no fabricated item links for unresolved imports. Deduplicate purchase dates for interval calculations; count distinct invoices separately. Use exact checked integer paise and saved fixed-scale quantities. Separate invoice net totals from pre-discount item line amounts; do not allocate invoice discounts or receipts to items.
- Default recent history window: up to 365 days ending on the chosen India-local reference date, with visible coverage. A candidate cadence requires at least four distinct purchase dates and three positive gaps; use median gap (deterministic rounding for even counts), not a global 30-day inactivity rule. Estimated next date is last observed purchase date plus typical gap. Show the dates/count/gap dispersion supporting the estimate. For insufficient or very irregular history show history only / low evidence; do not issue a confident reorder alert. Do not infer consumption, inventory, future order or lost revenue.
- Initial follow-up timing: due soon within max(1 day, ceil(20% of typical gap)); late once the estimated date has passed. Distinguish Party cadence from Party/Item cadence. Show days since and days late separately. Rank late repeated-item opportunities with support and recency; no invented probability, expected revenue or guarantees.
- Basket suggestions: start with distinct valid invoice co-purchases, minimum five supporting invoices and at least three distinct buying Parties for a candidate pair. Show support and conditional frequency (not a predicted probability). Exclude items already observed for the target Party in the available selected history, disclose that window, and suppress weak/sparse evidence. Quantities remain historical, not recommended order quantities. No fixed assumption about restaurant, cafe or caterer category where source does not contain that attribute.
- Prioritize traceability over sophistication. Every suggestion displays its reason and a path to source evidence. Make absence of purchases distinguishable from absence of data. New, occasional and seasonal customers need cautious labels rather than automatic lost-customer classification.

## Implemented initial cadence limits

The first implementation uses 90/180/365-day UI choices and at most 250,000 resolved scanned lines. Every observed gap must be at least half and at most twice the median; even medians round upward to a whole day. Party cadence is based on observed resolved lines, not a complete header census. An unresolved imported line anywhere in the date window suppresses alerts for all scopes until per-Party attribution is available. No-history Parties are not labelled inactive. Reference dates bound current-valid purchase records; they do not reconstruct historic cancellations or amendments. These conservative defaults are not calibrated. Historical rolling validation, full inactive customer coverage and direct reorder IPC/runtime/native acceptance remain pending.

## Daily Party follow-up coverage update

The Party-level attribution implementation supersedes the initial global alert suppression above. Verified snapshot Party IDs are used for unresolved item lines; all of an affected Party's cadence alerts are withheld, and any unattributed line still suppresses all alerts. The existing global exclusion count is unchanged. Grouping occurs over the full eligible signal set before paging. One Party row shows the overdue and due-soon Item/Unit group counts and the first three ranked item signals; the full Party signal view is an explicit fresh query. Ranking defaults to maximum lateness, overdue group count, due-soon group count, purchase-day count and Party ID. This is a local read-only list; no automatic contact, no invented order quantity or revenue, and no automatic CRM record. The direct synthetic reorder dispatch is now tested; native and historical validation remain pending.

## Customer Value & Decline Analysis

Reports > Customer value & decline compares adjacent, inclusive 30-, 90- or 180-day periods ending on the selected India-local reference date. The default is 90 days per period. A separate 365-day window ending on the same date supplies first and last observed purchase, days since purchase and cadence. The applied Party, signal and all date bounds stay visible after draft edits. A source link opens the latest observed invoice. Rows sort by exact current net sales and then Party ID.

Rust reads one current-valid issued header per invoice, using the same business/date and source-state eligibility as the purchase-line reports. Verified invoice Party IDs group the records. The current saved net amount includes invoice discounts and is independent of receipts, openings and settlement adjustments. Active imported headers contribute to net value and purchase dates even with unresolved Item lines. Cancelled/deleted sources, drafts and later dates are outside the dataset. The reference date scopes business dates using current saved status and revisions.

Coverage is limited to saved records and can omit unimported transactions. The report displays the import cutoff where available. A comparison that reaches before the cutoff displays observed amounts and counts and withholds declining and inactive signals. Parties without an observed purchase in 365 days are absent. The percentage change is unavailable at zero prior net. All amounts cross IPC as exact decimal-string paise, and the percentage uses rounded integer arithmetic.

The initial rules are descriptive and can overlap.

- **High value** uses the top fifth of Parties with positive current net sales, rounded up and including ties. At least five qualifying Parties are required. The exact business-wide threshold is calculated before Party and signal filtering.
- **Frequent** requires at least four distinct current-period purchase dates. Several invoices on one date contribute one purchase day.
- **New to observed history** means the earliest observed purchase in the 365-day window falls in the current period.
- **Declining** requires current net sales at least 20% below positive prior net and at least two prior purchase days. A qualifying fall to zero is included.
- **Inactive by cadence** requires no current purchases and days since purchase strictly greater than the longest supported gap. Cadence uses the median of gaps between distinct dates, rounded up for an even number of gaps. It needs at least four distinct dates and all gaps within half to twice the median. Sparse or irregular records show their observed history. These signals describe saved activity and do not establish customer loss.

The current snapshot is read in one transaction. The report rejects scans beyond 100,000 eligible headers and returns at most 200 rows per IPC call. Paging requires a matching dataset token bound to the applied scope, cutoff, threshold and result rows. The UI requests 50 rows per page and disables paging and invoice links when filters change until Run report applies them.

Local Windows synthetic checks passed on the [tested source `8ad487c`](START_HERE.md#p3-customer-value--decline-analysis). Rust 1.96.0 passed all 13 affected analytics integration tests and all 3 bridge tests with locked offline dependencies, plus strict scoped Clippy and rustfmt. Node 26.2.0 passed all 49 report tests, TypeScript, scoped ESLint and formatting, and 16 architecture checks with 87 production TypeScript modules. The Windows sandbox blocked subprocess pipes, so Vitest used an in-process TypeScript transform with the existing lockfile-matched tools and Node architecture tests ran with process isolation disabled. The standard repository Vitest runner was subsequently executed on Dell outside that restricted session and passed all 49 tests with exit code 0. Synthetic fixtures covered net discounts and receipt independence, date boundaries including leap day, same-day invoices, current cancellations and deletions, unmapped imported Items, coverage suppression, sparse and zero-prior history, exact large-amount rendering and stale paging.

Production Tauri compilation and WebView2 layout, owner acceptance, the large-data limit at scale and rolling historical validation remain **UNVERIFIED**. This worktree checkpoint covers the local read-only report on schema 11. Cross-sell and demand analytics remain pending.

## Implementation order

1. Complete P3 shared read-only Rust invoice-line analytics and typed IPC, with exact source identity, consistent dataset scope, validated dates, bounded result pages and complete export. Do not create another independent transaction-reading path for BI. Reuse existing report/status/ranking semantics and reconcile P2's rate-history work during integration.
2. Add cadence/recency and repeat-item signals to the shared backend, followed by Party drill-down and the daily opportunities view. Add missed-item and declining-customer metrics.
3. Add supported basket suggestions, customer segmentation and demand comparison. No heavy AI dependency. Integrate the full V2 report navigation.
4. Test synthetic data and backtest by rolling historical cutoffs without future-data leakage. Compare simple cadence against naive baselines; document coverage and false positives before describing estimates as reliable. Reconcile exact totals, quantities, units, status and invoice references; test zero histories, sparse and irregular orders, duplicate dates, leap/year boundaries, renamed/inactive records, legacy unresolved lines, cancellations, equal-period comparisons, stale requests and large datasets. Native/owner review remain separate.

No schema migration, live data change, installer, external AI or hosted CI in this design checkpoint. See [roadmap](TASKS.md) and [QA plan](QA_PLAN.md).
