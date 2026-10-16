# Beta limits and owner gates

This is a synthetic-only Phase 1B + 1C beta candidate. [The sprint record](RAPID_MVP_SPRINT.md) identifies executed checks and open gates. Historical evidence does not certify a changed binary.

- One business and one invoice draft per profile. No real-data import, GST, stock, ledger, sync, remote access, AI provider or live billing is approved.
- Receipts must be fully allocated to the same Party/business; no advances, overpayment, partial reversal or refund processing. Initial invoice receipts cannot be reversed independently. Active receipts block amendments and cancellation.
- Receipt dates cannot precede the latest recorded amendment/reversal business day affecting an allocated invoice. This prevents backdated replacements from invalidating historical balances. Ordinary first receipts may be backdated to their invoice date.
- Amendments retain Party, business identity and financial year. Revision snapshots and cancelled numbers are preserved. Payment/amendment forms stay in memory until saved; only New Sale has a durable draft.
- Reports use invoice/receipt business dates and India-local recorded amendment/reversal dates, with day-level as-of scope. Reversal takes effect on the later of its receipt date and recorded India-local reversal day. Aggregates exceeding signed 64-bit paise are rejected; narrow the report scope. CSV includes scope/totals, exact paise and a dataset token; changed pages abort export.
- Automatic verified backups run on subsequent launches of nonempty profiles, on a worker thread. They remain on the same disk, are never pruned, and need disk-space monitoring. There is no periodic scheduler or off-device replication.
- Restore creates a new verified disposable profile only, with explicit confirmation and a relaunch argument. It never replaces an existing profile. A restored profile opened for work is mutable and is no longer an immutable backup. Failure removes only newly created files.
- The unsigned per-user installer requires preinstalled Microsoft WebView2 and downloads no runtime during installation. Owner Windows 10/11 security prompts, account/device behavior and uninstall preferences need owner checks.
- WebView2/browser PDF output does not establish the Windows system print dialog, Microsoft Print to PDF selection or physical A4/A5 printer behavior. Those routes and actual OS scaling at 100/125/150% remain owner gates unless fresh evidence records them.
- Scale timings identify their machine/build/transport; browser bridge results are not native Windows or owner-hardware timings. The Item register paginates rendered rows and financial reports return pages. The Sales register and bootstrap still load invoice summaries, and bootstrap loads all masters. Beyond the measured 10k/5k scale, backend master paging may be needed.
- SQLite uses WAL, FULL synchronization and a five-second busy timeout; workers keep lock waits off the event loop. Disk exhaustion, power loss, all permission failures and all external file races are not exhaustively simulated. Files are flushed and Unix directory entries synced; Windows directory durability depends on OS behavior.
- Last sub-second invoice keystrokes may precede draft debounce. A health/startup failure never authorizes deleting a profile. Preserve original files and use the recovery guide.

No merge, deployment, real-data migration, production switchover or physical-printer approval is implied by automated results.
