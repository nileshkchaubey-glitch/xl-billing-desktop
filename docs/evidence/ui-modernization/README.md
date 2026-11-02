# Local UI screenshot review

Baseline application: `c8523d1cf1346d826aad696b2e6ed9fef8a84684`.
Updated application: `43cc1ff7a0bd18ad982265191652c4f34eaca332`.

Original local Windows Chromium screenshots, synthetic data only. Captured and visually inspected before/after at all three viewports. Sales uses the same 28 synthetic invoices; Invoice Entry uses the same eight-line synthetic draft. The separate long-content case exercises a long Party name and large exact amounts. These are working React application captures backed by the isolated Rust/SQLite test bridge, not mockups or native WebView2 acceptance.

| Logical viewport | Sales before / after | Invoice Entry before / after |
| --- | --- | --- |
| 1024×768 | [Before](before/sales-1024.png) · [After](after/sales-1024.png) | [Before](before/invoice-1024.png) · [After](after/invoice-1024.png) |
| 1366×768 | [Before](before/sales-1366.png) · [After](after/sales-1366.png) | [Before](before/invoice-1366.png) · [After](after/invoice-1366.png) |
| 1920×1080 | [Before](before/sales-1920.png) · [After](after/sales-1920.png) | [Before](before/invoice-1920.png) · [After](after/invoice-1920.png) |

Full-page captures are taller than the named viewport. The fixed Save/Print bar stays at the original viewport boundary in those images; this is not a second in-page bar. Focused-row captures below show the actual viewport after keyboard entry reaches the ninth row. The scrolling regressions separately verify every row can be revealed above the bar and the summary can scroll clear of it.

| Interaction evidence | Captures |
| --- | --- |
| Focused row / pinned actions | [1024](after/invoice-focused-1024.png) · [1366](after/invoice-focused-1366.png) · [1920](after/invoice-focused-1920.png) |
| Keyboard Help dialog | [1024](after/keyboard-help-1024.png) · [1366](after/keyboard-help-1366.png) · [1920](after/keyboard-help-1920.png) |
| Contained horizontal table access | [Long Party / large amounts](after/sales-long-content.png) · [Context menu](after/sales-menu.png) |

[Manifest](manifest.json) records SHA-256 hashes of the application Git blobs and all 20 PNGs. [Platform identity](platform.json) records the actual Node/Chromium versions. [Acceptance](../../UI_MODERNIZATION_ACCEPTANCE.md) records exact commands, outcomes, exclusions and limitations.

The [raw logs archive](raw-logs.zip) retains final frontend/UI/scroll/typecheck/lint/build/architecture/owned-format results. `format.log` records the full-format failure on untouched pre-existing reference files; `ui-final.log` preserves the initially failing dialog-focus run, superseded by the passing `ui-final-unconditional.log` after correction. Raw logs are archived byte-for-byte, including their original terminal blank lines; their hashes are in the manifest. The earlier print-layout test passed for A4 and A5 as recorded in acceptance; its raw terminal output was observed during this task, not retained as a separate log.
