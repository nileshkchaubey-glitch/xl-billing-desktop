# Owner acceptance: 0.1.9 to 0.1.10

**Pending owner execution; NOT PASS; NOT CUSTOMER-READY.** Owner direction: “I will personally test 0.1.9 to 0.1.10 upgrade after backup. Complete the rest.” This is an owner-run procedure, not permission for an agent to install, switch accounts, open billing data or start a VM/cloud service. Frozen application source: `dbdbc708ce28e7f83dead8c70f5dbe812cde1cd4`.

## 1. Establish isolation before opening either installer

- Use a **separate disposable Windows user account** with a new empty XL Billing profile, or an owner-controlled disposable Windows VM. Never use the currently installed Dell user or its data. Merely backing up and downgrading owner-installed 0.1.10 is unsafe: old code must never open a newer profile. No uninstall or data deletion is part of this test.
- Owner establishes the environment personally; no AWS/paid VM start is authorized. Record Windows version, account name (redact before sharing), 64-bit architecture and a private synthetic evidence folder. Do not copy the Dell profile, credentials or real records into it. Do not redirect AppData, use shared profile directories or run installers as another user/admin.
- Both source configurations specify NSIS `currentUser`, `allowDowngrades: false`, WebView2 `skip`. The reviewed generated 0.1.10 script uses `RequestExecutionLevel user` and defaults to `%LOCALAPPDATA%\XL Billing`; it can reuse a saved install location. **Confirm the actual destination is inside the disposable user's own LocalAppData, never Program Files, a shared directory or the Dell user's path. Stop if elevation, a shared destination, an existing non-test installation or unexpected data appears.** Confirm the app/profile/shortcut paths belong to this user. Configuration establishes intended isolation; only the owner can confirm actual paths.

## 2. Verify exact installers and runtime startup

Use these existing files only; do not rebuild, rename or substitute a standalone EXE:

| Installer   | Location / SHA256                                                                                                                                                                                                                                |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 0.1.9 NSIS  | `C:\dev\xl-billing-manual-drive-20261028\.cache\customer-release-gate-20261029\prior-0.1.9\XL-Billing-0.1.9-Owner-Test-3bbbb5d\XL-Billing-0.1.9-Setup.exe` (3,758,967 bytes); `F723530F02FD8F2C47F6E0DF63E2E28DCA18DD530938C8DB0FB04268E4A80D29` |
| 0.1.10 NSIS | Exact unchanged owner-test EXE in [START_HERE](../../START_HERE.md) (3,882,286 bytes); `F4E994D26292DDAF3A4785253C73691FFDF0791C8267CB351408ACC0978D3039`                                                                                              |

Before execution, compare `Get-FileHash -Algorithm SHA256 -LiteralPath 'FULL_INSTALLER_PATH'` with the table, including after any owner transfer to the disposable environment. A mismatch means STOP. Both packages are unsigned; a matching hash proves matching bytes, not publisher identity.

Install **0.1.9 first** in the disposable user only. Record version, destination and initial startup. WebView2 must already be available: this installer does not provision it. Static inspection of the packaged x64 native EXE finds Windows/UCRT imports and no direct VCRUNTIME/MSVCP import; this does not certify all runtime dependencies or prove a VC++ redistributable is required. Record available WebView2 and VC++ x64 runtime versions if present, plus actual startup/error behavior; do not install runtimes or download individual DLLs under this procedure. Missing-runtime startup is BLOCKED until separately authorized prerequisite work. No customer-PC runtime claim follows from this test.

## 3. Build and freeze a synthetic 0.1.9 baseline

1. Create business `Synthetic Upgrade दुकान`, Unicode party `परीक्षण ट्रेडर्स Ω`, an Item and business settings. Record names, settings, financial-year numbering configuration and next number. Keep UI/code in English; Unicode data must survive unchanged.
2. Create two issued synthetic invoices with valid dates: one earlier-dated and one current-dated. For example, with a no-tax Item and no discount, totals ₹100.00 and ₹200.00; allocate a ₹40.00 receipt to the first and ₹50.00 to the second, leaving ₹60.00 + ₹150.00 = ₹210.00 outstanding. Record actual invoice/receipt IDs, dates, numbers, lines, paise totals, allocation links and balances. Leave one incomplete recoverable draft; verify it survives an ordinary 0.1.9 close/reopen. Record Party/Item counts and any explicit opening receivable separately; never duplicate invoice debt as an opening.
3. For **imported proof**, use only an already approved synthetic schema-compatible legacy workspace/backup containing immutable source evidence and allocations. Record Old Import Records, source/batch IDs, dates, source snapshot hashes, imported receipt provenance and read-only guards. An earlier-dated new invoice is not an imported invoice. Legacy Chrome JSON entry points remain absent: do not enable them, inject SQL or fabricate provenance. If no approved synthetic fixture is available, mark this subgate BLOCKED and report it; a partial test cannot pass full preservation. If the fixture is a separate workspace, repeat baseline/upgrade comparison for that workspace in its own disposable environment.
4. Create an app-verified **local backup before upgrading**, retain its manifest and database hash, and verify a restore into a separate copy without replacing the baseline. Confirm the baseline remains selected before continuing. Store an untouched second backup copy outside the disposable profile; encrypted recovery words stay private and separate. A “backup created” message alone does not prove recovery. Close 0.1.9 normally and retain screenshots plus baseline counts/hashes from the verified snapshot.

For repeatable read-only table evidence, a reviewer can save the following as `fingerprint.py` in the private synthetic evidence folder and run it with an **already available Python** against the database inside each verified backup, never the live Dell database: `python fingerprint.py 'FULL_SNAPSHOT_DB_PATH' > before.json` (then `after.json`). If tooling is unavailable, record counts/hashes as BLOCKED rather than installing tools or guessing.

```python
import hashlib, json, pathlib, sqlite3, sys
p = pathlib.Path(sys.argv[1]).resolve(strict=True)
c = sqlite3.connect(p.as_uri() + '?mode=ro', uri=True)
c.execute('PRAGMA query_only=ON')
def value(v):
    return {'blob_hex': v.hex()} if isinstance(v, bytes) else v
result = {}
for (name,) in c.execute("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").fetchall():
    quoted = '"' + name.replace('"', '""') + '"'
    rows = [json.dumps([value(v) for v in row], ensure_ascii=False,
                       separators=(',', ':')) for row in c.execute('SELECT * FROM ' + quoted)]
    result[name] = {'count': len(rows), 'sha256': hashlib.sha256(
        json.dumps(sorted(rows), ensure_ascii=False, separators=(',', ':')).encode()).hexdigest()}
c.close()
print(json.dumps(result, ensure_ascii=False, indent=2))
```

Record snapshot-file SHA256 separately with `Get-FileHash`. Whole SQLite file hashes may change after normal startup; compare canonical table evidence and immutable source snapshots, not an expectation that upgraded database bytes are identical. Preserve both reports. Explain every difference using read-only evidence; do not waive unexplained changes as “probably metadata.”

## 4. Perform the real upgrade and compare

1. With OLD 0.1.9 closed, run the verified **0.1.10 installer OVER the existing disposable 0.1.9 installation**, same user and exact same private install path. **NO uninstall, NO profile deletion, NO fresh empty reinstall, NO downgrade.** If the installer requires removing data or moving to a shared path, stop and report FAIL/BLOCKED. Capture installer completion and version 0.1.10.
2. Before creating new transactions or activating a restored workspace, confirm the same baseline profile is loaded. Compare all business settings, Unicode masters, issued/new and imported invoices, immutable snapshots, receipts/allocations, explicit openings, outstanding, draft content, numbering state and backup availability. Create a verified post-upgrade local snapshot and the read-only `after.json` report. Investigate every changed table; only explained operational/audit additions are acceptable, never altered financial/provenance rows.
3. Close/reopen 0.1.10 twice normally. Recheck selection, balances and draft recovery. Then issue one new synthetic invoice to confirm exactly the expected next unused number, with no duplicate or reset; record this intentional change separately from preservation comparisons. Verify offline startup and ordinary billing without connecting Google. Capture synthetic-only screenshots and any app-visible errors/logs; never include recovery words, tokens, private profile paths or real records in shared evidence.

## 5. Native negative paths, isolated recovery and 125% DPI

Do this **after the upgrade comparison**, in the disposable environment only. Use an existing approved **synthetic** `.xlbenc` archive compatible with schema 9 and its known private passphrase. If unavailable, mark the GUI recovery gate BLOCKED; do not configure OAuth, upload data or repeat Drive acceptance just to create one. Work on file **copies**; retain the original archive SHA256 and a verified pre-test workspace snapshot/fingerprints.

- In Settings, choose **Restore from encrypted file…**, then cancel the native picker. No decryption, workspace switch or data change should occur.
- Select a valid copy, enter incorrect words and explicitly check **Create a separate restored copy; preserve my current workspace.** Capture the actual error, verify the passphrase clears, consent resets and the current workspace is unchanged. Do not expect distinct wrong-password and authentication-tamper wording; the real backend can report them together.
- Duplicate the synthetic archive again and change a byte in that copy using an available editor; never edit the original. Try the tampered copy with correct words. Also try a truncated/corrupt copy. Each must fail safely with visible error text and no workspace activation. Record the error verbatim without secrets.
- Explicitly retry using the intact copy, correct words and renewed consent. Expect **Backup restored and verified**, a new isolated sibling workspace and no automatic activation. Repeat recovery once to confirm another unique sibling. Rehash the intact archive and compare original workspace business-table evidence; neither source should be overwritten.
- **Open verified restored data** must remain disabled until **I confirm switching to this restored workspace.** Only then activate the synthetic restored copy, compare its contents, close/reopen and confirm selection persists. Record original workspace and backup preservation. Selection/audit safety evidence may be added, but original business/provenance records must remain unchanged.
- Owner sets actual Windows display scaling to **125% in the disposable session** and reopens the app as needed. Inspect Dashboard, Settings, restore picker/dialogs, alerts, keyboard focus and all action buttons for readable, unclipped operation. Record Windows scale and screenshots. Browser DPR simulation does not satisfy this gate. Existing owner-approved A5 printing is unchanged and need not be retested here; no new physical-printer claim.

## 6. Failure, trust and release signoff

**FAIL:** data loss/alteration, broken immutable provenance, incorrect allocation/outstanding/numbering, unrecoverable draft, unexpected profile switch, overwrite, crash or unrecoverable retry. Stop writes; preserve synthetic logs, before/after evidence and both installers. **BLOCKED/UNVERIFIED:** missing fixture, backup verification, runtime, isolation or evidence; never record PASS for an unrun step. Do not rerun old code on the upgraded database. Recovery uses the verified **pre-upgrade backup into a new isolated workspace/environment with the matching version**, preserving the failed upgraded copy for diagnosis; never overwrite the only original or treat uninstall as rollback.

**Owner-only PASS** requires every applicable upgrade/preservation/restart/native recovery/runtime/DPI check above with evidence and no unexplained difference. Record: date, owner, disposable environment, both installer hashes, source SHA, each subgate PASS/FAIL/BLOCKED, evidence paths, observed errors and overall acceptance signature. Agents must not fill in owner PASS. This acceptance is separate from customer installation/release permission.

Before any customer installation, owner must separately approve the exact unsigned artifact/trust approach or commission signing, and explicitly authorize that customer's install after a verified backup and isolation/rollback plan. SmartScreen/unknown publisher warnings are possible: verify source and SHA256, record the warning and stop for the owner's trust decision; do not disable Defender/SmartScreen, change enterprise policy or promise a trusted publisher. No signing/certification was performed.

Billing remains offline-first. Manual local/USB backup and offline encrypted restore remain available; manual Google Drive behavior is retained, not automatic cloud protection. This build has **no embedded public OAuth client ID**: fresh-PC one-click Drive is unavailable without separately configured OAuth and resolved consent/test-user/publication policy. Do not invent configuration, collect secrets or promise unattended backups/sync. Owner must approve unsigned/manual Google rollout (including any consent restrictions) or keep it blocked. Customer release remains **NOT APPROVED** until these decisions, required acceptance and separate customer installation permission are recorded.

**One next action:** Owner returns isolated upgrade and native GUI results and approves unsigned/manual Google rollout before customer release.
