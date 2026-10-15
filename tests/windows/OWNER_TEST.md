# XL Billing Phase 1A — Windows owner test

Extract the entire artifact ZIP into a new folder on a Windows 10/11 test machine, then run `XL-Billing-Phase1A-Test.exe`. This is an unsigned debug executable with an embedded frontend. Microsoft Edge WebView2 Evergreen Runtime and the Microsoft Visual C++ 2015–2022 x64 runtime must be installed from Microsoft. An unsigned test build can trigger SmartScreen; this artifact is for owner evaluation only.

`BUILD.txt` identifies the exact source commit. Verify the executable against `SHA256SUMS.txt` using PowerShell `Get-FileHash .\XL-Billing-Phase1A-Test.exe -Algorithm SHA256`.

Use fictional records only. This preview uses the separate app-data directory `in.xlbilling.desktop.preview` and does not import old repositories or business data. Existing preview records persist across restart; do not delete that profile to resolve an error. There is no accepted backup/restore workflow or live-use approval.

1. Create a fictional business, Party and Items. Use both whole pieces and decimal kg/litre quantities.
2. Enter 1, 5 and 40 Item invoices using F2, arrows, Enter, Tab/Shift+Tab and F8. Check Packs × Qty, suggested/overridden rates, discount, Received and balance.
3. Check focus and visible totals at 1366×768 and 1920×1080, including Windows display scaling of 100%, 125% and 150% on available monitors.
4. Try zero/fractional/negative Packs, invalid dates, excessive quantity decimals and overpayment. Confirm the form stays available for correction.
5. Close with an unfinished invoice, choose Keep draft & close, restart and Resume draft. Also check incomplete numeric/date text is restored. Save, restart and reopen the saved invoice.
6. Choose A4 and A5 in saved invoice preview. Use Print invoice and the Windows system dialog, select Microsoft Print to PDF, save both sizes and inspect every page. Print to an actual A4/A5 printer if available; check margins, page breaks, text, totals and paper feed.

Keep any test PDFs synthetic. Report the source commit, Windows/WebView2 versions, scaling, printer/driver, steps and screenshots for failures. Do not merge, deploy, migrate real records or use this build for live billing.
