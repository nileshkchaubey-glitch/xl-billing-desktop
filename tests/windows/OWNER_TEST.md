# XL Billing MVP beta — synthetic owner acceptance

Use a disposable Windows 10/11 test account. Verify `BUILD.txt` and every executable against `SHA256SUMS.txt` using PowerShell `Get-FileHash <file> -Algorithm SHA256`. The artifact contains the unsigned release `XL-Billing-MVP-Beta.exe` and a per-user NSIS setup executable. Both embed the frontend and exclude acceptance commands/debug endpoints. Preinstall Microsoft WebView2 Evergreen Runtime and Visual C++ 2015–2022 x64 Runtime from Microsoft; installation fetches no runtime. Owner review must cover SmartScreen/endpoint protection.

Use fictional records only. The separate `in.xlbilling.desktop.preview` profile imports neither older application. Existing profiles persist; never delete/reset one to resolve an error. No live-use, merge, deployment or real-data migration is approved.

1. Install into the disposable account, launch, close and relaunch. Record source SHA, Windows/WebView2 versions, installation path and security prompts.
2. Create fictional business/Party/Items with whole and decimal quantities. Enter 1/5/40-item invoices by F2, arrows, Enter, Tab/Shift+Tab and F8. Check Packs × Qty, rates, discounts, initial receipts and balances. Invalid saves must retain input.
3. Allocate a partial Payment-In across two invoices. Compare receipt history, Sales, Party balances and reports after restart. Reverse the independent receipt with a reason; debt must return. Initial invoice receipts remain non-reversible. Reversal voids bookkeeping and issues no cash refund.
4. Confirm paid invoices block amendment/cancellation. Amend an unpaid invoice with a reason; inspect/reprint original and latest revisions. Cancel one; verify printed cancellation labels, reports and reserved numbering.
5. Run Party statement, receivables, aging and sales with Party/date/as-of filters. Reconcile opening/debit/credit/closing and all CSV pages. CSV money is integer paise. Try fictional Unicode/formula-prefixed names.
6. Change density and sales columns in Settings; verify restart persistence. Check keyboard focus, labels and visible actions at 1366×768 / 1920×1080 and real Windows 100/125/150% scaling where available. Search an older record in a large register.
7. Close unfinished New Sale with Keep draft, restart and resume incomplete text. Correct and save. Payment/amendment forms have no durable draft; finish them intentionally before leaving.
8. Create and validate a backup in a new absolute directory. Restore with the displayed confirmation into a different new disposable directory. Existing destinations must be refused. Close and use the displayed executable command with `--synthetic-profile "C:\absolute\restored-directory"`; compare invoices, revisions, receipts, draft, preferences and reports. Check database health. Corrupt backup rejection must leave the active profile unchanged. Preserve original backup directories.
9. Relaunch an existing synthetic profile and inspect automatic startup-backup status through database health. Snapshots stay on the same disk and are never pruned; maintain separate offline protection.
10. Select A4/A5 on saved documents. Operate the real Windows print dialog, cancel and check focus return, then select Microsoft Print to PDF and inspect every page. Test intended physical printers for paper feed, margins, scaling, repeated headings, all 40 rows, Unicode and totals. Automated PDF export does not certify these routes.
11. Uninstall from the disposable account. Verify application removal and preservation of profile/backup files. Do not delete profiles as part of testing.

Record PASS/FAIL/BLOCKED per step, source SHA, screenshots and printer/driver. Owner device, OS scaling, system dialogs and physical printing remain separate gates even if hosted automation passes.
