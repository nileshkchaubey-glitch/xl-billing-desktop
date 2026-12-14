/** Native Windows UI-only review. Never changes OS scaling or emulates a viewport. */
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile, copyFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { chromium, expect } from '@playwright/test';
import { SYNTHETIC_BUSINESS, SYNTHETIC_ITEMS } from '../fixtures/synthetic.ts';

assert.equal(process.platform, 'win32');
assert.equal(process.env.XL_WINDOWS_ACCEPTANCE_SYNTHETIC, '1');
const sourceRevision = execFileSync('git', ['rev-parse', 'HEAD'], {
  encoding: 'utf8',
}).trim();
const sourceDiff = execFileSync('git', ['diff', '--', 'apps/desktop/src'], {
  encoding: 'utf8',
});
const reportsOnly = process.env.XL_UI_REVIEW_MATCH === 'Reports';
const allowedReportWidths = [1024, 1280, 1366, 1440, 1920];
const requestedReportWidths =
  process.env.XL_UI_REPORT_WIDTHS?.split(',').map(Number);
if (requestedReportWidths) {
  assert.ok(reportsOnly, 'Explicit report widths require Reports-only mode');
  assert.ok(
    requestedReportWidths.length > 0 &&
      requestedReportWidths.every((width) =>
        allowedReportWidths.includes(width),
      ),
    'Use only supported native Reports widths',
  );
}
const reportWidths = [
  ...new Set(requestedReportWidths ?? [1024, 1280, 1366, 1920]),
];
const output = resolve('artifacts/windows-dpi-review', `native-${Date.now()}`);
await mkdir(output); // New evidence and profile every time; no reset or overwrite.
const profile = join(output, 'synthetic-profile');
await mkdir(profile);
await writeFile(
  join(profile, 'xl-synthetic-profile.json'),
  JSON.stringify({ formatVersion: 1, syntheticOnly: true }),
  { flag: 'wx' },
);
const database = join(profile, 'xl-billing-test-profile.sqlite3');
const executable = join(output, 'xl-billing-ui-dpi-test.exe');
assert.ok(
  process.env.XL_DPI_APPLICATION,
  'Supply the freshly built acceptance EXE',
);
await copyFile(resolve(process.env.XL_DPI_APPLICATION), executable);
const report = {
  startedAt: new Date().toISOString(),
  sourceRevision,
  applicationDiffSha256: createHash('sha256').update(sourceDiff).digest('hex'),
  executable,
  executableSha256: createHash('sha256')
    .update(await readFile(executable))
    .digest('hex'),
  profile,
  database,
  checks: [],
  nativeViewports: [],
  display: null,
  scope:
    'Actual embedded Tauri/WebView2 at unchanged current OS scaling; native window resize only. No Emulation commands, browser viewport overrides, printing or installer.',
};
const bridge = spawn(
  resolve(
    process.env.XL_UI_REVIEW_BRIDGE ||
      'apps/desktop/src-tauri/target/debug/billing-bridge.exe',
  ),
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
    process.env.XL_UI_REVIEW_MATCH &&
    !name.includes(process.env.XL_UI_REVIEW_MATCH)
  ) {
    report.checks.push({
      name,
      status: 'SKIP',
      reason: 'Already verified; focused recheck selection.',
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
    for (const region of document.querySelectorAll('.register-scroll'))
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
}
async function visibleSave(name) {
  const button = page.getByRole('button', { name, exact: true });
  await expect(button).toBeInViewport({ ratio: 1 });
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
  const empty = await command('bootstrap');
  assert.equal(empty.business, null);
  assert.equal(
    empty.invoices.length + empty.parties.length + empty.items.length,
    0,
  );
  await command('save_business', { input: SYNTHETIC_BUSINESS });
  const party = await command('create_party', {
    input: {
      name: 'Aster Retail — Synthetic',
      address: 'Fictional Market',
      city: 'Sample City',
      phone: '',
      creation: {
        idempotencyKey: 'dpi-opening',
        openingBalancePaise: '7000',
        openingDate: '2026-10-01',
      },
    },
  });
  const items = [];
  for (const input of SYNTHETIC_ITEMS)
    items.push(await command('create_item', { input }));
  const invoices = [];
  for (let index = 0; index < 8; index++)
    invoices.push(
      await command('create_invoice', {
        input: {
          idempotencyKey: `dpi-invoice-${index}`,
          partyId: party.id,
          invoiceDate: `2026-10-${String(index + 5).padStart(2, '0')}`,
          dueDate: null,
          notes: 'Synthetic DPI review',
          lines: [
            {
              itemId: items[0].id,
              packs: '',
              qty: '25',
              ratePaise: String(420 + index),
            },
          ],
          discount: { kind: 'AMOUNT', value: '0' },
          receivedPaise: index === 0 ? '2000' : '0',
          paymentMethod: 'Cash',
        },
      }),
    );
  await command('create_payment', {
    input: {
      idempotencyKey: 'dpi-receipt',
      partyId: party.id,
      paymentDate: '2026-10-14',
      amountPaise: '1000',
      method: 'Bank',
      reference: 'Synthetic UTR 001',
      notes: '',
      allocations: [{ invoiceId: invoices[1].id, amountPaise: '1000' }],
    },
  });
  await command('save_preferences', {
    input: {
      density: 'COMPACT',
      salesColumns: 'DETAILED',
      entryColumns: 'STANDARD',
    },
  });
  bridge.stdin.end();
  await new Promise((done) => bridge.once('exit', done));
  await new Promise((yes, no) => {
    const server = createServer();
    server.on('error', no);
    server.listen(9222, '127.0.0.1', () => server.close(yes));
  });
  app = spawn(executable, ['--synthetic-profile', profile], {
    windowsHide: true,
    stdio: 'ignore',
    env: {
      ...process.env,
      WEBVIEW2_USER_DATA_FOLDER: join(output, 'isolated-webview'),
    },
  });
  await until(
    async () => {
      if (app.exitCode !== null) throw new Error(`App exited ${app.exitCode}`);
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
  await page.getByRole('heading', { name: 'New Sale', exact: true }).waitFor();
  const health = await native('health');
  const comparableDatabase = (path) =>
    resolve(path.startsWith('\\\\?\\') ? path.slice(4) : path).toLowerCase();
  assert.equal(
    comparableDatabase(health.databasePath),
    comparableDatabase(database),
  );
  assert.equal(health.integrity, 'ok');
  report.health = health;
  report.display = probe('display-native');
  assert.ok(report.display.monitors.length > 0);
  if (!reportsOnly) assert.equal(report.display.monitors[0].scalePercent, 100);
  if (!reportsOnly) assert.equal(report.display.monitors[0].effectiveDpiX, 96);
  const nativeDpr = await page.evaluate(() => devicePixelRatio);
  report.rendererAtLaunch = await page.evaluate(() => ({
    innerWidth,
    innerHeight,
    devicePixelRatio,
  }));
  for (const width of reportsOnly ? reportWidths : [1024, 1366]) {
    try {
      await resizeNative(width, nativeDpr, `native-${width}x768`);
    } catch (error) {
      if (
        !reportsOnly ||
        !String(error.message).includes(
          'Requested native window cannot fit the current monitor work area',
        )
      )
        throw error;
      report.checks.push({
        name: 'Reports ' + width + 'x768, current display settings',
        status: 'BLOCKED',
        reason:
          'Requested native client does not fit the physical work area at the measured renderer DPR.',
      });
      continue;
    }
    await check(`Sales ${width}x768 OS100`, async () => {
      await goToPage('Sale');
      await expect(page.locator('.sales-table tbody tr')).toHaveCount(8);
      await page
        .getByRole('button', { name: 'Sort by Total', exact: true })
        .click();
      const trigger = page.getByRole('button', {
        name: `Invoice actions for ${invoices[0].invoiceNumber}`,
        exact: true,
      });
      await trigger.press('Enter');
      await expect(
        page.getByRole('menuitem', { name: 'Open invoice', exact: true }),
      ).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(trigger).toBeFocused();
      await capture('sales', width);
    });
    await check(`Payment-In ${width}x768 OS100`, async () => {
      await goToPage('Payment-In');
      await page
        .getByRole('combobox', { name: 'Party', exact: true })
        .selectOption(party.id);
      const last = page
        .getByRole('region', { name: 'Outstanding receivables', exact: true })
        .getByRole('textbox')
        .last();
      await expect(last).toHaveValue('');
      await expect(
        page.getByLabel('Receipt amount (₹)', { exact: true }),
      ).toHaveValue('');
      await visibleSave('Save receipt');
      await last.focus();
      await expect(last).toBeInViewport({ ratio: 1 });
      if (
        await page
          .locator('.payment-save-bar')
          .evaluate((bar) => getComputedStyle(bar).position === 'fixed')
      ) {
        const input = await last.boundingBox(),
          bar = await page.locator('.payment-save-bar').boundingBox();
        assert.ok(
          input.y + input.height <= bar.y,
          'Focused last allocation is covered',
        );
      }
      await capture('payment-in', width);
    });
    await check(`Parties ${width}x768 OS100`, async () => {
      await goToPage('Parties');
      await expect(
        page
          .locator('.statement-reference summary')
          .filter({ hasText: 'Synthetic UTR 001' }),
      ).toBeVisible();
      await capture('parties', width);
      const statement = page.getByRole('region', {
        name: 'Report records',
        exact: true,
      });
      await statement.hover();
      await page.mouse.wheel(1000, 0);
      const balance = statement.getByRole('columnheader', {
        name: 'Balance',
        exact: true,
      });
      await expect(balance).toBeVisible();
      // Test the financial heading's text, not a table-cell border that can
      // intersect a fractional raster pixel at DPR 1.29.
      const text = await balance.evaluate((cell) => {
        const range = document.createRange();
        range.selectNodeContents(cell);
        const bounds = range.getBoundingClientRect();
        const region = cell.closest('.register-scroll');
        const viewport = region.getBoundingClientRect();
        return {
          left: bounds.left,
          right: bounds.right,
          viewportLeft: viewport.left,
          viewportRight: viewport.left + region.clientWidth,
        };
      });
      assert.ok(
        text.left >= text.viewportLeft && text.right <= text.viewportRight,
        'Horizontal scrolling must expose the entire Balance heading',
      );
      const edit = page.getByRole('button', {
        name: `Edit Party ${party.name}`,
        exact: true,
      });
      await edit.click();
      const dialog = page.getByRole('dialog', {
        name: 'Edit Party',
        exact: true,
      });
      await expect(dialog).toBeInViewport({ ratio: 1 });
      await page.screenshot({
        path: join(output, `party-dialog-${width}-os100.png`),
      });
      await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
      await expect(edit).toBeFocused();
    });
    await check(`Items ${width}x768 OS100`, async () => {
      await goToPage('Items');
      await capture('items', width);
      const edit = page.getByRole('button', {
        name: `Edit Item ${items[0].name}`,
        exact: true,
      });
      await edit.click();
      const dialog = page.getByRole('dialog', {
        name: 'Edit Item',
        exact: true,
      });
      await expect(dialog).toBeInViewport({ ratio: 1 });
      await expect(dialog.getByLabel('Unit', { exact: true })).toHaveAttribute(
        'readonly',
        '',
      );
      await page.screenshot({
        path: join(output, `item-dialog-${width}-os100.png`),
      });
      await page.keyboard.press('Escape');
      await expect(edit).toBeFocused();
    });
    await check(
      'Reports ' + width + 'x768, current display settings',
      async () => {
        await goToPage('Reports');
        await page
          .getByRole('button', { name: 'Run report', exact: true })
          .click();
        await expect(page.locator('.report-table tbody tr')).toHaveCount(9);
        await expect(
          page.getByRole('button', {
            name: 'View current Party balances',
            exact: true,
          }),
        ).toBeVisible();
        const panel = page.getByRole('region', { name: 'Report workspace' });
        const expand = page.getByRole('button', { name: 'Expand results' });
        const records = page.getByRole('region', { name: 'Report records' });
        const firstHeader = records.getByRole('columnheader').first();
        await expect(firstHeader).toHaveCSS('position', 'sticky');
        const appliedScope = await page
          .getByRole('region', { name: 'Applied report filters' })
          .innerText();
        await expand.focus();
        await page.keyboard.press('Enter');
        await expect(expand).toBeFocused();
        await expect(expand).toHaveAttribute('aria-pressed', 'true');
        await expect(panel).toHaveAttribute('data-expanded', 'true');
        await expect(
          page.getByRole('region', { name: 'Applied report filters' }),
        ).toHaveText(appliedScope);
        await page.keyboard.press('Space');
        await expect(expand).toHaveAttribute('aria-pressed', 'false');
        await expect(panel).not.toHaveAttribute('data-expanded');
        await capture('reports', width);
      },
    );
    await check(`Settings ${width}x768 OS100`, async () => {
      await goToPage('Settings');
      await expect(
        page.getByRole('button', { name: /Backup Now/ }),
      ).toBeVisible();
      await capture('settings', width);
      await page.getByRole('link', { name: /Workspace/ }).click();
      await expect(
        page.getByRole('button', {
          name: 'Save workspace layout',
          exact: true,
        }),
      ).toBeVisible();
    });
  }
  if (!reportsOnly) {
    const draft = {
      idempotencyKey: 'dpi-draft',
      partyId: party.id,
      invoiceDate: '2026-10-15',
      dueDate: null,
      notes: 'Synthetic draft',
      lines: Array.from({ length: 6 }, () => ({
        itemId: items[0].id,
        packs: '',
        qty: '25',
        ratePaise: '420',
      })),
      discount: { kind: 'AMOUNT', value: '0' },
      receivedPaise: '0',
      paymentMethod: 'Cash',
    };
    await native('save_draft', { input: draft });
    await page.reload();
    await page
      .getByRole('button', { name: 'Resume draft', exact: true })
      .click();
    for (const width of [1024, 1366])
      await check(`New Sale ${width}x768 OS100`, async () => {
        await resizeNative(width, nativeDpr, `new-sale-native-${width}`);
        await expect(page.locator('.line-table tbody tr')).toHaveCount(6);
        await page.getByLabel('Qty 1', { exact: true }).focus();
        await page.keyboard.press('Tab');
        await expect(page.getByLabel('Rate 1', { exact: true })).toBeFocused();
        const prices = page.getByRole('dialog', {
          name: 'Recent prices · row 1',
        });
        await expect(prices.getByRole('button', { name: /^Use / })).toHaveCount(
          5,
        );
        await expect(prices).toBeInViewport({ ratio: 1 });
        await page.screenshot({
          path: join(output, `recent-prices-${width}-os100.png`),
        });
        await page.keyboard.press('Escape');
        await page.getByLabel('Rate 6', { exact: true }).focus();
        await expect(page.getByLabel('Rate 6', { exact: true })).toBeInViewport(
          {
            ratio: 1,
          },
        );
        await page.keyboard.press('Escape');
        const lastRate = await page
          .getByLabel('Rate 6', { exact: true })
          .boundingBox();
        const actions = await page.locator('.invoice-actions').boundingBox();
        if (lastRate.x + lastRate.width > actions.x)
          assert.ok(
            lastRate.y + lastRate.height <= actions.y,
            'Focused last row must clear pinned invoice actions',
          );
        await visibleSave('Save invoice F8');
        await visibleSave('Save & Print F9'); // Visibility only; no printing is invoked.
        await capture('new-sale', width);
      });
  }
  if (!reportsOnly)
    report.checks.push({
      name: 'Actual OS125 matrix, seven screens at both requested sizes',
      status: 'BLOCKED',
      reason:
        'Only an OS100 monitor is available. Owner participation is required to change Windows scaling; no setting was changed.',
    });
  await page
    .evaluate(() =>
      window.__TAURI_INTERNALS__.invoke('plugin:window|close', {
        label: 'main',
      }),
    )
    .catch((error) => {
      if (!/closed|disconnected|Target/i.test(error.message)) throw error;
    });
  await until(async () => {
    if (app.exitCode !== null) return true;
    if (page.isClosed()) return false;
    if (
      await page
        .getByRole('button', { name: 'Keep draft & close', exact: true })
        .count()
        .catch((error) => {
          if (
            page.isClosed() ||
            /closed|disconnected|Target/i.test(error.message)
          )
            return 0;
          throw error;
        })
    )
      await page
        .getByRole('button', { name: 'Keep draft & close', exact: true })
        .click();
    return app.exitCode !== null;
  }, 'Native normal close failed');
  assert.equal(app.exitCode, 0);
  report.normalClose = true;
} catch (error) {
  report.checks.push({
    name: 'Native review setup/completion',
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
if (
  report.checks.some(
    (check) =>
      check.status === 'FAIL' || (reportsOnly && check.status === 'BLOCKED'),
  )
)
  process.exitCode = 1;
