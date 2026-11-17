# Dashboard design QA

**Findings**

No actionable P0/P1/P2 issue remains in the bounded Dashboard implementation. Earlier P2 findings and their repairs are recorded below. Owner visual approval remains a separate product gate.

## Source truth, state and normalization

- Selected direction: `artifacts/dashboard/design-references-20261021/selected-business-pulse.png`.
- Weekly visual reference: `artifacts/dashboard/design-references-20261021/weekly-visual-reference.png`, **1672×941 pixels**. Its old same-elapsed comparison copy is superseded by the owner's full-prior-week instruction.
- Claude's supplied Dashboard: `artifacts/dashboard/design-references-20261021/claude-dashboard-reference.png`, **1366×768**, including a 32-pixel decorative Windows title bar. It was reviewed as compact layout/type inspiration. Its collection/Ask/reminder/rate-check concepts are future scoped work, not an approved replacement of all current workflows.
- Source originals and hashes: `artifacts/dashboard/design-references-20261021/reference-identity.json`. Existing PC reference folders were preserved.
- State: light desktop Dashboard, Wednesday 21 October 2026, current Monday–Wednesday and complete previous Monday–Sunday. Browser synthetic totals: ₹240 current / ₹1,000 prior, ₹30 receipts, ₹1,280 all-history debt. Native fixtures use the same totals with three ₹80 current days; browser days are ₹50/₹90/₹100. These are style/flow comparisons, not pixel equality of sample business data.
- Owner-required deviations: complete seven-day baseline, achieved/remaining benchmark, all-history debt at each end, honest inactive AI state, retained migration/navigation and financial workflows. The mock's global search, reminder sending and provider controls were not rendered as fake working features.

Primary browser evidence is `artifacts/dashboard/benchmark-browser-1792559228285/`: exact **1366×768 and 1024×768 CSS/pixels**, DPR **1**. The original native captures in `native-1792559126875/` are **1367×768 CSS / 1763×991 pixels** and **1024×768 CSS / 1321×991 pixels**, DPR approximately **1.29**, OS100/96 DPI/text129. A 1-pixel native width rounding difference is recorded rather than relabeled.

For same-density visual comparison, the source image and native images were rendered as images with `object-fit: contain`, DPR1, into 1366×768 and 1024×768 captures. Original images and native viewports were not changed. Exact input/output dimensions and the focused source crop are in `artifacts/dashboard/qa-comparison-20261021/normalization.json`. These normalized image previews are visual-analysis artifacts, **not new native runtime/DPI evidence**. Claude's framed header was excluded from app-layout judgments; no mismatch was filed solely because of its frame or sample content.

## Full-view and focused comparison evidence

The source and implementation images were opened **together in the same comparison input**:

| Comparison                                       | Evidence                                                                                                                                            |
| ------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Selected weekly source vs source-matched browser | `weekly-visual-reference.png` and `benchmark-browser-1792559228285/dashboard-weekly-1366x768.png`                                                   |
| Same-density source vs native                    | `qa-comparison-20261021/weekly-source-normalized.png` and `native-weekly-1366-normalized.png`                                                       |
| Detailed chart/type review                       | `qa-comparison-20261021/weekly-source-chart-focused.png` (771×296) and `benchmark-browser-1792559228285/chart-weekly-1366x768.png` (736×303)        |
| Narrow chart/controls                            | Browser `chart-weekly-1024x768.png`, `period-weekly-1024x768.png`; native `chart-weekly-1024x768-os100.png`, `custom-comparison-1024x768-os100.png` |
| Empty state                                      | Native `empty-1024x768-os100.png` alongside the primary design/implementation comparison                                                            |
| Claude compact reference vs actual Windows       | Claude original plus native `dashboard-weekly-1367x768-os100.png`, `dashboard-weekly-1024x768-os100.png` and focused chart                          |

The current chart includes the seven-day baseline and benchmark absent from the older source. Region dimensions therefore differ intentionally. Important type, line styles, controls, borders and labels were inspected in focused images; a full-view-only judgment was not used.

## Required fidelity surfaces

| Surface                    | Evaluation                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Fonts/typography           | Native Segoe UI verified; local system fallback, no network font. Approximately 22px page title, 16px section headings, 14px body/chart glyphs and 12px supporting scope text provide a consistent hierarchy. The source's stronger concept-display styling is adapted to the existing operator UI and Claude's compact reference. Actual transformed SVG labels are asserted at least 12px at both widths. Dates, ₹, Party names, columns and focused controls remain readable; native rasterization/density is not treated as a font mismatch. |
| Spacing/layout rhythm      | Dark 176px sidebar, aligned period toolbar, one three-part KPI band, chart/local-insights split and recent invoices preserve the selected composition. Light borders, restrained 8px radii and small consistent gaps match the compact direction. Three recent rows fit at 1366×768; at 1024×768 normal page scrolling exposes later rows. Invalid custom controls stay in view; no page horizontal overflow at the accepted sizes.                                                                                                              |
| Colors/tokens              | Navy navigation, cool near-white canvas, white panels, blue actions/current data, muted dashed prior data and pale blue fill are coherent with both references. Solid/dashed and text labels distinguish series without color alone. Red invalid-range messaging is clear; achieved/remaining text is explicit. No decorative gradients or extra accent system was added.                                                                                                                                                                        |
| Image quality/assets/icons | No photo/illustration asset is required. The existing typographic XL Billing identity and local standard outline icons remain crisp and consistently aligned. The SVG chart is an exact data visualization, not a replacement of a visual image asset. Original reference PNGs are hash-verified; no invented hero, avatar, decorative CSS art or fake product imagery is present.                                                                                                                                                               |
| Copy/content               | English, standalone product copy describes actual dates, day counts, historical debt and benchmark meaning. “24% of last week's sales achieved” is not mislabeled as 24% growth. Zero baseline has no fabricated percentage; >100% remains true achievement. Local explanations disclose that no AI provider is connected. No prompt/implementation instructions leak into the operator flow.                                                                                                                                                    |

Information architecture, standard icon strokes, card/divider treatments, empty/error/selected/focus states and keyboard reachability were checked. Layout animation is not introduced. Automated accessibility scans in browser flows found no serious/critical issues; this is not a complete WCAG certification or a mobile-app claim.

## Comparison history and repairs

| Iteration                 | Finding / impact                                                                                                                                   | Fix                                                                                                                              | Post-fix evidence                                                                                                                                                                                                       |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Initial weekly review     | **P2 spacing/layout:** header/card/table spacing pushed the third recent invoice below the 1366×768 viewport, changing the intended useful density | Compact inline title/date and scoped Dashboard header/card/table spacing                                                         | Original failure evidence in `benchmark-browser-1792556909430/`; corrected browser `benchmark-browser-1792557942221/`, final `benchmark-browser-1792559228285/`; native three-row visibility assertion and full capture |
| Responsive chart review   | **P2 typography:** fixed 768×180 viewBox with a shorter CSS chart reduced SVG labels to roughly 8px at narrow width                                | Measure actual chart width; 132px viewBox/CSS height, stable 14px text, responsive observer and bounded integer-to-pixel scaling | `benchmark-browser-1792557369996/`, final focused chart crops, transformed-font-size >=12 assertions at both sizes, actual native focused crop                                                                          |
| Final full/focused review | No remaining actionable P0/P1/P2 difference in the owner-authorized Dashboard scope                                                                | No further visual change                                                                                                         | Source-matched final browser/native images and normalized comparisons above                                                                                                                                             |

The old mock's same-elapsed comparison and its unimplemented assistant actions are intentional scope differences, not unresolved UI controls. Claude's Collect payment panel was reviewed, not silently substituted for current recent-invoice/report workflows.

## Interactions, console and platform limits

Verified: default week/full-prior-week, date presets and leap/year/FY boundaries (unit tests), both custom Apply/Cancel/validation flows, Off, same-year/custom scopes, achieved/matched/exceeded/zero baseline, exact value table, both scoped report links, invoice opening, F2 and Receive Payment navigation. Stale/failed load and API-context protection are covered by React tests.

Browser current-source scenario and both native reports record **zero renderer/console errors**. Native data/report/layout checks retain eight successful cases; the corrected native draft/close/restart case passes separately with the same exact application digest and EXE. Full evidence and honest original failures are in [Dashboard acceptance](docs/archive/historical/DASHBOARD_ACCEPTANCE.md).

The monitor changed from 1920×1080 to 1024×768 physical during verification. A later full native rerun could not fit the required client; it is retained as an environment limit. Final restart-only acceptance at 798×581 CSS makes no layout claim and skips eight unrelated cases. Earlier same-source native 1367/1024 captures remain the layout evidence. OS scaling/text settings were not changed. Actual OS125, physical printing, installer/customer release and final owner visual approval remain outside this QA pass.

**Open Questions**

No blocking design ambiguity remains for this scope. Owner visual review remains pending; the larger Claude assistance/collection concept requires a separate implementation scope.

**Implementation Checklist**

- [x] Apply full-week benchmark semantics and explicit scopes.
- [x] Repair above-fold density and narrow chart typography.
- [x] Capture and jointly compare full and focused source/implementation views.
- [x] Check all five required fidelity surfaces.
- [x] Verify browser interactions, native data/layout and focused restart recovery with exact source identity.
- [x] Preserve raw failures, skipped scopes and platform limits.

**Follow-up Polish**

No required P3 correction is queued in this bounded milestone. The next coding task is offline ranked Item search, documented separately.

final result: passed
