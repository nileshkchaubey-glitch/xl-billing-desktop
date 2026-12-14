/** Exact production EXE QA. Never installs or opens an existing profile. */
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, readFile, realpath, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { join, resolve } from 'node:path';
import { chromium, expect } from '@playwright/test';
import { applicationIdentity } from '../fixtures/sourceIdentity.ts';
import {
  candidateRecoveryAcceptance,
  recoveryStartupVerdict,
} from './candidate-recovery-acceptance.mjs';

assert.equal(process.platform, 'win32');
assert.equal(process.env.XL_WINDOWS_ACCEPTANCE_SYNTHETIC, '1');
const executable = resolve(process.env.XL_CANDIDATE_APPLICATION ?? '');
const expectedHash = process.env.XL_CANDIDATE_SHA256;
assert.match(expectedHash ?? '', /^[a-f0-9]{64}$/);
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
assert.equal(sha(await readFile(executable)), expectedHash);
const identity = applicationIdentity();
assert.equal(identity.sourceRevision, process.env.XL_CANDIDATE_SOURCE_REVISION);
const recoveryOnly = process.env.XL_NATIVE_RECOVERY_ONLY === '1';
let recoveryCandidate = null;
if (recoveryOnly && process.env.XL_RECOVERY_CANDIDATE_MANIFEST) {
  const manifestPath = resolve(process.env.XL_RECOVERY_CANDIDATE_MANIFEST);
  assert.equal(
    manifestPath,
    resolve('artifacts/windows-014/candidate-20261021/identity.json'),
  );
  recoveryCandidate = JSON.parse(await readFile(manifestPath, 'utf8'));
  assert.equal(recoveryCandidate.version, '0.1.4');
  assert.equal(
    recoveryCandidate.executableFile,
    'XL-Billing-Recovery-0.1.4.exe',
  );
  assert.equal(
    executable,
    resolve(
      'artifacts/windows-014/candidate-20261021',
      recoveryCandidate.executableFile,
    ),
  );
  const sourceDelta = execFileSync(
    'git',
    ['diff', '--name-only', `${recoveryCandidate.sourceRevision}..HEAD`],
    { encoding: 'utf8' },
  )
    .trim()
    .split(/\r?\n/)
    .filter(Boolean);
  assert.ok(
    sourceDelta.every(
      (path) => path.startsWith('docs/') || path.startsWith('tests/windows/'),
    ),
    'Candidate source differs beyond QA/docs',
  );
  assert.equal(
    recoveryCandidate.applicationSourceSha256,
    identity.applicationSourceSha256,
  );
  assert.equal(recoveryCandidate.sha256, expectedHash);
} else if (recoveryOnly) {
  assert.equal(
    executable,
    resolve(
      'artifacts/windows-013/candidate-20261021/XL-Billing-Preview-0.1.3.exe',
    ),
  );
  assert.equal(
    expectedHash,
    'a1529d70680563e200945d4426d82734f292e0b1a87d14f3ed02c2eb0ae6ba65',
  );
}
// Use a short root by default; explicit deep mode reproduces the original
// generated long paths. This does not certify every possible Windows path.
const output = recoveryOnly
  ? process.env.XL_NATIVE_RECOVERY_DEEP === '1'
    ? resolve(
        recoveryCandidate ? 'artifacts/windows-014' : 'artifacts/windows-013',
        `native-${Date.now()}`,
      )
    : resolve(
        'artifacts',
        `${recoveryCandidate ? 'q14' : 'q13'}-${Date.now().toString(36)}`,
      )
  : resolve('artifacts/windows-012', `native-${Date.now()}`);
await mkdir(output); // Every run owns a fresh directory; never reset a profile.
const profile = join(output, 'synthetic-profile');
await mkdir(profile);
await writeFile(
  join(profile, 'xl-synthetic-profile.json'),
  JSON.stringify({ formatVersion: 1, syntheticOnly: true }),
  { flag: 'wx' },
);
const database = join(profile, 'xl-billing-test-profile.sqlite3');
// SQLite accepts a new zero-byte database. Production startup performs all
// schema initialization; no bridge, SQL mutation or alternate backend is used.
await writeFile(database, '', { flag: 'wx' });
const isolatedEnvironment = {};
if (recoveryOnly) {
  for (const name of ['APPDATA', 'LOCALAPPDATA', 'TEMP', 'TMP']) {
    isolatedEnvironment[name] = join(output, `process-${name.toLowerCase()}`);
    await mkdir(isolatedEnvironment[name]);
  }
}
const port = await new Promise((yes, no) => {
  const server = createServer();
  server.on('error', no);
  server.listen(0, '127.0.0.1', () => {
    const port = server.address().port;
    server.close(() => yes(port));
  });
});
const endpoint = `http://127.0.0.1:${port}`;
const report = {
  ...identity,
  executable,
  executableSha256: expectedHash,
  output,
  profile,
  database,
  mode: recoveryOnly
    ? `${recoveryCandidate?.version ?? '0.1.3'} bounded native recovery, no installation`
    : '0.1.2 search acceptance',
  recoveryFixExpected: recoveryCandidate !== null,
  candidateManifest: recoveryCandidate,
  isolatedEnvironment,
  endpoint,
  launches: [],
  startedAt: new Date().toISOString(),
  instrumentation:
    'Exact desktop-only release EXE; process-local WebView2 loopback CDP arguments and new user-data folder. No acceptance config/test-support/browser test bridge.',
  checks: [],
  rendererErrors: [],
  exits: [],
};
let app, browser, page, currentCheck;
// Clicks a sidebar page link. New Sale opens in Focus Mode without the
// sidebar, so press Show navigation first when it is visible.
async function goToPage(name) {
  const show = page.getByRole('button', {
    name: 'Show navigation',
    exact: true,
  });
  if (await show.isVisible()) await show.click();
  await page
    .getByRole('navigation', { name: 'Main navigation', exact: true })
    .getByRole(
      'button',
      typeof name === 'string' ? { name, exact: true } : { name },
    )
    .click();
}
async function until(check, label, timeout = 15000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (await check()) return;
    await new Promise((done) => setTimeout(done, 100));
  }
  throw new Error(label);
}
async function native(command, args = {}) {
  return page.evaluate(
    ({ command, args }) => window.__TAURI_INTERNALS__.invoke(command, args),
    { command, args },
  );
}
async function capture(name) {
  await page.screenshot({ path: join(output, `${name}.png`) });
}
async function check(name, run) {
  if (recoveryOnly && !name.startsWith('Recovery:')) return;
  currentCheck = name;
  await run();
  report.checks.push({ name, status: 'PASS' });
  await writeFile(
    join(output, 'results.json'),
    JSON.stringify(report, null, 2),
  );
}
async function launch(profileDirectory = profile, imported = false) {
  assert.equal(sha(await readFile(executable)), expectedHash);
  const ownedDirectory = await realpath(profileDirectory);
  assert.ok(
    ownedDirectory
      .toLowerCase()
      .startsWith(`${(await realpath(output)).toLowerCase()}\\`),
  );
  if (imported) {
    const marker = JSON.parse(
      await readFile(join(ownedDirectory, 'xl-imported-profile.json'), 'utf8'),
    );
    assert.equal(marker.syntheticOnly, true);
  } else {
    const marker = JSON.parse(
      await readFile(join(ownedDirectory, 'xl-synthetic-profile.json'), 'utf8'),
    );
    assert.equal(marker.syntheticOnly, true);
  }
  app = spawn(
    executable,
    [imported ? '--imported-profile' : '--synthetic-profile', ownedDirectory],
    {
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: {
        ...process.env,
        ...isolatedEnvironment,
        WEBVIEW2_USER_DATA_FOLDER: join(output, 'isolated-webview'),
        WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${port} --remote-debugging-address=127.0.0.1`,
      },
    },
  );
  report.launches.push({
    pid: app.pid,
    profile: ownedDirectory,
    imported,
    at: new Date().toISOString(),
  });
  app.stdout.on('data', (data) => process.stdout.write(data));
  app.stderr.on('data', (data) => {
    report.nativeStderr = `${report.nativeStderr ?? ''}${data}`.slice(-20000);
    process.stderr.write(data);
  });
  await until(
    async () => {
      if (app.exitCode !== null)
        throw new Error(`Owned EXE exited ${app.exitCode}`);
      try {
        return (await fetch(`${endpoint}/json/version`)).ok;
      } catch {
        return false;
      }
    },
    'Owned WebView2 endpoint unavailable',
    30000,
  );
  browser = await chromium.connectOverCDP(endpoint);
  page = browser.contexts()[0].pages()[0];
  page.on('pageerror', (error) => report.rendererErrors.push(error.message));
  await page.waitForFunction(
    () => typeof window.__TAURI_INTERNALS__?.invoke === 'function',
  );
  const health = await native('health');
  assert.equal(
    resolve(health.databasePath).toLowerCase(),
    join(ownedDirectory, 'xl-billing-test-profile.sqlite3').toLowerCase(),
  );
  assert.equal(health.integrity, 'ok');
  assert.equal(health.foreignKeyViolations, 0);
  report.health = health;
}
async function closeNormally(keepDraft = false) {
  await native('plugin:window|close', { label: 'main' }).catch((error) => {
    if (!/closed|disconnected|Target/i.test(String(error))) throw error;
  });
  if (keepDraft)
    await page
      .getByRole('button', { name: 'Keep draft & close', exact: true })
      .click();
  await until(
    () => app.exitCode !== null,
    'Owned application did not close normally',
  );
  assert.equal(app.exitCode, 0);
  report.exits.push(app.exitCode);
  await browser.close();
  browser = null;
  await until(async () => {
    try {
      await fetch(`${endpoint}/json/version`);
      return false;
    } catch {
      return true;
    }
  }, 'Owned CDP endpoint did not close');
}
const today = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
}).format(new Date());
function daysAgo(days) {
  const day = new Date(`${today}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() - days);
  return day.toISOString().slice(0, 10);
}
let party, otherParty, items, before, saved, firstBackup;
try {
  if (recoveryOnly)
    await candidateRecoveryAcceptance({
      output,
      profile,
      database,
      report,
      native,
      capture,
      check,
      launch,
      closeNormally,
      getPage: () => page,
    });
  if (recoveryOnly) {
    const startup = recoveryStartupVerdict(report);
    report.checks.push(startup);
    if (startup.status !== 'PASS') process.exitCode = 1;
  }
  await check(
    'Exact production EXE first run and isolated native database',
    async () => {
      await launch();
      assert.equal((await native('bootstrap')).business, null);
      await page
        .getByLabel('Business name', { exact: true })
        .fill('Synthetic 0.1.2 Owner Review');
      await page
        .getByRole('button', { name: 'Save business & start', exact: true })
        .click();
      await expect(
        page.getByRole('heading', { name: 'New Sale', exact: true }),
      ).toBeVisible();
      report.display = JSON.parse(
        execFileSync(
          'pwsh',
          [
            '-NoProfile',
            '-File',
            resolve('tests/windows/display-environment.ps1'),
            '-OutputPath',
            join(output, 'display.json'),
            '-OwnedApplicationPid',
            String(app.pid),
          ],
          { encoding: 'utf8', windowsHide: true },
        ),
      );
      report.renderer = await page.evaluate(() => ({
        width: innerWidth,
        height: innerHeight,
        devicePixelRatio,
      }));
    },
  );
  await check(
    'Dashboard navigation and real historical fixture balances',
    async () => {
      const makeParty = (name) =>
        native('create_party', {
          input: { name, phone: '', address: '', city: 'Sample City' },
        });
      party = await makeParty('Synthetic Search Party');
      otherParty = await makeParty('Synthetic Other Party');
      items = [];
      for (const size of ['250ml', '500ml', '250g'])
        items.push(
          await native('create_item', {
            input: {
              name: `Synthetic Cotton ${size}`,
              unit: 'pcs',
              saleRatePaise: '420',
              qtyPrecision: 0,
              brand: 'Synthetic',
              packing: size,
            },
          }),
        );
      const issue = (key, partyId, rate, date) =>
        native('create_invoice', {
          input: {
            idempotencyKey: key,
            partyId,
            invoiceDate: date,
            dueDate: null,
            notes: 'Synthetic history only',
            lines: [
              { itemId: items[0].id, packs: '', qty: '1', ratePaise: rate },
            ],
            discount: { kind: 'AMOUNT', value: '0' },
            receivedPaise: '0',
            paymentMethod: 'Cash',
          },
        });
      for (let index = 0; index < 5; index++)
        await issue(
          `candidate-history-${index}`,
          party.id,
          String(1000 + index * 100),
          daysAgo(11 - index),
        );
      await issue('candidate-other-history', otherParty.id, '9000', daysAgo(8));
      const cancelled = await issue(
        'candidate-cancelled',
        party.id,
        '99999',
        daysAgo(1),
      );
      await native('cancel_invoice', {
        input: {
          invoiceId: cancelled.id,
          expectedRevision: 1,
          idempotencyKey: 'candidate-cancel',
          reason: 'Synthetic cancellation',
        },
      });
      before = await native('bootstrap');
      assert.equal(before.invoices.length, 7);
      assert.equal(
        before.parties.find((p) => p.id === party.id).outstandingPaise,
        '6000',
      );
      await page.reload();
      await goToPage('Home');
      await expect(page.getByTestId('dashboard-sales')).toHaveText('₹0.00');
      await expect(page.getByTestId('dashboard-payments')).toHaveText('₹0.00');
      await expect(page.getByTestId('dashboard-outstanding')).toHaveText(
        '₹150.00',
      );
      await capture('dashboard-before');
      await goToPage(/^New Sale/);
      await page
        .getByRole('combobox', { name: 'Party', exact: true })
        .fill(party.name);
      await page.keyboard.press('Enter');
      await page.getByText('Recent Party invoices', { exact: true }).click();
      await expect(
        page.getByRole('region', { name: 'Party recent invoices' }),
      ).toBeVisible();
    },
  );
  await check(
    'Offline exact/prefix/typo sizes, explicit Enter/Tab, Shift+Tab and Escape',
    async () => {
      const lookup = page.getByRole('combobox', {
        name: 'Item 1',
        exact: true,
      });
      for (const [query, names] of [
        [items[0].name, [items[0].name]],
        ['synthetic cot', items.map((i) => i.name)],
        ['250ml cottn', [items[0].name]],
        ['500ml cotton', [items[1].name]],
        ['250g cotton', [items[2].name]],
        ['2500ml cotton', []],
      ]) {
        await lookup.fill(query);
        const options = page.getByRole('listbox').getByRole('option');
        await expect(options).toHaveCount(names.length);
        if (names.length)
          assert.deepEqual(
            (await options.allTextContents())
              .map((t) => names.find((n) => t.includes(n)))
              .sort(),
            [...names].sort(),
          );
      }
      await lookup.fill('250ml cottn');
      await capture('search-typo-250ml');
      await lookup.press('Escape');
      await expect(page.getByRole('listbox')).toBeHidden();
      const untouched = await native('bootstrap');
      assert.equal(untouched.invoices.length, before.invoices.length);
      assert.ok(!untouched.draft?.lines[0]?.itemId);
      await lookup.fill(items[1].name);
      await lookup.press('Enter');
      await expect(page.getByLabel('Packs 1', { exact: true })).toBeFocused();
      await page.keyboard.press('Shift+Tab');
      await expect(lookup).toBeFocused();
      await lookup.press('Escape');
      await expect(lookup).toHaveValue(items[1].name);
      await lookup.fill('250ml cottn');
      await lookup.press('Tab');
      await expect(page.getByLabel('Packs 1', { exact: true })).toBeFocused();
      await expect(page.getByLabel('Rate 1', { exact: true })).toHaveValue(
        '14.00',
      );
    },
  );
  await check(
    'Party-specific five-rate history, Use action and manual rate override',
    async () => {
      await page.keyboard.press('Tab');
      await expect(page.getByLabel('Qty 1', { exact: true })).toBeFocused();
      await page.keyboard.press('Tab');
      const rate = page.getByLabel('Rate 1', { exact: true });
      await expect(rate).toBeFocused();
      const popup = page.getByRole('dialog', { name: 'Recent prices · row 1' });
      await expect(popup).toBeVisible();
      await expect(popup.getByRole('button', { name: /^Use / })).toHaveCount(5);
      const history = await native('item_rate_history', {
        partyId: party.id,
        itemId: items[0].id,
      });
      assert.deepEqual(
        history.map((h) => h.ratePaise),
        ['1400', '1300', '1200', '1100', '1000'],
      );
      await capture('party-rate-history');
      await popup.getByRole('button', { name: /^Use / }).nth(1).click();
      await expect(rate).toHaveValue('13.00');
      await rate.fill('88.88');
      await rate.press('Escape');
      await expect(popup).toBeHidden();
      await page.getByLabel('Qty 1', { exact: true }).fill('2');
      await page.getByLabel('Received now (₹)', { exact: true }).fill('50.00');
      await page
        .getByLabel('Notes (optional)', { exact: true })
        .fill('SYNTHETIC-012-DRAFT-RECOVERY');
      await expect(page.getByTestId('grand-total')).toHaveText('₹177.76');
      await expect
        .poll(
          async () => (await native('bootstrap')).draft?.lines[0]?.ratePaise,
        )
        .toBe('8888');
      await expect
        .poll(async () => (await native('bootstrap')).draft?.notes)
        .toBe('SYNTHETIC-012-DRAFT-RECOVERY');
      await expect
        .poll(async () => (await native('bootstrap')).draft?.receivedPaise)
        .toBe('5000');
      report.persistedDraft = (await native('bootstrap')).draft;
      await capture('new-sale-manual-rate');
    },
  );
  await check(
    'Normal EXE close/restart preserves draft, Item identity and manual rate',
    async () => {
      await closeNormally(true);
      await launch();
      assert.deepEqual(
        (await native('bootstrap')).draft,
        report.persistedDraft,
      );
      await page
        .getByRole('button', { name: 'Resume draft', exact: true })
        .click();
      await page.keyboard.press('Escape');
      await expect(
        page.getByRole('combobox', { name: 'Item 1', exact: true }),
      ).toHaveValue(items[0].name);
      await expect(page.getByLabel('Rate 1', { exact: true })).toHaveValue(
        '88.88',
      );
      await expect(page.getByLabel('Qty 1', { exact: true })).toHaveValue('2');
      await expect(page.getByLabel(/^Notes \(optional\)/)).toHaveValue(
        'SYNTHETIC-012-DRAFT-RECOVERY',
      );
      assert.equal((await native('bootstrap')).invoices.length, 7);
      await capture('draft-recovered');
    },
  );
  await check(
    'F8 invoice, immutable snapshot, receipt/outstanding and duplicate protection',
    async () => {
      await page.keyboard.press('F8');
      await expect(page.getByTestId('invoice-print')).toBeVisible();
      const state = await native('bootstrap');
      assert.equal(state.invoices.length, 8);
      assert.equal(state.draft, null);
      const row =
        state.invoices.find(
          (i) => i.idempotencyKey === report.persistedDraft.idempotencyKey,
        ) ??
        state.invoices.find(
          (i) => !before.invoices.some((old) => old.id === i.id),
        );
      saved = await native('get_invoice', { id: row.id });
      assert.equal(saved.totalPaise, '17776');
      assert.equal(saved.receivedPaise, '5000');
      assert.equal(saved.balancePaise, '12776');
      assert.equal(saved.lines[0].itemId, items[0].id);
      assert.equal(saved.lines[0].ratePaise, '8888');
      assert.equal(saved.lines[0].qty, '2');
      assert.ok(saved.invoiceNumber.endsWith('000008'));
      assert.equal(
        state.parties.find((p) => p.id === party.id).outstandingPaise,
        '18776',
      );
      for (const previous of before.invoices)
        assert.deepEqual(
          state.invoices.find((i) => i.id === previous.id),
          previous,
        );
      const replay = await native('create_invoice', {
        input: report.persistedDraft,
      });
      assert.equal(replay.id, saved.id);
      await page.keyboard.press('F8');
      assert.equal((await native('bootstrap')).invoices.length, 8);
      report.savedInvoice = saved;
      await capture('saved-invoice');
    },
  );
  await check(
    'Dashboard and Reports reconcile saved sale, cash receipt and full debt',
    async () => {
      await goToPage('Home');
      await expect(page.getByTestId('dashboard-sales')).toHaveText('₹177.76');
      await expect(page.getByTestId('dashboard-payments')).toHaveText('₹50.00');
      await expect(page.getByTestId('dashboard-outstanding')).toHaveText(
        '₹277.76',
      );
      const reportData = await native('financial_report', {
        filter: {
          kind: 'RECEIVABLES',
          partyId: null,
          fromDate: null,
          toDate: today,
          asOfDate: today,
          offset: 0,
          limit: 50,
        },
      });
      assert.equal(reportData.balancePaise, '27776');
      await capture('dashboard-after');
      report.reconciliation = {
        salesPaise: '17776',
        cashPaise: '5000',
        outstandingPaise: '27776',
      };
    },
  );
  await check(
    'Verified backup, GUI one-click repeat, protected bytes and restart',
    async () => {
      firstBackup = await native('create_manual_backup', {
        destination: output,
      });
      const payload = join(
        firstBackup.directory,
        'xl-billing-test-profile.sqlite3',
      );
      const originalBytes = await readFile(payload);
      assert.equal(sha(originalBytes), firstBackup.manifest.databaseSha256);
      await goToPage('Settings');
      await expect(
        page.getByText('Last successful backup — Verified at creation'),
      ).toBeVisible();
      await page
        .getByRole('button', { name: 'Create Backup', exact: true })
        .click();
      await expect(
        page
          .getByRole('status')
          .filter({ hasText: 'Backup created and verified.' }),
      ).toBeVisible();
      const next = (await native('backup_status')).lastBackup;
      assert.notEqual(next.directory, firstBackup.directory);
      assert.deepEqual(await readFile(payload), originalBytes);
      assert.deepEqual(
        await native('validate_backup', { backupDirectory: next.directory }),
        next.manifest,
      );
      report.backups = [firstBackup, next];
      await capture('backup-settings');
      await closeNormally();
      await launch();
      await page
        .getByRole('heading', { name: 'New Sale', exact: true })
        .waitFor();
      assert.deepEqual(await native('get_invoice', { id: saved.id }), saved);
      assert.equal((await native('bootstrap')).invoices.length, 8);
      assert.equal((await native('bootstrap')).draft, null);
      assert.equal(
        (await native('backup_status')).lastBackup.directory,
        next.directory,
      );
      assert.deepEqual(await readFile(payload), originalBytes);
      await closeNormally();
    },
  );
  assert.deepEqual(report.rendererErrors, []);
  assert.equal(
    applicationIdentity().applicationSourceSha256,
    identity.applicationSourceSha256,
  );
} catch (error) {
  report.checks.push({
    name: currentCheck ?? 'setup',
    status: 'FAIL',
    error: error.stack ?? String(error),
  });
  if (page)
    report.failureUi = await page
      .evaluate(() => ({
        headings: [...document.querySelectorAll('h1,h2,h3')].map(
          (n) => n.textContent,
        ),
        buttons: [...document.querySelectorAll('button')].map((n) =>
          n.textContent.trim(),
        ),
        labels: [...document.querySelectorAll('label')].map((n) =>
          n.textContent.trim(),
        ),
        alerts: [...document.querySelectorAll('[role="alert"]')].map(
          (n) => n.textContent,
        ),
      }))
      .catch(() => null);
  if (page) await capture('failure').catch(() => {});
  process.exitCode = 1;
} finally {
  if (browser) await browser.close().catch(() => {});
  if (app?.exitCode === null) {
    app.kill(); // Only this exact owned disposable process; reported as failure cleanup.
    report.forcedCleanup = true;
  }
  report.finishedAt = new Date().toISOString();
  await writeFile(
    join(output, 'results.json'),
    JSON.stringify(report, null, 2),
  );
  console.log(JSON.stringify({ output, checks: report.checks }, null, 2));
}
