/** Dashboard native acceptance using a fresh synthetic profile. Never changes OS scaling or emulates a viewport. */
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile, copyFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { chromium, expect } from '@playwright/test';
import { SYNTHETIC_BUSINESS, SYNTHETIC_ITEMS } from '../fixtures/synthetic.ts';
import { applicationIdentity } from '../fixtures/sourceIdentity.ts';

assert.equal(process.platform, 'win32');
assert.equal(process.env.XL_WINDOWS_ACCEPTANCE_SYNTHETIC, '1');
assert.ok(
  process.argv.length === 2 ||
    (process.argv.length === 3 && process.argv[2] === '--restart-only'),
);
const restartOnly = process.argv[2] === '--restart-only';
const identity = applicationIdentity();
const output = resolve('artifacts/dashboard', `native-${Date.now()}`);
await mkdir(output); // New evidence and profile every time; no reset or overwrite.
const profile = join(output, 'synthetic-profile');
await mkdir(profile);
await writeFile(
  join(profile, 'xl-synthetic-profile.json'),
  JSON.stringify({ formatVersion: 1, syntheticOnly: true }),
  { flag: 'wx' },
);
const database = join(profile, 'xl-billing-test-profile.sqlite3');
const executable = join(output, 'xl-billing-dashboard-test.exe');
assert.ok(
  process.env.XL_DASHBOARD_APPLICATION,
  'Supply the freshly built acceptance EXE',
);
await copyFile(resolve(process.env.XL_DASHBOARD_APPLICATION), executable);
const report = {
  startedAt: new Date().toISOString(),
  ...identity,
  executable,
  executableSha256: createHash('sha256')
    .update(await readFile(executable))
    .digest('hex'),
  profile,
  database,
  acceptanceMode: restartOnly
    ? 'restart-only; layout/comparison cases omitted'
    : 'full',
  checks: [],
  rendererErrors: [],
  nativeViewports: [],
  display: null,
  scope:
    'Actual embedded Tauri/WebView2 at unchanged current OS scaling; native window resize only. No Emulation commands, browser viewport overrides, printing or installer.',
};
const bridge = spawn(
  resolve('apps/desktop/src-tauri/target/debug/billing-bridge.exe'),
  [database],
  { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] },
);
let sequence = 0;
const pending = new Map();
createInterface({ input: bridge.stdout }).on('line', (line) => {
  const response = JSON.parse(line),
    request = pending.get(response.id);
  if (!request) return;
  pending.delete(response.id);
  if (response.error) request.reject(new Error(response.error));
  else request.resolve(response.result);
});
bridge.on('error', (error) => {
  for (const request of pending.values()) request.reject(error);
});
bridge.on('exit', (code) => {
  for (const request of pending.values())
    request.reject(new Error(`Bridge exited ${code}`));
});
function command(command, args = {}) {
  return new Promise((resolve, reject) => {
    const id = ++sequence;
    pending.set(id, { resolve, reject });
    bridge.stdin.write(JSON.stringify({ id, command, args }) + '\n');
  });
}
let app, browser, page;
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
    .getByRole('button', { name, exact: true })
    .click();
}
async function native(command, args = {}) {
  return page.evaluate(
    ({ command, args }) => window.__TAURI_INTERNALS__.invoke(command, args),
    { command, args },
  );
}
async function until(check, label, budget = 15000) {
  const deadline = Date.now() + budget;
  while (Date.now() < deadline) {
    if (await check()) return;
    await new Promise((done) => setTimeout(done, 100));
  }
  throw new Error(label);
}
function probe(label, width = 0, height = 0) {
  const args = [
    '-NoProfile',
    '-File',
    resolve('tests/windows/display-environment.ps1'),
    '-OutputPath',
    join(output, `${label}.json`),
    '-OwnedApplicationPid',
    String(app.pid),
  ];
  if (width)
    args.push('-ClientWidth', String(width), '-ClientHeight', String(height));
  return JSON.parse(
    execFileSync('pwsh', args, {
      encoding: 'utf8',
      windowsHide: true,
      timeout: 20000,
    }),
  );
}
async function check(name, run) {
  if (
    restartOnly &&
    name !== 'New Sale F2, draft guard, native close and restart resume'
  ) {
    report.checks.push({
      name,
      status: 'SKIP',
      reason:
        'Focused restart run; no new viewport/comparison acceptance claim',
    });
    return;
  }
  try {
    await run();
    report.checks.push({ name, status: 'PASS' });
  } catch (error) {
    report.checks.push({ name, status: 'FAIL', error: error.message });
    await page
      ?.screenshot({
        path: join(output, `failure-${report.checks.length}.png`),
      })
      .catch(() => {});
  }
}
async function capture(screen, width) {
  await page.evaluate(() => {
    window.scrollTo(0, 0);
    for (const region of document.querySelectorAll('.dashboard-invoice-scroll'))
      region.scrollTop = 0;
  });
  const geometry = await page.evaluate(() => ({
    width: innerWidth,
    height: innerHeight,
    dpr: devicePixelRatio,
    documentWidth: document.documentElement.scrollWidth,
    font: getComputedStyle(document.querySelector('.app-shell')).fontFamily,
  }));
  assert.ok(
    Math.abs(geometry.width - width) <= 1,
    'Native CSS width must match the request within fractional pixel rounding',
  );
  assert.equal(geometry.height, 768);
  assert.ok(geometry.dpr > 0);
  assert.ok(
    geometry.documentWidth <= geometry.width + 1,
    'Page horizontal overflow',
  );
  assert.match(geometry.font, /Segoe UI/);
  for (const region of await page
    .locator('.register-scroll:visible, .line-table-wrap:visible')
    .all()) {
    const bounds = await region.boundingBox();
    assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= geometry.width + 1);
  }
  await page.screenshot({
    path: join(output, `${screen}-${geometry.width}x768-os100.png`),
  });
  if (screen === 'dashboard-weekly') {
    await page.locator('.dashboard-trend').screenshot({
      path: join(output, `chart-weekly-${geometry.width}x768-os100.png`),
    });
    await page.locator('.dashboard-period-toolbar').screenshot({
      path: join(output, `period-weekly-${geometry.width}x768-os100.png`),
    });
  }
}
async function resizeNative(width, dpr, label) {
  let clientWidth = Math.round(width * dpr);
  let clientHeight = Math.round(768 * dpr);
  for (let attempt = 0; attempt < 5; attempt++) {
    const display = probe(`${label}-${attempt}`, clientWidth, clientHeight);
    await page.waitForTimeout(150); // Let this owned window's WM_SIZE reach WebView2.
    const renderer = await page.evaluate(() => ({
      width: innerWidth,
      height: innerHeight,
      devicePixelRatio,
    }));
    report.nativeViewports.push({
      requestedWidth: width,
      requestedHeight: 768,
      display,
      renderer,
    });
    if (Math.abs(renderer.width - width) <= 1 && renderer.height === 768)
      return;
    clientWidth += Math.round((width - renderer.width) * dpr);
    clientHeight += Math.round((768 - renderer.height) * dpr);
  }
  throw new Error(
    `Native client cannot produce ${width}x768; see recorded physical and CSS geometry`,
  );
}
try {
  assert.equal((await command('bootstrap')).business, null);
  await command('save_business', { input: SYNTHETIC_BUSINESS });
  const party = await command('create_party', {
    input: {
      name: 'Aster Retail — Synthetic',
      phone: '',
      address: '',
      city: 'Sample City',
      creation: {
        idempotencyKey: 'dashboard-opening',
        openingBalancePaise: '7000',
        openingDate: '2000-01-01',
      },
    },
  });
  const item = await command('create_item', { input: SYNTHETIC_ITEMS[0] });
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
  const shift = (value, days) => {
    const date = new Date(`${value}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() + days);
    return date.toISOString().slice(0, 10);
  };
  const currentDays =
    ((new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7) + 1;
  const weekStart = shift(today, 1 - currentDays);
  const baselineStart = shift(weekStart, -7),
    baselineEnd = shift(weekStart, -1);
  const currentRange = { fromDate: weekStart, toDate: today };
  const baselineRange = { fromDate: baselineStart, toDate: baselineEnd };
  const invoices = [];
  const currentDaily = Array.from({ length: currentDays }, (_, index) =>
    index === currentDays - 1
      ? 24000 - Math.floor(24000 / currentDays) * index
      : Math.floor(24000 / currentDays),
  );
  const amounts = [
    5000,
    10000,
    20000,
    5000,
    10000,
    25000,
    25000,
    ...currentDaily,
  ];
  for (const [index, amount] of amounts.entries())
    invoices.push(
      await command('create_invoice', {
        input: {
          idempotencyKey: `dashboard-${index}`,
          partyId: party.id,
          invoiceDate: shift(baselineStart, index),
          dueDate: null,
          notes: 'Synthetic Dashboard acceptance',
          lines: [
            { itemId: item.id, packs: '', qty: '1', ratePaise: String(amount) },
          ],
          discount: { kind: 'AMOUNT', value: '0' },
          receivedPaise: '0',
          paymentMethod: 'Cash',
        },
      }),
    );
  await command('create_invoice', {
    input: {
      idempotencyKey: 'dashboard-future',
      partyId: party.id,
      invoiceDate: shift(today, 1),
      dueDate: null,
      notes: 'Excluded future synthetic invoice',
      lines: [{ itemId: item.id, packs: '', qty: '1', ratePaise: '999999' }],
      discount: { kind: 'AMOUNT', value: '0' },
      receivedPaise: '0',
      paymentMethod: 'Cash',
    },
  });
  await command('create_payment', {
    input: {
      idempotencyKey: 'dashboard-cash',
      partyId: party.id,
      paymentDate: today,
      amountPaise: '3000',
      method: 'Bank',
      reference: '',
      notes: '',
      allocations: [{ invoiceId: invoices[7].id, amountPaise: '3000' }],
      openingAllocations: [],
    },
  });
  report.fixture = {
    today,
    currentDays,
    currentRange,
    baselineRange,
    salesPaise: '24000',
    baselineSalesPaise: '100000',
    outstandingPaise: '128000',
  };
  bridge.stdin.end();
  await new Promise((done) => bridge.once('exit', done));
  await new Promise((yes, no) => {
    const server = createServer();
    server.on('error', no);
    server.listen(9222, '127.0.0.1', () => server.close(yes));
  });
  const launch = () =>
    spawn(executable, ['--synthetic-profile', profile], {
      windowsHide: true,
      stdio: 'ignore',
      env: {
        ...process.env,
        WEBVIEW2_USER_DATA_FOLDER: join(output, 'isolated-webview'),
      },
    });
  async function connect() {
    await until(
      async () => {
        if (app.exitCode !== null)
          throw new Error(`App exited ${app.exitCode}`);
        try {
          return (await fetch('http://127.0.0.1:9222/json/version')).ok;
        } catch {
          return false;
        }
      },
      'Native CDP endpoint missing',
      30000,
    );
    browser = await chromium.connectOverCDP('http://127.0.0.1:9222');
    page = browser.contexts()[0].pages()[0];
    page.on('pageerror', (error) => report.rendererErrors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error')
        report.rendererErrors.push(message.text());
    });
    await page.waitForFunction(
      () => typeof window.__TAURI_INTERNALS__?.invoke === 'function',
    );
  }
  app = launch();
  await connect();
  await page.getByRole('heading', { name: 'New Sale', exact: true }).waitFor();
  const health = await native('health');
  assert.equal(
    resolve(health.databasePath).toLowerCase(),
    database.toLowerCase(),
  );
  assert.equal(health.integrity, 'ok');
  report.health = health;
  report.display = probe('display-native');
  assert.equal(report.display.monitors[0].scalePercent, 100);
  assert.equal(report.display.monitors[0].effectiveDpiX, 96);
  const nativeDpr = await page.evaluate(() => devicePixelRatio);
  await goToPage('Home');
  async function customPeriod(from, to) {
    await page
      .getByRole('combobox', { name: 'Period', exact: true })
      .selectOption('Custom range');
    await page.getByLabel('From', { exact: true }).fill(from);
    await page.getByLabel('To', { exact: true }).fill(to);
    await page.getByRole('button', { name: 'Apply', exact: true }).click();
  }
  await expect(
    page.getByRole('combobox', { name: 'Period', exact: true }),
  ).toHaveValue('This week');
  await expect(
    page.getByRole('combobox', { name: 'Compare with', exact: true }),
  ).toHaveValue('Previous period');
  for (const width of [1366, 1024]) {
    if (!restartOnly)
      await resizeNative(width, nativeDpr, `native-${width}x768`);
    await check(
      `Weekly benchmark real IPC and layout ${width}x768 OS100`,
      async () => {
        await expect(page.getByTestId('dashboard-sales')).toHaveText('₹240.00');
        await expect(page.getByTestId('dashboard-payments')).toHaveText(
          '₹30.00',
        );
        await expect(page.getByTestId('dashboard-outstanding')).toHaveText(
          '₹1,280.00',
        );
        await expect(page.getByRole('progressbar')).toHaveAttribute(
          'aria-valuetext',
          /24%.*76%.*₹760.00 remaining/,
        );
        await expect(page.locator('.dashboard-recent tbody tr')).toHaveCount(
          Math.min(currentDays, 5),
        );
        assert.equal(
          (await page.locator('.dashboard-current-line').getAttribute('points'))
            .trim()
            .split(' ').length,
          currentDays,
        );
        assert.equal(
          (
            await page
              .locator('.dashboard-baseline-line')
              .getAttribute('points')
          )
            .trim()
            .split(' ').length,
          7,
        );
        for (const control of await page
          .locator('.dashboard-header button, .dashboard-period-toolbar select')
          .all())
          await expect(control).toBeInViewport({ ratio: 1 });
        await expect
          .poll(() =>
            page
              .locator('.dashboard-chart')
              .evaluate(
                (svg) =>
                  parseFloat(
                    getComputedStyle(svg.querySelector('text')).fontSize,
                  ) * svg.getScreenCTM().d,
              ),
          )
          .toBeGreaterThanOrEqual(12);
        if (width === 1366 && currentDays >= 3)
          await expect(
            page.locator('.dashboard-recent tbody tr').nth(2),
          ).toBeInViewport({ ratio: 1 });
        await capture('dashboard-weekly', width);
      },
    );
    await check(
      `Comparison custom validation and cancel ${width}x768 OS100`,
      async () => {
        await page
          .getByRole('combobox', { name: 'Compare with', exact: true })
          .selectOption('Custom range');
        await page.getByLabel('Comparison From', { exact: true }).fill(today);
        await page
          .getByLabel('Comparison To', { exact: true })
          .fill(baselineEnd);
        await page
          .getByRole('button', { name: 'Apply comparison', exact: true })
          .click();
        await expect(page.getByRole('alert')).toContainText(
          'From date must be',
        );
        for (const control of await page
          .locator(
            '.dashboard-custom-range input, .dashboard-custom-range button',
          )
          .all())
          await expect(control).toBeInViewport({ ratio: 1 });
        await capture('custom-comparison', width);
        await page
          .getByRole('button', { name: 'Cancel comparison', exact: true })
          .click();
        await expect(page.getByRole('progressbar')).toHaveAttribute(
          'aria-valuetext',
          /24%.*76%/,
        );
      },
    );
  }
  await check(
    'Both historical report scopes and native projection reconciliation',
    async () => {
      const projection = await native('dashboard', {
        period: currentRange,
        comparison: baselineRange,
      });
      assert.equal(projection.comparison.benchmark.achievedPercent, '24');
      assert.equal(projection.comparison.benchmark.remainingPaise, '76000');
      for (const [snapshot, range] of [
        [projection, currentRange],
        [projection.comparison.baseline, baselineRange],
      ]) {
        const sales = await native('financial_report', {
          filter: {
            kind: 'SALES',
            partyId: null,
            ...range,
            asOfDate: range.toDate,
            offset: 0,
            limit: 50,
          },
        });
        const due = await native('financial_report', {
          filter: {
            kind: 'RECEIVABLES',
            partyId: null,
            fromDate: null,
            toDate: range.toDate,
            asOfDate: range.toDate,
            offset: 0,
            limit: 50,
          },
        });
        assert.equal(snapshot.salesPaise, sales.debitPaise);
        assert.equal(snapshot.outstandingPaise, due.balancePaise);
      }
      report.nativeProjection = projection;
      await page.getByRole('button', { name: 'Baseline invoices →' }).click();
      await expect(page.getByLabel('From date', { exact: true })).toHaveValue(
        baselineStart,
      );
      await expect(page.getByLabel('As of date', { exact: true })).toHaveValue(
        baselineEnd,
      );
      await goToPage('Home');
      await page.getByRole('button', { name: 'View invoices →' }).click();
      await expect(page.getByLabel('From date', { exact: true })).toHaveValue(
        weekStart,
      );
      await expect(page.getByLabel('To date', { exact: true })).toHaveValue(
        today,
      );
      await goToPage('Home');
    },
  );
  await check(
    'Native custom benchmark exceeded, matched, zero and Off',
    async () => {
      async function comparisonRange(range) {
        await page
          .getByRole('combobox', { name: 'Compare with', exact: true })
          .selectOption('Custom range');
        await page
          .getByLabel('Comparison From', { exact: true })
          .fill(range.fromDate);
        await page
          .getByLabel('Comparison To', { exact: true })
          .fill(range.toDate);
        await page
          .getByRole('button', { name: 'Apply comparison', exact: true })
          .click();
      }
      await comparisonRange({
        fromDate: baselineStart,
        toDate: shift(baselineStart, 1),
      });
      await expect(page.getByRole('progressbar')).toHaveAttribute(
        'aria-valuetext',
        /160%.*exceeded by 60%/,
      );
      await capture('exceeded', 1024);
      await comparisonRange(currentRange);
      await expect(page.getByRole('progressbar')).toHaveAttribute(
        'aria-valuetext',
        /100%.*matched/,
      );
      await page
        .getByRole('combobox', { name: 'Compare with', exact: true })
        .selectOption('Same period last year');
      await expect(
        page
          .getByText('No positive sales benchmark in comparison period', {
            exact: true,
          })
          .first(),
      ).toBeVisible();
      await expect(page.getByRole('progressbar')).toHaveCount(0);
      await page
        .getByRole('combobox', { name: 'Compare with', exact: true })
        .selectOption('Off');
      await expect(page.locator('.dashboard-baseline-line')).toHaveCount(0);
      await capture('comparison-off', 1024);
    },
  );
  await check(
    'Historical subset chart, invoice open and all-history due',
    async () => {
      await customPeriod(baselineStart, shift(baselineStart, 1));
      await expect(page.getByTestId('dashboard-sales')).toHaveText('₹150.00');
      await expect(page.getByTestId('dashboard-outstanding')).toHaveText(
        '₹220.00',
      );
      await page
        .getByRole('button', { name: 'Show exact chart values' })
        .click();
      await expect(
        page.getByRole('region', { name: 'Exact sales chart values' }),
      ).toContainText('₹100.00');
      await page
        .getByRole('button', { name: 'Hide exact chart values' })
        .click();
      await capture('historical-subset', 1024);
      await page
        .getByRole('button', { name: invoices[1].invoiceNumber, exact: true })
        .click();
      await expect(
        page.getByRole('heading', {
          name: invoices[1].invoiceNumber,
          exact: true,
        }),
      ).toBeVisible();
      await goToPage('Home');
    },
  );
  await check('Empty Dashboard and local explanation', async () => {
    await customPeriod('1999-01-01', '1999-01-31');
    await expect(page.getByTestId('dashboard-sales')).toHaveText('₹0.00');
    await expect(page.getByTestId('dashboard-outstanding')).toHaveText('₹0.00');
    await expect(
      page.getByText(/No invoices in the selected period/),
    ).toBeVisible();
    await capture('empty', 1024);
    await page.getByRole('button', { name: 'Explain period' }).click();
    await expect(page.getByRole('dialog')).toContainText(
      'No AI provider is connected',
    );
    await page.keyboard.press('Escape');
  });
  await check(
    'New Sale F2, draft guard, native close and restart resume',
    async () => {
      await page.keyboard.press('F2');
      await expect(
        page.getByRole('heading', { name: 'New Sale', exact: true }),
      ).toBeVisible();
      const partyInput = page.getByRole('combobox', {
        name: 'Party',
        exact: true,
      });
      await partyInput.fill('Aster');
      await partyInput.press('ArrowDown');
      await partyInput.press('Enter');
      await goToPage('Home');
      await expect(
        page.getByRole('dialog', { name: 'Discard unsaved invoice?' }),
      ).toBeVisible();
      await page
        .getByRole('button', { name: 'Continue editing', exact: true })
        .click();
      await page.waitForTimeout(800);
      assert.equal((await native('bootstrap')).draft.partyId, party.id);
      await native('plugin:window|close', { label: 'main' }).catch((error) => {
        if (!/closed|disconnected|Target/i.test(error.message)) throw error;
      });
      await page
        .getByRole('button', { name: 'Keep draft & close', exact: true })
        .click();
      await until(
        async () => app.exitCode !== null,
        'Native close did not exit',
      );
      assert.equal(app.exitCode, 0);
      await browser.close();
      app = launch();
      await connect();
      const restarted = await native('bootstrap');
      assert.equal(restarted.draft.partyId, party.id);
      assert.equal(
        resolve((await native('health')).databasePath).toLowerCase(),
        database.toLowerCase(),
      );
      await page
        .getByRole('button', { name: 'Resume draft', exact: true })
        .click();
      const resumedParty = page.getByRole('combobox', {
        name: 'Party',
        exact: true,
      });
      await expect(resumedParty).toBeFocused();
      // Focus enters the existing blank search mode; Escape restores the selected name.
      await resumedParty.press('Escape');
      await expect(resumedParty).toHaveValue(party.name);
      assert.equal((await native('bootstrap')).draft.partyId, party.id);
      report.restartGeometry = await page.evaluate(() => ({
        width: innerWidth,
        height: innerHeight,
        dpr: devicePixelRatio,
      }));
      await page.screenshot({
        path: join(output, 'restart-resumed-available-window.png'),
      });
      await goToPage('Home');
      await page
        .getByRole('button', { name: 'Discard invoice', exact: true })
        .click();
      await expect(
        page.getByRole('heading', { name: 'Dashboard', exact: true }),
      ).toBeVisible();
    },
  );
  await native('plugin:window|close', { label: 'main' }).catch((error) => {
    if (!/closed|disconnected|Target/i.test(error.message)) throw error;
  });
  await until(async () => app.exitCode !== null, 'Native normal close failed');
  assert.equal(app.exitCode, 0);
  report.normalClose = true;
  assert.deepEqual(
    report.rendererErrors,
    [],
    'Unexpected native renderer errors',
  );
  assert.equal(
    applicationIdentity().applicationSourceSha256,
    identity.applicationSourceSha256,
    'Production source changed during acceptance',
  );
} catch (error) {
  report.checks.push({
    name: 'Dashboard native setup/completion',
    status: 'FAIL',
    error: error.message,
  });
} finally {
  bridge.stdin.end();
  if (bridge.exitCode === null) bridge.kill();
  if (browser) await browser.close().catch(() => {});
  if (app?.exitCode === null) app.kill();
  await writeFile(
    join(output, 'results.json'),
    JSON.stringify(report, null, 2),
  );
  console.log(JSON.stringify({ output, checks: report.checks }, null, 2));
}
if (report.checks.some((check) => check.status === 'FAIL'))
  process.exitCode = 1;
