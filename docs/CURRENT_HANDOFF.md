# XL Billing Desktop - Current handoff pointer

**For new ChatGPT/Codex agents:** Start at [START_HERE.md](START_HERE.md), then [AGENTS.md](../AGENTS.md), [TASKS.md](TASKS.md), and [RELEASE_PLAYBOOK.md](RELEASE_PLAYBOOK.md). Check actual Dell Git branch/HEAD/status and active agent work; neither this file nor uploaded Project Sources synchronize automatically.

**Current handoff:** 0.1.9 is an **owner-approved controlled live customer pilot**, not fully production-certified. Dell non-critical restored dataset was audited using a read-only copy: **16/16** finance invariants PASS and **185/185** imported snapshot hashes PASS. Native 55-line A5/Packing Summary WebView2 PDF has PASSED on synthetic QA data (2 PASS, 16 SKIP); owner physical A5 paper review is next, while installer/upgrade acceptance remains open. The new Compact Wholesale A5 source is locally committed at 3d2cca7 (Classic unchanged), but further A5 templates/Settings defaults and imported invoice/date corrections are still planned. Compact WebView2/physical printer acceptance is pending. Full details and blockers: [START_HERE.md](START_HERE.md), [NEXT_RELEASE_PRINT_AND_IMPORTED_CORRECTIONS.md](NEXT_RELEASE_PRINT_AND_IMPORTED_CORRECTIONS.md).

**Historical recovery:** Prior 340-line handoff is preserved in pushed Git commit `c6248a3` as `docs/CURRENT_HANDOFF.md` (command: `git show c6248a3:docs/CURRENT_HANDOFF.md`). Older directions within it are not current instructions. Preserve actual source identity `3bbbb5d`; documentation edits do not update installed builds.

Keep this file short after future accepted milestones; update the [one current-state page](START_HERE.md) instead of duplicating evidence here.
