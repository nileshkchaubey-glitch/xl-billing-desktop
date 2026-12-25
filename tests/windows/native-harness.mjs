/** Shared native Windows acceptance harness: config, report, WebDriver session, app start/stop and keyboard helpers. */
import assert from 'node:assert/strict';
import { lstat, readFile, writeFile } from 'node:fs/promises';
import { isAbsolute, resolve } from 'node:path';
import { platform, release } from 'node:os';
import { spawn } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { createServer } from 'node:net';
import {
  FIRST_START_TIMEOUT_MS,
  LATER_START_TIMEOUT_MS,
  waitForOwnedWebView,
} from './native-webview-startup.mjs';

if (process.env.XL_NATIVE_PRINT_CASE_MATCH) {
  assert.equal(
    process.env.XL_NATIVE_PRINT_FINAL_ONLY,
    '1',
    'A focused print case requires the final printing selection',
  );
  assert.ok(
    ['imported active and cancelled', 'historical revision'].includes(
      process.env.XL_NATIVE_PRINT_CASE_MATCH,
    ),
    'Only independently seeded native print cases can be isolated',
  );
}

export const retiredIpcOnly = process.env.XL_NATIVE_RETIRED_IPC_ONLY === '1';
export const defaultTemplateOnly =
  process.env.XL_NATIVE_DEFAULT_TEMPLATE_ONLY === '1';
export const output = resolve(
  process.env.XL_WINDOWS_EVIDENCE ?? 'artifacts/windows-acceptance',
);
export const endpoint = (
  process.env.TAURI_WEBDRIVER_URL ?? 'http://127.0.0.1:4444'
).replace(/\/$/, '');
export const elementKey = 'element-6066-11e4-a52e-4f735466cecf';
export const key = {
  Enter: '\uE007',
  Tab: '\uE004',
  Control: '\uE009',
  Shift: '\uE008',
  Alt: '\uE00A',
  Escape: '\uE00C',
  F2: '\uE032',
  F8: '\uE038',
  F9: '\uE039',
  ArrowDown: '\uE015',
};
export const business = {
  name: 'Windows QA Wholesale — Synthetic',
  address: '42 Fictional Market, Sample City',
  phone: '0000000000',
};
export const partyInput = {
  name: 'Windows QA Trading — Synthetic',
  address: '17 Fictional Road, Sample City',
  phone: '0000000001',
};
export const patterns = [
  {
    packs: '',
    qty: '25',
    rate: '4.20',
    finalQty: '25',
    amountPaise: '10500',
    unit: 'pcs',
    precision: 0,
  },
  {
    packs: '3',
    qty: '25',
    rate: '4.20',
    finalQty: '75',
    amountPaise: '31500',
    unit: 'pcs',
    precision: 0,
  },
  {
    packs: '',
    qty: '1.25',
    rate: '80.00',
    finalQty: '1.25',
    amountPaise: '10000',
    unit: 'kg',
    precision: 3,
  },
  {
    packs: '',
    qty: '2.5',
    rate: '120.00',
    finalQty: '2.5',
    amountPaise: '30000',
    unit: 'litre',
    precision: 3,
  },
  {
    packs: '2',
    qty: '6',
    rate: '15.00',
    finalQty: '12',
    amountPaise: '18000',
    unit: 'pcs',
    precision: 0,
  },
];
export const fixtures = Array.from({ length: 40 }, (_, index) => ({
  ...patterns[index % 5],
  name: `Synthetic Item ${String(index + 1).padStart(2, '0')}`,
  ...(index === 39 ? { unit: 'W'.repeat(30) } : {}),
}));
export const report = {
  startedAt: new Date().toISOString(),
  sourceRevision:
    process.env.GITHUB_SHA ?? process.env.XL_SOURCE_REVISION ?? 'unrecorded',
  requestedReviewBase: 'feature/rapid-mvp-beta',
  printCaseMatch: process.env.XL_NATIVE_PRINT_CASE_MATCH ?? null,
  selection:
    process.env.XL_NATIVE_PRINT_FINAL_ONLY === '1'
      ? 'PRINT_FINAL_ONLY'
      : process.env.XL_NATIVE_MASTER_EDITING_ONLY === '1'
        ? 'MASTER_EDITING_ONLY'
        : process.env.XL_NATIVE_ENTRY_HISTORY_ONLY === '1'
          ? 'ENTRY_HISTORY_ONLY'
          : process.env.XL_NATIVE_PHASE1C_ONLY === '1'
            ? 'PHASE1C_ONLY'
            : process.env.XL_NATIVE_WORKSPACE_TOOLS_ONLY === '1'
              ? 'WORKSPACE_TOOLS_ONLY'
              : process.env.XL_NATIVE_INVOICE_LAYOUT_ONLY === '1'
                ? 'INVOICE_LAYOUT_ONLY'
                : process.env.XL_NATIVE_KEYBOARD_SAVE_ONLY === '1'
                  ? 'KEYBOARD_SAVE_ONLY'
                  : retiredIpcOnly
                    ? 'RETIRED_IPC_ONLY'
                    : process.env.XL_NATIVE_MIGRATION_ONLY === '1'
                      ? 'SUPPORTED_IMPORTED_RECORDS_ONLY'
                      : 'FULL',
  environment: {
    platform: platform(),
    release: release(),
    node: process.version,
    headless: false,
    driverEndpoint: endpoint,
  },
  dataProvenance:
    'Fresh synthetic-only SQLite profile, explicitly selected on local runs. The local wrapper initializes an empty schema through the test CLI Backend, never through direct SQL. Business entered through GUI. Party and 40 Item masters seeded through real Tauri IPC. Core invoice and draft scenarios use W3C keyboard events in the production GUI. The separate imported-records scenario seeds independently serialized fictional JSON through the test-support JSON-lines CLI on the same disposable base profile, then inspects the separate imported copy using explicit harness arguments. Old Import Records, Sales and Payment-In/reversal use the GUI, with native IPC for financial reads and one new invoice. No test HTTP adapter, GUI import, activation pointer write or owner profile.',
  checks: [],
  invoices: [],
  importedRecordsCoverage: {
    seed: 'test-support CLI only, syntheticOnly:true',
    backupManifestSchemaVersion: 14,
    guiActivation: 'NOT_RUN: explicit harness profile launch; no pointer write',
    retiredImportIpcAbsence:
      'NOT_RUN: requires a new test binary and later explicit verification',
  },
  limitations: [
    'Windows interactive system print dialog and Microsoft Print to PDF printer selection are not automated by WebDriver.',
    'Physical printer, paper feed, margins and print-driver behavior require owner hardware.',
    'Actual Windows display scaling at 100%, 125% and 150% requires owner display settings; renderer viewport checks do not certify OS DPI scaling.',
    'Core lock timeout/retry integrity is tested separately; Windows native event-loop responsiveness during an external database lock remains unverified by this harness.',
  ],
};
if (defaultTemplateOnly) {
  report.selection = 'DEFAULT_TEMPLATE_ONLY';
  report.dataProvenance =
    'Fresh disposable schema-17 profile initialized by the test CLI; GUI business setup and real native IPC synthetic masters. Settings default saved through W3C GUI, same explicit --synthetic-profile restarted, one fictional sale entered with W3C keyboard and saved/auto-printed with F9. Only window.print is intercepted in the owned native WebView2; production IPC and GUI logic are unchanged.';
  report.importedRecordsCoverage = {
    seed: 'NOT_RUN',
    financeChecks: 'NOT_RUN',
  };
  report.defaultTemplateCoverage = {
    physicalPrinter: 'NOT_RUN',
    pdf: 'NOT_RUN',
    printScope:
      'physical printer NOT_RUN; intercepted window.print() call in real native WebView2',
    observationMilliseconds: 1000,
  };
  report.limitations.push(
    'Only Settings default save, native restart and F9 are selected. Expensive 1/5/40-line scenarios, A4 assumptions, PDF output and broader financial/regression suites are SKIP; the single synthetic sale is checked for unexpected financial writes.',
  );
}
if (retiredIpcOnly) {
  report.dataProvenance =
    'Fresh isolated synthetic-only profile; native boot and retired legacy JSON import GUI/IPC absence only. No financial seed, legacy import, PDF, restart, backup or restore in this selection.';
  report.importedRecordsCoverage = {
    seed: 'NOT_RUN',
    financeChecks: 'NOT_RUN',
    archiveRestartBackupRestore: 'NOT_RUN',
    pdf: 'NOT_RUN',
    retiredImportIpcAbsence: 'NOT_RUN: pending live IPC probes',
    historicalFinanceEvidence:
      'Separate historical MigrationOnly PASS; not rerun or certified by this selection',
  };
  report.limitations.push(
    'Finance checks: NOT_RUN. Historical MigrationOnly financial PASS remains separate evidence; this selection verifies only native boot and retired import GUI/IPC absence.',
  );
}
export let session;
export let sessionOwned = false;
export let application;

export class DriverError extends Error {
  constructor(method, path, value, status) {
    super(
      `${method} ${path}: ${value?.error ?? status}: ${value?.message ?? JSON.stringify(value)}`,
    );
    this.driverError = value?.error;
  }
}
export class Blocked extends Error {}
export const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
export async function request(method, path, body) {
  let response;
  try {
    response = await fetch(`${endpoint}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(60_000),
    });
  } catch (error) {
    throw new Error(`${method} ${path}: ${error.message}`, { cause: error });
  }
  const json = await response.json();
  if (!response.ok || json.value?.error)
    throw new DriverError(method, path, json.value, response.status);
  return json.value;
}
export const command = (method, path, body) =>
  request(method, `/session/${session}${path}`, body);
export const execute = (fn, ...args) =>
  command('POST', '/execute/sync', {
    script: `return (${fn.toString()})(...arguments)`,
    args,
  });
export async function until(check, message, timeout = 15_000) {
  const deadline = Date.now() + timeout;
  let last;
  do {
    try {
      const result = await check();
      if (result) return result;
    } catch (error) {
      last = error;
    }
    await sleep(100);
  } while (Date.now() < deadline);
  throw new Error(`${message}${last ? ` (${last.message})` : ''}`);
}
export async function native(name, args = {}) {
  const result = await command('POST', '/execute/async', {
    script: `const done=arguments[arguments.length-1]; window.__TAURI_INTERNALS__.invoke(arguments[0],arguments[1]).then(value=>done({ok:true,value}),error=>done({ok:false,error:String(error)}));`,
    args: [name, args],
  });
  assert.equal(result.ok, true, `Native ${name}: ${result.error}`);
  return result.value;
}
export async function selectNativeFolder(
  buttonName,
  title,
  folder,
  evidenceName,
  workflow = 'backup',
) {
  assert.ok(
    application?.pid,
    'Native folder acceptance requires the owned GUI process',
  );
  const args = [
    '-NoProfile',
    '-File',
    resolve('tests/windows/folder-dialog.ps1'),
    '-OwnedProcessId',
    String(application.pid),
    '-DialogTitle',
    title,
    '-ScreenshotPath',
    resolve(output, `${evidenceName}.png`),
    ...(folder === null ? ['-Cancel'] : ['-FolderPath', folder]),
  ];
  const worker = spawn('pwsh', args, { stdio: ['ignore', 'pipe', 'pipe'] });
  let stdout = '';
  let stderr = '';
  worker.stdout.on('data', (data) => {
    stdout += data;
  });
  worker.stderr.on('data', (data) => {
    stderr += data;
  });
  const completed = new Promise((done, reject) => {
    const timer = setTimeout(() => {
      worker.kill();
      reject(new Error('Native folder UI Automation timed out'));
    }, 40_000);
    worker.on('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
    worker.on('exit', (code) => {
      clearTimeout(timer);
      if (code !== 0)
        reject(
          new Error(
            `Native folder dialog failed (${code}): ${stderr} ${stdout}`,
          ),
        );
      else {
        try {
          done(JSON.parse(stdout.trim().split(/\r?\n/).at(-1)));
        } catch (error) {
          reject(error);
        }
      }
    });
  });
  // Attach rejection handling before the WebDriver action opens an OS window.
  completed.catch(() => {});
  await click(await button(buttonName));
  let evidence;
  try {
    evidence = await completed;
  } catch (error) {
    const state = await execute(() => ({
      busy: document.querySelector('.backup-card')?.getAttribute('aria-busy'),
      error: document.querySelector('[role="alert"]')?.textContent,
      feedback: document.querySelector('.backup-feedback')?.textContent,
    }));
    throw new Error(
      `${error.message}; application state: ${JSON.stringify(state)}`,
      { cause: error },
    );
  }
  await until(
    () =>
      execute(
        (kind) =>
          kind === 'legacy'
            ? [...document.querySelectorAll('button')].some(
                (node) =>
                  node.textContent.trim() === 'Browse for legacy JSON' &&
                  !node.disabled,
              )
            : document
                .querySelector('.backup-card')
                ?.getAttribute('aria-busy') === 'false',
        workflow,
      ),
    'Folder picker did not release the backup workflow',
  );
  return evidence;
}

export async function validatedProfile(directory, imported) {
  assert.ok(
    isAbsolute(directory),
    'Acceptance profile must be an absolute path',
  );
  const metadata = await lstat(directory);
  assert.ok(
    metadata.isDirectory() && !metadata.isSymbolicLink(),
    'Acceptance profile must be an existing regular directory',
  );
  const markerName = imported
    ? 'xl-imported-profile.json'
    : 'xl-synthetic-profile.json';
  const markerPath = resolve(directory, markerName);
  const markerMetadata = await lstat(markerPath);
  assert.ok(
    markerMetadata.isFile() &&
      !markerMetadata.isSymbolicLink() &&
      markerMetadata.size <= 4096,
    'Acceptance requires a bounded regular profile marker',
  );
  const marker = JSON.parse(await readFile(markerPath, 'utf8'));
  assert.equal(marker.formatVersion, 1);
  assert.equal(
    marker.syntheticOnly,
    true,
    'Native acceptance must never open a business import',
  );
  const database = resolve(directory, 'xl-billing-test-profile.sqlite3');
  const databaseMetadata = await lstat(database);
  assert.ok(
    databaseMetadata.isFile() && !databaseMetadata.isSymbolicLink(),
    'Acceptance requires an existing regular synthetic SQLite file',
  );
  return database;
}

export async function start({
  profileDirectory = process.env.XL_WINDOWS_PROFILE_DIR,
  imported = false,
} = {}) {
  const expectedDatabase = profileDirectory
    ? await validatedProfile(profileDirectory, imported)
    : undefined;
  if (profileDirectory) {
    assert.equal(
      process.env.XL_EDGE_DRIVER_ATTACH,
      '1',
      'An explicit local profile requires a harness-owned app process',
    );
    assert.equal(
      process.env.XL_EDGE_DRIVER_DIRECT,
      '1',
      'An explicit local profile requires direct attachment to the owned app',
    );
    assert.equal(
      process.env.XL_WEBDRIVER_CAPABILITIES,
      undefined,
      'Explicit local profiles cannot use capability overrides',
    );
  } else {
    assert.equal(
      process.env.GITHUB_ACTIONS,
      'true',
      'Local acceptance requires XL_WINDOWS_PROFILE_DIR; the owner default profile must never be opened',
    );
  }
  if (process.env.XL_EDGE_DRIVER_ATTACH === '1') {
    await new Promise((done, reject) => {
      const probe = createServer();
      probe.once('error', () =>
        reject(
          new Error(
            'Loopback port 9222 is already in use; acceptance must not attach to an existing application',
          ),
        ),
      );
      probe.listen(9222, '127.0.0.1', () => probe.close(done));
    });
    application = spawn(
      resolve(process.env.TAURI_APPLICATION),
      profileDirectory
        ? [
            imported ? '--imported-profile' : '--synthetic-profile',
            profileDirectory,
          ]
        : [],
      {
        stdio: ['ignore', 'pipe', 'pipe'],
      },
    );
    application.stdout.on('data', (data) =>
      appendFileSync(resolve(output, 'native-stdout.log'), data),
    );
    application.stderr.on('data', (data) =>
      appendFileSync(resolve(output, 'native-stderr.log'), data),
    );
    const firstStart = report.firstWebViewStartMs === undefined;
    const elapsed = await waitForOwnedWebView(application, {
      timeoutMs: firstStart ? FIRST_START_TIMEOUT_MS : LATER_START_TIMEOUT_MS,
    });
    if (firstStart) {
      report.firstWebViewStartMs = elapsed;
      console.log(
        `Native acceptance: the first WebView2 start took ${(elapsed / 1000).toFixed(1)} seconds.`,
      );
    }
  }
  const capabilities = {
    ...(process.env.XL_EDGE_DRIVER_DIRECT === '1'
      ? {
          browserName: 'webview2',
          'ms:edgeOptions':
            process.env.XL_EDGE_DRIVER_ATTACH === '1'
              ? { debuggerAddress: '127.0.0.1:9222' }
              : { binary: resolve(process.env.TAURI_APPLICATION) },
        }
      : {
          'tauri:options': {
            application: resolve(process.env.TAURI_APPLICATION),
          },
        }),
    ...(process.env.XL_WEBDRIVER_CAPABILITIES
      ? JSON.parse(process.env.XL_WEBDRIVER_CAPABILITIES)
      : {}),
  };
  const value = await request('POST', '/session', {
    capabilities: { alwaysMatch: capabilities },
  });
  session = value.sessionId;
  sessionOwned = !expectedDatabase;
  report.environment.capabilities ??= value.capabilities;
  await command('POST', '/timeouts', {
    implicit: 0,
    pageLoad: 30_000,
    script: 45_000,
  });
  // Each owned restart begins with the native default size, whose CSS viewport
  // depends on this machine's display scaling. Restore the explicit acceptance
  // viewport before interacting, just as the layout scenarios do.
  const initialViewport = await execute(() => ({
    width: innerWidth,
    height: innerHeight,
    devicePixelRatio,
  }));
  await command('POST', '/window/rect', { width: 1366, height: 768 });
  await until(
    () =>
      execute(
        () =>
          Math.abs(innerWidth - 1366) <= 1 && Math.abs(innerHeight - 768) <= 1,
      ),
    'Owned WebView2 did not reach the explicit acceptance viewport',
  );
  // Maximize only harness-owned synthetic backup/imported-record scenarios;
  // never change the installed owner's window or measured layout runs.
  if (
    process.env.XL_NATIVE_WORKSPACE_TOOLS_ONLY === '1' ||
    process.env.XL_NATIVE_PHASE1C_ONLY === '1' ||
    process.env.XL_NATIVE_MIGRATION_ONLY === '1' ||
    (retiredIpcOnly && application?.pid)
  ) {
    await command('POST', '/window/maximize', {});
    report.environment.workspaceWindowMaximized = true;
    report.environment.workspaceMaximizedViewport = await execute(() => ({
      width: innerWidth,
      height: innerHeight,
      devicePixelRatio,
    }));
  }
  await until(
    () => execute(() => !!window.__TAURI_INTERNALS__?.invoke),
    'Actual Tauri IPC was not exposed',
  );
  await until(
    () =>
      execute(
        () => !document.body.textContent.includes('Opening your workspace…'),
      ),
    'Native application did not finish bootstrapping',
  );
  report.environment.userAgent ??= await execute(() => navigator.userAgent);
  report.environment.location ??= await execute(() => location.href);
  assert.ok(
    !report.environment.location.startsWith('http://127.0.0.1'),
    'Acceptance must run the embedded desktop build, not a dev/test server',
  );
  const bridge = await execute(
    () =>
      typeof window.__XL_TEST_API__ !== 'undefined' || location.port === '1420',
  );
  assert.equal(
    bridge,
    false,
    'A browser/test bridge cannot count as native acceptance',
  );
  if (expectedDatabase) {
    const health = await native('health');
    assert.equal(
      resolve(health.databasePath).toLowerCase(),
      expectedDatabase.toLowerCase(),
      'Native application opened a different profile; stop before fixture creation',
    );
    sessionOwned = true;
    report.environment.profileLaunches ??= [];
    report.environment.profileLaunches.push({
      directory: profileDirectory,
      database: health.databasePath,
      imported,
      syntheticOnly: true,
      initialViewport,
    });
  }
}
export async function stop() {
  let closeError;
  let keepDraftRequested = false;
  if (
    session &&
    sessionOwned &&
    application?.exitCode === null &&
    application.signalCode === null
  ) {
    try {
      try {
        await native('plugin:window|close', { label: 'main' });
      } catch (error) {
        if (
          !['no such window', 'invalid session id', 'disconnected'].some(
            (text) => error.message.includes(text),
          )
        )
          throw error;
      }
      await until(
        async () => {
          if (application.exitCode !== null || application.signalCode !== null)
            return true;
          // One confirmation starts an asynchronous native close. Re-querying
          // the button can race the destroyed WebView before the process exits.
          if (keepDraftRequested) return false;
          const keep = await execute(() =>
            [...document.querySelectorAll('button')].some(
              (node) => node.textContent.trim() === 'Keep draft & close',
            ),
          );
          if (keep) {
            keepDraftRequested = true;
            await click(await button('Keep draft & close'));
          }
          return (
            application.exitCode !== null || application.signalCode !== null
          );
        },
        'Owned native application did not close normally',
        15_000,
      );
      assert.equal(
        application.exitCode,
        0,
        'Owned native application must close with exit code zero',
      );
      assert.equal(
        application.signalCode,
        null,
        'Owned native application must close without termination',
      );
    } catch (error) {
      // Cleanup may terminate only this harness-owned process. Such a cleanup
      // cannot count as normal-close acceptance or silently pass the run.
      closeError = error;
    }
  }
  if (session && sessionOwned) {
    try {
      await command('DELETE', '');
    } catch (error) {
      report.sessionCleanup ??= [];
      report.sessionCleanup.push(error.message);
    }
  }
  session = undefined;
  sessionOwned = false;
  if (application) {
    if (application.exitCode === null) application.kill();
    await until(
      () => application.exitCode !== null || application.signalCode !== null,
      'Owned native test process did not stop',
      5000,
    );
    await until(
      () =>
        new Promise((done) => {
          const probe = createServer();
          probe.once('error', () => done(false));
          probe.listen(9222, '127.0.0.1', () => probe.close(() => done(true)));
        }),
      'Owned WebView2 debug port did not become available after native exit',
      15_000,
    );
    application = undefined;
  }
  if (closeError) throw closeError;
}
export async function keepDraftAndWaitForCleanExit(scenario) {
  if (!application)
    throw new Blocked(
      'Normal-close acceptance requires XL_EDGE_DRIVER_ATTACH=1 so the harness owns and observes the native application process',
    );
  const owned = application;
  assert.equal(owned.exitCode, null, 'Native process exited before close');
  assert.equal(owned.signalCode, null, 'Native process was already terminated');
  const evidence = {
    scenario,
    pid: owned.pid,
    requestedAt: new Date().toISOString(),
    exitedAt: null,
    exitCode: null,
    signalCode: null,
    observedBeforeSessionCleanup: false,
    status: 'PENDING',
  };
  report.normalCloseExits ??= [];
  report.normalCloseExits.push(evidence);
  const exited = (code, signal) => {
    evidence.exitedAt = new Date().toISOString();
    evidence.exitCode = code;
    evidence.signalCode = signal;
  };
  owned.once('exit', exited);
  try {
    try {
      await click(await button('Keep draft & close'));
    } catch (error) {
      if (
        !['no such window', 'invalid session id', 'disconnected'].some((text) =>
          error.message.includes(text),
        )
      )
        throw error;
      evidence.driverDisconnectedDuringClose = error.message;
    }
    // DELETE session and application.kill() may both terminate an application.
    // Observe its own exit first so cleanup cannot make this assertion pass.
    await until(
      () => evidence.exitedAt !== null,
      'Keep draft & close did not exit the owned native process before cleanup',
      15_000,
    );
    assert.equal(evidence.exitCode, 0, 'Normal native close must exit cleanly');
    assert.equal(
      evidence.signalCode,
      null,
      'Normal close must not kill the app',
    );
    evidence.observedBeforeSessionCleanup = true;
    evidence.status = 'PASS';
    return evidence;
  } catch (error) {
    evidence.status = 'FAIL';
    evidence.error = error.message;
    throw error;
  } finally {
    owned.removeListener('exit', exited);
    await persistReport();
  }
}
export async function field(label) {
  return until(
    () =>
      execute((name) => {
        const direct = [
          ...document.querySelectorAll('input,select,textarea'),
        ].find((node) => node.getAttribute('aria-label') === name);
        if (direct) return direct;
        const parent = [...document.querySelectorAll('label')].find(
          (node) =>
            node.querySelector('span')?.textContent === name ||
            // A required field has its name in an inner span, before the star.
            node.querySelector('span > span')?.textContent === name ||
            [...node.childNodes]
              .filter((child) => child.nodeType === Node.TEXT_NODE)
              .map((child) => child.textContent)
              .join('')
              .trim() === name,
        );
        return (
          parent?.control ??
          parent?.querySelector('input,select,textarea') ??
          null
        );
      }, label),
    `Missing field ${label}`,
  );
}
// Page links in the sidebar (Main navigation). New Sale and Edit Invoice open
// in Focus Mode without the sidebar, so these first press Show navigation.
const sidebarPages = new Set([
  'Home',
  'Sale',
  'Payment-In',
  'Parties',
  'Items',
  'Opening stock',
  'Stock Count',
  'Item costs',
  'Reports',
  'Settings',
  'Pending Payments',
  'Opening receivables',
  'New Purchase',
  'Purchases',
  'Payment-Out',
  'Old Import Records',
  'Recycle Bin',
]);
async function showNavigation() {
  const show = await execute(
    () =>
      [...document.querySelectorAll('button')].find(
        (node) =>
          node.getClientRects().length > 0 &&
          !node.closest('[hidden]') &&
          node.textContent.trim() === 'Show navigation',
      ) ?? null,
  );
  if (show) await click(show);
}
// Only one sidebar group is open at a time (#184). When the sidebar is on
// screen and the group of the page is closed, press its header, as a user
// does, and wait until the groups stop moving.
async function openSidebarGroup(name) {
  const header = await execute((text) => {
    const nav = document.querySelector('nav[aria-label="Main navigation"]');
    if (!nav?.getClientRects().length) return null;
    const label = [...nav.querySelectorAll('.nav-label')].find(
      (node) => node.textContent.trim() === text,
    );
    return (
      label
        ?.closest('.sidebar-collapsible')
        ?.querySelector('.sidebar-group-toggle[aria-expanded="false"]') ?? null
    );
  }, name);
  if (!header) return;
  await click(header);
  await until(
    () => execute(() => !document.querySelector('nav[data-moving]')),
    `Sidebar group of ${name} did not open`,
  );
}
export async function button(name) {
  const sidebarOnly = sidebarPages.has(name);
  const newSaleLink = name === 'New Sale' || name === '+ New Sale';
  return until(async () => {
    // After a reload the app can open New Sale in Focus Mode a moment
    // later, so look for Show navigation on every try, not only once.
    if (sidebarOnly) await showNavigation();
    if (sidebarOnly || newSaleLink)
      await openSidebarGroup(newSaleLink ? 'New Sale' : name);
    return execute(
      (text, inSidebar) =>
        [...document.querySelectorAll('button')].find((node) => {
          if (!node.getClientRects().length || node.closest('[hidden]'))
            return false;
          if (inSidebar && !node.closest('nav[aria-label="Main navigation"]'))
            return false;
          const accessibleName = node.getAttribute('aria-label');
          if (accessibleName === text) return true;
          if (
            text === '+ New Sale' &&
            node.closest('nav') &&
            accessibleName === 'New Sale'
          )
            return true;
          const label = node.cloneNode(true);
          label
            .querySelectorAll('[aria-hidden="true"], kbd')
            .forEach((decoration) => decoration.remove());
          const name = label.textContent.trim();
          return (
            name === text ||
            (text === '+ New Sale' &&
              name === 'New Sale' &&
              node.closest('nav') !== null)
          );
        }) ?? null,
      name,
      sidebarOnly,
    );
  }, `Missing button ${name}`);
}
export async function click(element) {
  await command('POST', `/element/${element[elementKey]}/click`, {});
}
export async function active() {
  return command('GET', '/element/active');
}
export async function expectActive(label) {
  try {
    await until(async () => {
      const expected = await field(label);
      return (await active())[elementKey] === expected[elementKey];
    }, `Keyboard focus did not reach ${label}`);
  } catch (error) {
    let focused;
    try {
      focused = await execute(() => ({
        activeTag: document.activeElement?.tagName,
        activeLabel: document.activeElement?.getAttribute('aria-label'),
        activePlaceholder: document.activeElement?.getAttribute('placeholder'),
        activeValue: document.activeElement?.value,
        activeText: document.activeElement?.textContent?.trim().slice(0, 100),
        activeHtml: document.activeElement?.outerHTML?.slice(0, 250),
        dueDatePresent: !![...document.querySelectorAll('input')].find(
          (input) => input.closest('label')?.textContent?.includes('Due date'),
        ),
        editorPresent: !!document.querySelector('input[aria-label="Party"]'),
        selectedParty: document.querySelector('input[aria-label="Party"]')
          ?.value,
      }));
    } catch (diagnosticError) {
      focused = { diagnosticError: String(diagnosticError) };
    }
    throw new Error(
      `Keyboard focus did not reach ${label}: ${JSON.stringify(focused)}`,
      { cause: error },
    );
  }
  const state = await execute(() => {
    const node = document.activeElement;
    const rect = node.getBoundingClientRect();
    return {
      label: node.getAttribute('aria-label'),
      left: rect.left,
      top: rect.top,
      right: rect.right,
      bottom: rect.bottom,
      width: innerWidth,
      height: innerHeight,
    };
  });
  assert.ok(
    state.left >= 0 &&
      state.top >= 0 &&
      state.right <= state.width + 1 &&
      state.bottom <= state.height + 1,
    `Focused ${label} is off screen: ${JSON.stringify(state)}`,
  );
}
export async function press(name, modifier) {
  const value = key[name] ?? name;
  const actions = [
    ...(modifier ? [{ type: 'keyDown', value: key[modifier] }] : []),
    { type: 'keyDown', value },
    { type: 'keyUp', value },
    ...(modifier ? [{ type: 'keyUp', value: key[modifier] }] : []),
  ];
  await command('POST', '/actions', {
    actions: [{ type: 'key', id: 'invoice-keyboard', actions }],
  });
}
export async function type(text) {
  if (!text) return;
  const element = await active();
  await command('POST', `/element/${element[elementKey]}/value`, {
    text,
    value: [...text],
  });
}
export async function replace(text) {
  await press('a', 'Control');
  await type(text);
  if (!text) await press('\uE003');
}
export async function fill(label, value) {
  const element = await field(label);
  // WebDriver's implicit nearest-edge scroll can place lower summary fields
  // behind the fixed action bar. Scroll as an owner would before the real
  // pointer click; values still use W3C keyboard events, never DOM assignment.
  await execute((node) => {
    node.scrollIntoView({ block: 'center', inline: 'nearest' });
  }, element);
  await click(element);
  await replace(value);
}
export async function choose(label, value) {
  const select = await field(label);
  const option = await execute(
    (element, expected) =>
      [...element.options].find((row) => row.value === expected),
    select,
    value,
  );
  assert.ok(option, `Missing option ${label}=${value}`);
  await click(option);
}
/** Payment-In: searches the party by name and picks it from the list. */
export async function chooseParty(name) {
  await fill('Party', name);
  const option = await until(
    () =>
      execute(
        (target) =>
          [...document.querySelectorAll('[role="option"]')].find(
            (node) => node.querySelector('span')?.textContent === target,
          ),
        name,
      ),
    `Party ${name} is not in the list`,
  );
  await click(option);
}
export async function screenshot(name) {
  const data = await command('GET', '/screenshot');
  await writeFile(resolve(output, `${name}.png`), Buffer.from(data, 'base64'));
}
export async function check(name, action) {
  if (
    defaultTemplateOnly &&
    !name.startsWith('Windows desktop GUI and native IPC boot') &&
    !name.startsWith('Default A5 template:')
  ) {
    report.checks.push({
      name,
      status: 'SKIP',
      reason:
        'Focused default-template save/restart/F9; other scenarios and A4/PDF assumptions NOT_RUN',
    });
    return true;
  }
  if (
    retiredIpcOnly &&
    !name.startsWith('Windows desktop GUI and native IPC boot') &&
    !name.startsWith('Retired legacy JSON import IPC is absent')
  ) {
    report.checks.push({
      name,
      status: 'SKIP',
      reason: 'Focused retired IPC verification; finance checks NOT_RUN',
    });
    return true;
  }
  if (
    process.env.XL_NATIVE_PRINT_FINAL_ONLY === '1' &&
    process.env.XL_NATIVE_A5_LONG_ONLY !== '1' &&
    process.env.XL_NATIVE_PRINT_CASE_MATCH &&
    name.startsWith('Final print:') &&
    !name.includes(process.env.XL_NATIVE_PRINT_CASE_MATCH)
  ) {
    report.checks.push({
      name,
      status: 'SKIP',
      reason: 'Focused final print case; other cases retain previous evidence',
    });
    return true;
  }
  if (
    process.env.XL_NATIVE_PRINT_FINAL_ONLY === '1' &&
    !name.startsWith('Windows desktop GUI and native IPC boot') &&
    !name.startsWith('Final print:')
  ) {
    report.checks.push({
      name,
      status: 'SKIP',
      reason: 'Focused final printing acceptance',
    });
    return true;
  }
  if (
    process.env.XL_NATIVE_MASTER_EDITING_ONLY === '1' &&
    !name.startsWith('Windows desktop GUI and native IPC boot') &&
    !name.startsWith('Native master editing:')
  ) {
    report.checks.push({
      name,
      status: 'SKIP',
      reason: 'Focused master editing acceptance',
    });
    return true;
  }
  if (
    process.env.XL_NATIVE_ENTRY_HISTORY_ONLY === '1' &&
    !name.startsWith('Windows desktop GUI and native IPC boot') &&
    !name.startsWith('Native Party invoice and Item rate history')
  ) {
    report.checks.push({
      name,
      status: 'SKIP',
      reason: 'Focused entry history acceptance',
    });
    return true;
  }
  if (
    process.env.XL_NATIVE_PHASE1C_ONLY === '1' &&
    !name.startsWith('Windows desktop GUI and native IPC boot') &&
    !name.startsWith('Phase 1C native verified online backup')
  ) {
    report.checks.push({
      name,
      status: 'SKIP',
      reason: 'Focused native schema-17 Phase 1C backup/restore acceptance',
    });
    return true;
  }
  if (
    process.env.XL_NATIVE_WORKSPACE_TOOLS_ONLY === '1' &&
    !name.startsWith('Windows desktop GUI and native IPC boot') &&
    !name.startsWith('Customer backup and manual opening:')
  ) {
    report.checks.push({
      name,
      status: 'SKIP',
      reason: 'Focused backup and manual opening rerun',
    });
    return true;
  }
  if (
    process.env.XL_NATIVE_KEYBOARD_SAVE_ONLY === '1' &&
    !name.startsWith('Windows desktop GUI and native IPC boot') &&
    !name.startsWith('Keyboard-only ') &&
    !name.startsWith('Saved invoices survive full native application restart')
  ) {
    report.checks.push({
      name,
      status: 'SKIP',
      reason:
        'Focused native keyboard save, repeated F8 and restart verification',
    });
    return true;
  }
  if (
    process.env.XL_NATIVE_INVOICE_LAYOUT_ONLY === '1' &&
    !name.startsWith('Windows desktop GUI and native IPC boot') &&
    !name.startsWith('Native 1/6/8/15/40-row page scrolling')
  ) {
    report.checks.push({
      name,
      status: 'SKIP',
      reason: 'Focused invoice layout rerun',
    });
    return true;
  }
  if (
    process.env.XL_NATIVE_MIGRATION_ONLY === '1' &&
    name !==
      'Windows desktop GUI and native IPC boot with a fresh synthetic-only profile' &&
    !name.startsWith('Native supported imported records,')
  ) {
    report.checks.push({
      name,
      status: 'SKIP',
      reason:
        'Focused supported imported-records acceptance; test-only fixture seeding',
    });
    // Keep dependent control flow moving without claiming that a skipped check
    // passed. Visited checks are recorded as SKIP in the evidence report.
    return true;
  }
  const started = Date.now();
  try {
    const details = await action();
    report.checks.push({
      name,
      status: 'PASS',
      milliseconds: Date.now() - started,
      ...(details === undefined ? {} : { details }),
    });
    console.log(`PASS ${name}`);
    return true;
  } catch (error) {
    const status = error instanceof Blocked ? 'BLOCKED' : 'FAIL';
    report.checks.push({
      name,
      status,
      milliseconds: Date.now() - started,
      error: error.stack ?? String(error),
    });
    console.error(`${status} ${name}: ${error.message}`);
    console.error(error.stack ?? String(error));
    if (session) {
      try {
        await screenshot(`failure-${report.checks.length}`);
      } catch {
        /* Preserve original failure. */
      }
    }
    return false;
  } finally {
    await persistReport();
  }
}
export async function persistReport() {
  await writeFile(
    resolve(output, 'results.json'),
    `${JSON.stringify(report, null, 2)}\n`,
  );
}
export async function newSale() {
  const target = await button('+ New Sale');
  const inSidebar = await execute(
    (node) => !!node.closest('nav[aria-label="Main navigation"]'),
    target,
  );
  if (inSidebar) {
    // Registers such as Payment-In receipt history hold many Tab stops, so
    // reach the sidebar the way a keyboard user does: Ctrl+K moves focus to
    // "Open anything", and ArrowDown walks the sidebar links to New Sale.
    await press('k', 'Control');
    await until(
      () =>
        execute(
          () =>
            document.activeElement?.getAttribute('aria-label') ===
            'Open anything',
        ),
      'Ctrl+K did not focus Open anything',
    );
    if (await execute(() => document.activeElement.value !== ''))
      await press('Escape');
    for (let attempt = 0; attempt < 20; attempt += 1) {
      await press('ArrowDown');
      if ((await active())[elementKey] === target[elementKey]) break;
    }
  } else {
    for (let attempt = 0; attempt < 20; attempt += 1) {
      if ((await active())[elementKey] === target[elementKey]) break;
      await press('Tab');
    }
  }
  assert.equal(
    (await active())[elementKey],
    target[elementKey],
    'New Sale must be reachable through normal keyboard focus order',
  );
  await press('Enter');
  await until(
    () => execute(() => !!document.querySelector('input[aria-label="Party"]')),
    'New Sale editor unavailable',
  );
  await press('F2');
  await expectActive('Party');
}
export async function enterLines(count, printOnly = false) {
  const started = Date.now();
  await press('F2');
  await expectActive('Party');
  await type(partyInput.name);
  await press('Enter');
  if (!printOnly) {
    // Reverse navigation must not accept the first suggestion for a partial query.
    await expectActive('Item 1');
    await type('Synthetic Item 0');
    // Once earlier invoices exist, the live Party history inserts legitimate
    // keyboard stops (invoice links and scrollable history snapshots) before
    // Item 1. Traverse only that history until reaching the preceding date.
    let backwardSteps = 0;
    let reachedDueDate = false;
    while (backwardSteps < 15 && !reachedDueDate) {
      await press('Tab', 'Shift');
      backwardSteps += 1;
      const focus = await execute(() => {
        const current = document.activeElement;
        const dueDate = [...document.querySelectorAll('label')]
          .find(
            (node) =>
              node.querySelector('span')?.textContent === 'Due date (optional)',
          )
          ?.querySelector('input');
        return {
          dueDate: current === dueDate,
          inPartyHistory: !!current?.closest('.party-history'),
          label: current?.getAttribute('aria-label'),
          text: current?.textContent?.trim().slice(0, 90),
        };
      });
      reachedDueDate = focus.dueDate;
      assert.ok(
        reachedDueDate || focus.inPartyHistory,
        `Unexpected backward keyboard focus between Item and Due date: ${JSON.stringify(focus)}`,
      );
    }
    assert.ok(
      reachedDueDate,
      'Backward Tab did not reach Due date in 15 steps',
    );
    await expectActive('Due date (optional)');
    for (let tab = 0; tab < backwardSteps; tab++) await press('Tab');
    await expectActive('Item 1');
  }
  for (let index = 0; index < count; index += 1) {
    const row = fixtures[index];
    await expectActive(`Item ${index + 1}`);
    await type(row.name);
    await press('Enter');
    await expectActive(`Packs ${index + 1}`);
    await type(row.packs);
    await press('Tab');
    await expectActive(`Qty ${index + 1}`);
    await replace(row.qty);
    await press('Tab');
    await expectActive(`Rate ${index + 1}`);
    await replace(row.rate);
    await until(
      () =>
        execute(
          (n, expected) =>
            document.querySelector(`[aria-label="Final Qty ${n}"]`)
              ?.textContent === expected,
          index + 1,
          row.finalQty,
        ),
      `Final Qty ${index + 1} disagrees with Packs × Qty`,
    );
    if (index + 1 < count) await press('Enter');
  }
  // Rate -> Remove row -> Add row -> discount kind -> discount -> received.
  for (let tab = 0; tab < 5; tab += 1) await press('Tab');
  await expectActive('Received now (₹)');
  await replace('50.00');
  return Date.now() - started;
}
export async function layout(count, width, height, columns = '') {
  await command('POST', '/window/rect', { width, height });
  await sleep(150);
  const metrics = await execute(() => {
    const box = (selector) => {
      const r = document.querySelector(selector).getBoundingClientRect();
      return { top: r.top, bottom: r.bottom, left: r.left, right: r.right };
    };
    return {
      viewport: { width: innerWidth, height: innerHeight, devicePixelRatio },
      documentWidth: document.documentElement.scrollWidth,
      overflowingUnits: [...document.querySelectorAll('.unit-cell')].filter(
        (cell) => {
          const range = document.createRange();
          range.selectNodeContents(cell);
          const text = range.getBoundingClientRect();
          const bounds = cell.getBoundingClientRect();
          return text.left < bounds.left - 1 || text.right > bounds.right + 1;
        },
      ).length,
      summary: box('.summary'),
      footer: box('footer.invoice-actions'),
      total: box('[data-testid="grand-total"]'),
      balance: box('[data-testid="balance-due"]'),
      lineScroll: {
        right: document
          .querySelector('.line-table-wrap')
          .getBoundingClientRect().right,
        bottom: document
          .querySelector('.line-table-wrap')
          .getBoundingClientRect().bottom,
        height: document.querySelector('.line-table-wrap').clientHeight,
        scrollHeight: document.querySelector('.line-table-wrap').scrollHeight,
      },
    };
  });
  assert.ok(
    metrics.documentWidth <= metrics.viewport.width + 1,
    `Unexpected horizontal page overflow: ${JSON.stringify(metrics)}`,
  );
  assert.equal(
    metrics.overflowingUnits,
    0,
    'Unit text must not overlap quantity, rate or amount',
  );
  assert.ok(
    metrics.footer.top >= 0 &&
      metrics.footer.bottom <= metrics.viewport.height + 1,
    `Save controls are clipped: ${JSON.stringify(metrics)}`,
  );
  if (metrics.viewport.width > 1150) {
    assert.ok(
      metrics.summary.left >= metrics.lineScroll.right - 1 &&
        metrics.summary.top < metrics.lineScroll.bottom,
      `Summary must be wholly to the right of and vertically beside the full item grid: ${JSON.stringify(metrics)}`,
    );
  } else {
    assert.ok(
      metrics.summary.bottom <= metrics.footer.top + 1 &&
        metrics.footer.top - metrics.summary.top < 100,
      `Summary must be a strip right above the Save bar on narrow screens: ${JSON.stringify(metrics)}`,
    );
  }
  assert.ok(
    metrics.summary.right <= metrics.viewport.width + 1,
    `Summary must fit within the viewport: ${JSON.stringify(metrics)}`,
  );
  assert.ok(
    metrics.lineScroll.scrollHeight <= metrics.lineScroll.height + 1,
    `The item list must grow with its rows: ${JSON.stringify(metrics)}`,
  );
  await screenshot(
    `entry-${columns ? `${columns}-` : ''}${count}-${width}x${height}`,
  );
  return metrics;
}
export async function pdf(
  invoice,
  paper,
  evidenceLabel,
  { fixedA5 = true } = {},
) {
  if (fixedA5) {
    // The current A5-only renderer has no Paper size selector.
    assert.equal(paper, 'A5');
  } else {
    const select = await field('Paper size');
    await click(select);
    // W3C Home (E011) selects the first option, A5; End (E010) selects A4.
    await press(paper === 'A5' ? '\uE011' : '\uE010');
    await press('Enter');
  }
  await until(
    () =>
      execute(
        (p) =>
          document
            .querySelector('[data-testid="invoice-print"]')
            ?.classList.contains(`paper-${p.toLowerCase()}`),
        paper,
      ),
    `Paper selector did not select ${paper}`,
  );
  const preview = await execute(
    (fixedA5) => ({
      text: document.querySelector('[data-testid="invoice-print"]').textContent,
      rows: document.querySelectorAll('.print-table tbody tr').length,
      css: fixedA5
        ? null // Actual A5 PDF geometry is verified independently.
        : [...document.querySelectorAll('style')]
            .map((node) => node.textContent)
            .join('\n'),
      documentWidth: document.querySelector('[data-testid="invoice-print"]')
        .clientWidth,
      tableWidth: document.querySelector('.print-table').getBoundingClientRect()
        .width,
    }),
    fixedA5,
  );
  assert.equal(preview.rows, invoice.lines.length);
  assert.ok(preview.text.includes(invoice.invoiceNumber));
  if (!fixedA5) assert.ok(preview.css.includes(`size: ${paper} portrait`));
  assert.ok(
    preview.tableWidth <= preview.documentWidth + 1,
    `Print table overflows ${paper} preview: ${JSON.stringify(preview)}`,
  );
  for (const row of invoice.lines)
    assert.ok(preview.text.includes(row.itemName));
  await screenshot(`preview-${evidenceLabel ?? invoice.lines.length}-${paper}`);
  const path = resolve(
    output,
    `windows-native-${evidenceLabel ?? `${invoice.lines.length}-lines`}-${paper}.pdf`,
  );
  const attempts = [];
  let bytes;
  let route;
  // Final printing acceptance explicitly exercises the existing test-support
  // WebView2 API first. Other acceptance modes retain their original probes.
  if (
    process.env.XL_NATIVE_PRINT_FINAL_ONLY === '1' &&
    process.env.XL_ACCEPTANCE_NATIVE_PDF === '1'
  ) {
    try {
      const nativePath = await native('acceptance_print_to_pdf', {
        fileName: `invoice-${evidenceLabel ?? `${invoice.lines.length}-lines`}-${paper.toLowerCase()}-${process.pid}-${Date.now()}.pdf`,
        paper,
      });
      bytes = await readFile(nativePath);
      route =
        'Native Windows ICoreWebView2 PrintToPdf from the same Tauri WebView';
    } catch (error) {
      attempts.push({
        route: 'Native acceptance_print_to_pdf first',
        error: error.message,
      });
    }
  }
  if (!bytes)
    try {
      const data = await command('POST', '/print', {
        orientation: 'portrait',
        background: true,
        page:
          paper === 'A4'
            ? { width: 21, height: 29.7 }
            : { width: 14.8, height: 21 },
        margin: { top: 1, bottom: 1, left: 1, right: 1 },
        shrinkToFit: true,
      });
      bytes = Buffer.from(data, 'base64');
      route = 'W3C Print Page on Windows WebView2';
    } catch (error) {
      attempts.push({ route: 'W3C /print', error: error.message });
    }
  if (!bytes) {
    try {
      const result = await command('POST', '/ms/cdp/execute', {
        cmd: 'Page.printToPDF',
        params: {
          printBackground: true,
          preferCSSPageSize: true,
          displayHeaderFooter: false,
          paperWidth: paper === 'A4' ? 210 / 25.4 : 148 / 25.4,
          paperHeight: paper === 'A4' ? 297 / 25.4 : 210 / 25.4,
        },
      });
      bytes = Buffer.from(result.data, 'base64');
      route = 'CDP Page.printToPDF on the same Windows WebView2 session';
    } catch (error) {
      attempts.push({
        route: 'WebView2 CDP Page.printToPDF',
        error: error.message,
      });
    }
  }
  if (!bytes && process.env.XL_ACCEPTANCE_NATIVE_PDF === '1') {
    try {
      const nativePath = await native('acceptance_print_to_pdf', {
        fileName: `invoice-${evidenceLabel ?? `${invoice.lines.length}-lines`}-${paper.toLowerCase()}${process.env.XL_NATIVE_PRINT_FINAL_ONLY === '1' ? `-${process.pid}-${Date.now()}` : ''}.pdf`,
        paper,
      });
      bytes = await until(
        async () => {
          try {
            const data = await readFile(nativePath);
            return data.length > 1000 ? data : false;
          } catch {
            return false;
          }
        },
        'WebView2 native PrintToPdf did not create a PDF',
        30_000,
      );
      route =
        'Native Windows ICoreWebView2 PrintToPdf from the same Tauri WebView';
    } catch (error) {
      attempts.push({
        route: 'Native acceptance_print_to_pdf',
        error: error.message,
      });
    }
  }
  if (!bytes)
    throw new Blocked(
      `This WebView2/driver cannot export the current GUI print view. ${JSON.stringify(attempts)}`,
    );
  assert.equal(bytes.subarray(0, 5).toString(), '%PDF-');
  assert.ok(bytes.length > 1000);
  await writeFile(path, bytes);
  const metadata = {
    invoiceNumber: invoice.invoiceNumber,
    lineCount: invoice.lines.length,
    paper,
    route,
    path,
    bytes: bytes.length,
    expected: {
      totalPaise: invoice.totalPaise,
      receivedPaise: invoice.receivedPaise,
      balancePaise: invoice.balancePaise,
      itemNames: invoice.lines.map((line) => line.itemName),
    },
    attempts,
  };
  await writeFile(
    path.replace(/\.pdf$/, '.json'),
    `${JSON.stringify(metadata, null, 2)}\n`,
  );
  return metadata;
}
