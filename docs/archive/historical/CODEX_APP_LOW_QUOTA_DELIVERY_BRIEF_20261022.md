# XL Billing Desktop — Codex App Low-Quota Delivery Brief

Updated 23 October 2026 | Owner-directed: ChatGPT handles source inspection, small implementation and focused QA directly; reserve Codex for tasks that cannot be completed to the same quality without it.

## Start context (verify before edits)

- Repository: XL Billing Desktop, NOT older Xl-billing or billing-2.
- WORK IN: C:\dev\xl-billing-integration
- Expected branch: feature/f02-f04-integration
- Latest source milestone F09 commit 459d44421478e5607dc86e888d0d6fda311dc56b; check branch/HEAD/status before any future work (documentation commits advance HEAD).
- Read once per bounded task: AGENTS.md, docs/PROJECT_CHARTER.md, docs/CHATGPT_READY_TO_USE_CONTROL.md, docs/CURRENT_HANDOFF.md, docs/ARCHITECTURE.md, docs/REPOSITORY_MAP.md, docs/OWNER_FEATURE_SELECTION_20261022.md, docs/F02_F04_INTEGRATION_ACCEPTANCE_20261022.md; inspect relevant source/tests.
- All owner-selected F01–F09 locally implemented and focused-verified, F09 added without Codex usage. F02–F09 remain on this isolated integration branch, not original feature/ui-redesign or installed Windows app. Do not repeat completed work; release acceptance and local promotion require separate owner approval.
- If Git branch, HEAD, status or Codex ownership has changed since this brief, inspect and reconcile before editing; NEVER discard others' edits.
- Protected: customer data, backups, installed app, original checkout and other worktrees. All QA on synthetic data in disposable directories.

## Remaining selected order (do ONE task at a time; short local commits)

1. F03 **DONE** in local source commit 7de88e2: Sales Actions → Receive payment, re-fetches invoice for Party/status, preselects fresh unpaid receivable; existing audited Payment-In save reused. Do not repeat.
2. F05 **DONE** in source commit ec972a1: ordinary-print verbose non-GST note removed; imported historical provenance notice remains. Do not repeat.
3. F06 **DONE** in local commit 51076e8: Settings A5 field controls, saved-invoice live preview, packing summary ON/OFF, schema-9 native persisted preferences; synthetic QA PASS. No physical printing QA; do not repeat.
4. F07 **DONE** in local source commit caa29e3: Invoice and receipt dates distinct, shared saved-balance Paid/Part paid/Unpaid/Cancelled labels in Sales, Details and A5; 36/36 focused tests PASS. Do not repeat.
5. F08 **DONE** in source commit 638aa73: existing Party statement/CSV retained, all-page print preview and Payment-In receipt CSV added; 26/26 focused frontend tests PASS. Receipt pagination has no native dataset snapshot token; keep the documented concurrent-change limitation. No printer QA; do not repeat.
6. F09 **DONE** in source commit 459d444: Reports daily Cash/UPI/Bank/Other receipts, current active total, reversed excluded by original receipt date, date/Party filters. Reuses native listPayments; 23/23 focused frontend PASS, TS/lint/build PASS. Concurrent pagination does not supply native dataset token; Windows QA pending. Do not repeat.
   F10/F11 remain unselected; F12 deferred. Do not implement GST, inventory, purchases, remote/cloud sync, AI or updates.

## Quota-aware execution contract

- Use ChatGPT with Desktop Commander for routine source inspection, bounded source edits, review and focused tests. Use Codex only for a specifically justified difficult implementation that ChatGPT cannot deliver at comparable quality. If Codex is needed, use ONE Codex App local agent and one bounded task; never start concurrent CLI agents.
- Current screenshot says weekly allowance 13% remaining (reset shown Oct 27); do not start multi-feature runs on this balance. Execute at most a small, bounded already-approved change after checking available usage; otherwise save this plan for next reset.
- For each selected item, define max ~5 owned code files where feasible, inspect relevant tests, implement smallest viable user-facing change, create 1 local commit and report. Do not revisit unrelated UI/financial modules.
- No web research, long screenshot/E2E/browser loops, repeated full builds, huge logs, or broad refactors. Run focused tests for changes; TypeScript/ESLint/build once per cohesive batch. For Rust-backed money/SQLite changes, run focused synthetic cargo tests on normal host. Escalate schema migration, backup or audit issues to owner/ChatGPT before committing.
- Minimal report after EVERY feature: ID, branch, SHA, changed files, PASS/FAIL, blocked/risk, next item (<= 10 short lines). Update docs/CHATGPT_READY_TO_USE_CONTROL.md and docs/CURRENT_HANDOFF.md after verified milestone.
- Do not GitHub push/merge, trigger Actions, access customer profiles/backups, buy credits, install/uninstall, deploy or publish updates. No installer build during feature coding. Any final local promotion, installer or installation remains a separate explicit owner-controlled gate.

## Final handoff to ChatGPT for release candidate

When all selected features are implemented and independently verifiable, STOP coding and report exact branch/HEAD, tests, pending issues and final artifact prerequisites. Owner explicitly authorized the local Dell 0.1.7 installer build and installation on 23 October. ChatGPT completed review, focused safety checks, NSIS build and Dell installation without Codex. Do not rebuild or rerun E2E automatically. Owner manual synthetic workflow/printing acceptance and signing/security decision remain separate production gates.
