import { entryHistoryAcceptance } from './entry-history-acceptance.mjs';
import { masterEditingAcceptance } from './master-editing-acceptance.mjs';
import { cleanupAfterScenario } from './native-layout-cleanup.mjs';
import { printFinalAcceptance } from './print-final-acceptance.mjs';
import { withMigrationBridge } from './native-migration-bridge.mjs';
/** Actual Windows Tauri/WebView2 acceptance. Test CLI seeds historical fixtures only; no browser bridge or direct SQL. */
import assert from 'node:assert/strict';
import { workspaceToolsAcceptance } from './workspace-tools-acceptance.mjs';
import {
  lstat,
  mkdir,
  readFile,
  readdir,
  realpath,
  writeFile,
} from 'node:fs/promises';
import { dirname, isAbsolute, resolve } from 'node:path';
import { platform, release } from 'node:os';
import { execFileSync, spawn } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createServer } from 'node:net';
import { waitForOwnedWebView } from './native-webview-startup.mjs';
import { modalDismissedWithRestoredFocus } from './native-modal-focus.mjs';
import { buildLegacySyntheticBackup } from '../fixtures/legacy-synthetic.ts';
import { defaultPrintOptions } from '../../apps/desktop/src/features/invoices/printOptions.ts';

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

const retiredIpcOnly = process.env.XL_NATIVE_RETIRED_IPC_ONLY === '1';
const defaultTemplateOnly = process.env.XL_NATIVE_DEFAULT_TEMPLATE_ONLY === '1';
const output = resolve(
  process.env.XL_WINDOWS_EVIDENCE ?? 'artifacts/windows-acceptance',
);
const endpoint = (
  process.env.TAURI_WEBDRIVER_URL ?? 'http://127.0.0.1:4444'
).replace(/\/$/, '');
const elementKey = 'element-6066-11e4-a52e-4f735466cecf';
const key = {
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
const business = {
  name: 'Windows QA Wholesale — Synthetic',
  address: '42 Fictional Market, Sample City',
  phone: '0000000000',
};
const partyInput = {
  name: 'Windows QA Trading — Synthetic',
  address: '17 Fictional Road, Sample City',
  phone: '0000000001',
};
const patterns = [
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
const fixtures = Array.from({ length: 40 }, (_, index) => ({
  ...patterns[index % 5],
  name: `Synthetic Item ${String(index + 1).padStart(2, '0')}`,
  ...(index === 39 ? { unit: 'W'.repeat(30) } : {}),
}));
const report = {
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
    backupManifestSchemaVersion: 11,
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
    'Fresh disposable schema-11 profile initialized by the test CLI; GUI business setup and real native IPC synthetic masters. Settings default saved through W3C GUI, same explicit --synthetic-profile restarted, one fictional sale entered with W3C keyboard and saved/auto-printed with F9. Only window.print is intercepted in the owned native WebView2; production IPC and GUI logic are unchanged.';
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
let session;
let sessionOwned = false;
let application;

class DriverError extends Error {
  constructor(method, path, value, status) {
    super(
      `${method} ${path}: ${value?.error ?? status}: ${value?.message ?? JSON.stringify(value)}`,
    );
    this.driverError = value?.error;
  }
}
class Blocked extends Error {}
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
async function request(method, path, body) {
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
const command = (method, path, body) =>
  request(method, `/session/${session}${path}`, body);
const execute = (fn, ...args) =>
  command('POST', '/execute/sync', {
    script: `return (${fn.toString()})(...arguments)`,
    args,
  });
async function until(check, message, timeout = 15_000) {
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
async function native(name, args = {}) {
  const result = await command('POST', '/execute/async', {
    script: `const done=arguments[arguments.length-1]; window.__TAURI_INTERNALS__.invoke(arguments[0],arguments[1]).then(value=>done({ok:true,value}),error=>done({ok:false,error:String(error)}));`,
    args: [name, args],
  });
  assert.equal(result.ok, true, `Native ${name}: ${result.error}`);
  return result.value;
}
async function selectNativeFolder(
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

async function validatedProfile(directory, imported) {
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

async function start({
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
    await waitForOwnedWebView(application);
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
async function stop() {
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
async function keepDraftAndWaitForCleanExit(scenario) {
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
async function field(label) {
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
async function button(name) {
  return until(
    () =>
      execute(
        (text) =>
          [...document.querySelectorAll('button')].find((node) => {
            if (!node.getClientRects().length || node.closest('[hidden]'))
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
      ),
    `Missing button ${name}`,
  );
}
async function click(element) {
  await command('POST', `/element/${element[elementKey]}/click`, {});
}
async function active() {
  return command('GET', '/element/active');
}
async function expectActive(label) {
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
async function press(name, modifier) {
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
async function type(text) {
  if (!text) return;
  const element = await active();
  await command('POST', `/element/${element[elementKey]}/value`, {
    text,
    value: [...text],
  });
}
async function replace(text) {
  await press('a', 'Control');
  await type(text);
  if (!text) await press('\uE003');
}
async function fill(label, value) {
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
async function choose(label, value) {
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
async function screenshot(name) {
  const data = await command('GET', '/screenshot');
  await writeFile(resolve(output, `${name}.png`), Buffer.from(data, 'base64'));
}
async function check(name, action) {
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
      reason: 'Focused native schema-11 Phase 1C backup/restore acceptance',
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
async function persistReport() {
  await writeFile(
    resolve(output, 'results.json'),
    `${JSON.stringify(report, null, 2)}\n`,
  );
}
async function newSale() {
  const target = await button('+ New Sale');
  for (let attempt = 0; attempt < 20; attempt += 1) {
    if ((await active())[elementKey] === target[elementKey]) break;
    await press('Tab');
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
async function enterLines(count, printOnly = false) {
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
  // Rate -> Remove row -> Add row -> Notes -> discount kind -> discount -> received.
  for (let tab = 0; tab < 6; tab += 1) await press('Tab');
  await expectActive('Received now (₹)');
  await replace('50.00');
  return Date.now() - started;
}
async function defaultTemplateAcceptance() {
  assert.ok(defaultTemplateOnly && sessionOwned && application?.pid);
  const filter = {
    partyId: null,
    fromDate: null,
    toDate: null,
    offset: 0,
    limit: 100,
  };
  const before = await native('bootstrap');
  assert.equal(before.invoices.length, 0);
  assert.equal(before.draft, null);
  assert.equal(before.parties.length, 1);
  assert.equal(before.items.length, 40);
  assert.equal(before.parties[0].outstandingPaise, '0');
  const payments = await native('list_payments', { filter });
  assert.equal(payments.totalRows, 0);
  assert.equal(payments.activeTotalPaise, '0');
  assert.deepEqual(payments.rows, []);
  const openings = await native('list_opening_receivables', { partyId: null });
  assert.deepEqual(openings, []);
  const original = await native('get_preferences');
  assert.equal(original.printOptions?.defaultTemplate ?? 'classic', 'classic');
  const expected = {
    ...original,
    // Missing options materialize as the existing GUI A5 defaults, including
    // its fixed Qty/Final Qty policy. No other stored preference may change.
    printOptions: {
      ...defaultPrintOptions,
      ...original.printOptions,
      qty: false,
      finalQty: true,
      defaultTemplate: 'compact-wholesale-a5',
    },
  };
  async function settings() {
    await click(await button('Settings'));
    const link = await until(
      () =>
        execute(() =>
          document.querySelector('a[aria-label="Invoice Settings"]'),
        ),
      'Accessible Invoice Settings link is missing',
    );
    await click(link);
    const select = await field('Default print template');
    await execute((node) => node.scrollIntoView({ block: 'center' }), select);
    assert.equal(await execute((node) => node.tagName, select), 'SELECT');
    return select;
  }
  async function unchangedFinance() {
    assert.deepEqual(await native('list_payments', { filter }), payments);
    assert.deepEqual(
      await native('list_opening_receivables', { partyId: null }),
      openings,
    );
  }
  try {
    const select = await settings();
    assert.equal(await execute((node) => node.value, select), 'classic');
    assert.equal(
      await execute((node) => node.selectedOptions[0].text, select),
      'Classic',
    );
    await choose('Default print template', 'compact-wholesale-a5');
    // Changing the dropdown alone must not persist anything.
    assert.deepEqual(await native('get_preferences'), original);
    const save = await button('Save print settings');
    await execute((node) => node.scrollIntoView({ block: 'center' }), save);
    await click(save);
    await until(
      () =>
        execute(() =>
          [...document.querySelectorAll('[role="status"]')].some(
            (node) => node.textContent === 'A5 print settings saved.',
          ),
        ),
      'GUI did not confirm saved A5 print settings',
    );
    assert.deepEqual(await native('get_preferences'), expected);
    assert.deepEqual(await native('bootstrap'), before);
    await unchangedFinance();
    await screenshot('default-template-saved-native');

    const oldPid = application.pid;
    await stop();
    await start(); // Same explicit --synthetic-profile; no installed-profile activation.
    assert.ok(sessionOwned && application?.pid);
    assert.notEqual(application.pid, oldPid);
    report.defaultTemplateCoverage.restart = {
      previousPid: oldPid,
      restartedPid: application.pid,
      syntheticProfile: process.env.XL_WINDOWS_PROFILE_DIR,
    };
    assert.deepEqual(await native('get_preferences'), expected);
    assert.deepEqual(await native('bootstrap'), before);
    await unchangedFinance();
    const restartedSelect = await settings();
    assert.equal(
      await execute((node) => node.value, restartedSelect),
      'compact-wholesale-a5',
    );
    assert.equal(
      await execute((node) => node.selectedOptions[0].text, restartedSelect),
      'Compact Wholesale A5',
    );
    await screenshot('default-template-restarted-native');

    // Focus the navigation control with a real click, then use the existing
    // W3C keyboard helper for the fictional Party, Item, quantity and rate.
    const sale = await button('+ New Sale');
    await click(sale);
    await until(
      () =>
        execute(() => !!document.querySelector('input[aria-label="Party"]')),
      'New Sale editor unavailable after Settings',
    );
    await enterLines(1, true);
    await fill('Received now (₹)', '0.00');
    const preSave = await native('bootstrap');
    assert.equal(preSave.invoices.length, 0);
    await unchangedFinance();
    assert.equal(
      await execute(
        () => !!document.querySelector('[role="dialog"], .dialog-overlay'),
      ),
      false,
    );
    // Keep interception installed until this owned WebView is destroyed, even
    // on failure/timeout: a delayed auto-print must never reach a real printer.
    assert.equal(
      await execute(() => {
        if (window.__XL_DEFAULT_TEMPLATE_PRINT_SPY__) return false;
        const spy = { calls: [] };
        spy.print = () => {
          const documents = [
            ...document.querySelectorAll('[data-testid="invoice-print"]'),
          ];
          spy.calls.push({
            at: new Date().toISOString(),
            documentCount: documents.length,
            className: documents[0]?.className ?? null,
            text: documents[0]?.textContent ?? null,
            totals: [
              ...(documents[0]?.querySelectorAll('.print-totals dd') ?? []),
            ].map((node) => node.textContent),
          });
        };
        window.__XL_DEFAULT_TEMPLATE_PRINT_SPY__ = spy;
        window.print = spy.print;
        return window.print === spy.print && spy.calls.length === 0;
      }),
      true,
      'Native window.print spy must be installed before F9',
    );
    await press('F9');
    await until(
      () =>
        execute(
          () => window.__XL_DEFAULT_TEMPLATE_PRINT_SPY__.calls.length > 0,
        ),
      'Keyboard F9 did not invoke window.print in the native WebView2',
      15_000,
    );
    await sleep(report.defaultTemplateCoverage.observationMilliseconds);
    const captured = await execute(() => ({
      installed:
        window.print === window.__XL_DEFAULT_TEMPLATE_PRINT_SPY__.print,
      calls: window.__XL_DEFAULT_TEMPLATE_PRINT_SPY__.calls,
    }));
    // Retain call-time evidence even if a later template/amount assertion fails.
    report.defaultTemplateCoverage.printCapture = captured;
    assert.equal(captured.installed, true);
    assert.equal(
      captured.calls.length,
      1,
      'One real W3C F9 must invoke window.print exactly once',
    );
    const printed = captured.calls[0];
    assert.equal(printed.documentCount, 1);
    assert.ok(printed.className.split(/\s+/).includes('paper-a5'));
    assert.ok(
      printed.className.split(/\s+/).includes('print-compact-wholesale'),
    );
    const after = await native('bootstrap');
    assert.equal(after.invoices.length, 1, 'F9 must save exactly one invoice');
    assert.equal(after.draft, null);
    assert.deepEqual(after.business, before.business);
    assert.deepEqual(after.items, before.items);
    assert.deepEqual(after.parties, [
      { ...before.parties[0], outstandingPaise: '10500' },
    ]);
    const saved = await native('get_invoice', { id: after.invoices[0].id });
    assert.equal(saved.status, 'ISSUED');
    assert.equal(saved.partyName, partyInput.name);
    assert.equal(saved.partyId, before.parties[0].id);
    assert.equal(saved.business.name, business.name);
    assert.equal(saved.lines.length, 1);
    assert.equal(saved.lines[0].itemName, fixtures[0].name);
    assert.equal(saved.lines[0].finalQty, '25');
    assert.equal(saved.lines[0].ratePaise, '420');
    assert.equal(saved.lines[0].amountPaise, '10500');
    assert.equal(saved.totalPaise, '10500');
    assert.equal(saved.discountPaise, '0');
    assert.equal(saved.receivedPaise, '0');
    assert.equal(saved.balancePaise, '10500');
    for (const text of [
      saved.invoiceNumber,
      saved.partyName,
      fixtures[0].name,
      '₹105.00',
    ])
      assert.ok(printed.text.includes(text), `Printed DOM is missing ${text}`);
    assert.ok(
      printed.totals.includes('₹105.00'),
      'Captured print totals must match the saved invoice',
    );
    await unchangedFinance();
    assert.deepEqual(await native('get_preferences'), expected);
    const health = await native('health');
    assert.equal(health.schemaVersion, 11);
    assert.equal(health.integrity, 'ok');
    assert.equal(health.foreignKeyViolations, 0);
    await screenshot('default-template-f9-native');
    assert.equal(
      await execute(
        () => window.__XL_DEFAULT_TEMPLATE_PRINT_SPY__.calls.length,
      ),
      1,
    );
    report.invoices.push(saved);
    return {
      originalDefault: 'classic',
      savedDefault: 'compact-wholesale-a5',
      sameSyntheticProfileRestarted: true,
      nativePreferences: expected,
      unrelatedPreferencesPreserved: true,
      noUnexpectedFinanceWrites: true,
      invoiceNumber: saved.invoiceNumber,
      totalPaise: saved.totalPaise,
      windowPrintCalls: captured.calls,
      ...report.defaultTemplateCoverage,
    };
  } finally {
    await stop(); // Existing bounded normal close/owned-process cleanup; destroys spy.
  }
}
async function layout(count, width, height, columns = '') {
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
      metrics.summary.top >= metrics.lineScroll.bottom - 1,
      `Summary must follow the full item grid on narrow screens: ${JSON.stringify(metrics)}`,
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
async function pdf(invoice, paper, evidenceLabel, { fixedA5 = true } = {}) {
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

try {
  await mkdir(output, { recursive: true });
  assert.equal(
    platform(),
    'win32',
    'This suite requires actual Windows; Linux Chromium cannot verify Windows desktop acceptance',
  );
  assert.equal(
    process.env.XL_WINDOWS_ACCEPTANCE_SYNTHETIC,
    '1',
    'Set XL_WINDOWS_ACCEPTANCE_SYNTHETIC=1 only for a new disposable test profile',
  );
  assert.ok(
    process.env.TAURI_APPLICATION,
    'TAURI_APPLICATION must point to the embedded Tauri Windows executable',
  );
  report.environment.application = {
    path: resolve(process.env.TAURI_APPLICATION),
    sha256: createHash('sha256')
      .update(await readFile(process.env.TAURI_APPLICATION))
      .digest('hex'),
  };
  if (process.env.XL_NATIVE_A5_LONG_ONLY === '1') {
    assert.equal(process.env.XL_NATIVE_PRINT_FINAL_ONLY, '1');
    assert.equal(process.env.XL_NATIVE_PRINT_A5_ONLY, '1');
  }
  if (defaultTemplateOnly) {
    for (const flag of [
      'XL_NATIVE_MIGRATION_ONLY',
      'XL_NATIVE_RETIRED_IPC_ONLY',
      'XL_NATIVE_WORKSPACE_TOOLS_ONLY',
      'XL_NATIVE_PHASE1C_ONLY',
      'XL_NATIVE_INVOICE_LAYOUT_ONLY',
      'XL_NATIVE_KEYBOARD_SAVE_ONLY',
      'XL_NATIVE_ENTRY_HISTORY_ONLY',
      'XL_NATIVE_MASTER_EDITING_ONLY',
      'XL_NATIVE_PRINT_FINAL_ONLY',
      'XL_NATIVE_PRINT_A5_ONLY',
      'XL_NATIVE_A5_LONG_ONLY',
    ])
      assert.notEqual(
        process.env[flag],
        '1',
        `${flag} conflicts with DefaultTemplateOnly`,
      );
    assert.ok(
      process.env.XL_WINDOWS_PROFILE_DIR &&
        isAbsolute(process.env.XL_WINDOWS_PROFILE_DIR),
      'DefaultTemplateOnly requires the local wrapper and an explicit synthetic profile',
    );
    assert.ok(isAbsolute(process.env.TAURI_APPLICATION));
    const identity = JSON.parse(
      await readFile(resolve(output, 'local-run-identity.json'), 'utf8'),
    );
    assert.equal(identity.defaultTemplateSelection, 'DEFAULT_TEMPLATE_ONLY');
    assert.equal(identity.initializedSchemaVersion, 11);
    assert.match(identity.initialDatabaseSha256, /^[a-f0-9]{64}$/);
    assert.equal(
      identity.applicationSha256,
      report.environment.application.sha256,
    );
    assert.equal(
      resolve(identity.syntheticProfile),
      resolve(process.env.XL_WINDOWS_PROFILE_DIR),
    );
    assert.ok(identity.runId);
    report.defaultTemplateCoverage.runId = identity.runId;
  }
  await start();
  if (process.env.XL_NATIVE_INVOICE_LAYOUT_ONLY === '1' && application?.pid) {
    // Read the owned native window's actual monitor DPI. Do not change the
    // owner's display settings or confuse a resized viewport with OS scaling.
    const dpi = Number(
      execFileSync(
        'pwsh',
        [
          '-NoProfile',
          '-Command',
          `Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; public static class XLLayoutDpi { [DllImport("user32.dll")] public static extern uint GetDpiForWindow(IntPtr window); }'; $xlWindow = (Get-Process -Id ${application.pid}).MainWindowHandle; [XLLayoutDpi]::GetDpiForWindow($xlWindow)`,
        ],
        { encoding: 'utf8', windowsHide: true, timeout: 15000 },
      ).trim(),
    );
    assert.ok(dpi > 0, 'Owned window monitor DPI must be observable');
    report.environment.nativeWindowDpi = {
      dpi,
      percent: (dpi / 96) * 100,
      settingsChanged: false,
    };
  }
  const ready = await check(
    'Windows desktop GUI and native IPC boot with a fresh synthetic-only profile',
    async () => {
      const health = await native('health');
      assert.equal(health.integrity, 'ok');
      assert.equal(health.foreignKeyViolations, 0);
      assert.equal(health.schemaVersion, 11);
      const state = await native('bootstrap');
      assert.equal(
        state.business,
        null,
        'Never run this destructive-fixture suite against an existing owner profile',
      );
      for (const name of ['parties', 'items', 'invoices'])
        assert.equal(state[name].length, 0);
      assert.equal(state.draft, null);
      if (defaultTemplateOnly) {
        const preferences = await native('get_preferences');
        assert.equal(
          preferences.printOptions?.defaultTemplate ?? 'classic',
          'classic',
        );
        report.defaultTemplateCoverage.initialNativePreferences = preferences;
      }
      report.environment.database = health;
      await screenshot('first-run-native');
      await fill('Business name', business.name);
      await fill('Business address', business.address);
      await fill('Business phone', business.phone);
      await click(await button('Save business & start'));
      await until(
        () =>
          execute(() => !!document.querySelector('input[aria-label="Party"]')),
        'Business setup did not open editor',
      );
      if (retiredIpcOnly) return { nativeHealth: health, seededMasterCount: 0 };
      const party = await native('create_party', { input: partyInput });
      const items = [];
      for (const row of fixtures)
        items.push(
          await native('create_item', {
            input: {
              name: row.name,
              unit: row.unit,
              saleRatePaise: String(Math.round(Number(row.rate) * 100)),
              qtyPrecision: row.precision,
              brand: 'Synthetic QA',
              packing: 'Fictional test only',
            },
          }),
        );
      assert.ok(party.id);
      assert.equal(items.length, 40);
      await command('POST', '/refresh', {});
      await until(
        () =>
          execute(() => !!document.querySelector('input[aria-label="Party"]')),
        'Master fixture reload failed',
      );
      assert.equal((await native('bootstrap')).items.length, 40);
      return { nativeHealth: health, seededMasterCount: 40 };
    },
  );
  if (!ready)
    throw new Error(
      'Native first-run precondition failed; existing profiles are never reset',
    );
  if (defaultTemplateOnly)
    await check(
      'Default A5 template: GUI save, native restart and keyboard F9 interception',
      defaultTemplateAcceptance,
    );
  if (process.env.XL_NATIVE_MASTER_EDITING_ONLY === '1')
    await check(
      'Native master editing: stable identities, immutable history and restart',
      () =>
        masterEditingAcceptance({
          native,
          execute,
          until,
          click,
          button,
          fill,
          screenshot,
          start,
          stop,
        }),
    );
  if (process.env.XL_NATIVE_ENTRY_HISTORY_ONLY === '1')
    await check(
      'Native Party invoice and Item rate history, keyboard selection and restart',
      () =>
        entryHistoryAcceptance({
          native,
          execute,
          until,
          click,
          button,
          fill,
          field,
          press,
          type,
          screenshot,
          start,
          stop,
        }),
    );
  if (process.env.XL_NATIVE_PRINT_FINAL_ONLY === '1')
    await printFinalAcceptance({
      check,
      native,
      execute,
      until,
      click,
      button,
      fill,
      press,
      type,
      screenshot,
      start,
      stop,
      newSale,
      enterLines: (count) => enterLines(count, true),
      expectActive,
      replace,
      pdf,
      output,
    });
  for (const count of retiredIpcOnly ||
  process.env.XL_NATIVE_PHASE1C_ONLY === '1'
    ? []
    : [1, 5, 40]) {
    let saved;
    await check(
      `Keyboard-only ${count}-item invoice: focus, Packs × Qty, save and duplicate-save protection`,
      async () => {
        if (
          count !== 1 &&
          !(await execute(
            () => !!document.querySelector('input[aria-label="Party"]'),
          ))
        )
          await newSale();
        const before = await native('bootstrap');
        const entryMilliseconds = await enterLines(count);
        const viewports = [];
        for (const size of [
          { width: 1366, height: 768 },
          { width: 1920, height: 1080 },
        ])
          viewports.push(await layout(count, size.width, size.height));
        await command('POST', '/window/rect', { width: 1366, height: 768 });
        const saveStarted = Date.now();
        await command('POST', '/actions', {
          actions: [
            {
              type: 'key',
              id: 'invoice-keyboard',
              actions: [
                { type: 'keyDown', value: key.F8 },
                { type: 'keyUp', value: key.F8 },
                { type: 'keyDown', value: key.F8 },
                { type: 'keyUp', value: key.F8 },
              ],
            },
          ],
        });
        await until(
          () =>
            execute(
              () => !!document.querySelector('[data-testid="invoice-print"]'),
            ),
          'F8 did not save invoice',
        );
        const state = await native('bootstrap');
        assert.equal(
          state.invoices.length,
          before.invoices.length + 1,
          'Repeated F8 must create exactly one invoice',
        );
        assert.equal(
          state.draft,
          null,
          'Atomic save must clear its working draft',
        );
        const newSummary = state.invoices.find(
          (row) => !before.invoices.some((old) => old.id === row.id),
        );
        saved = await native('get_invoice', { id: newSummary.id });
        assert.equal(saved.lines.length, count);
        assert.equal(
          saved.totalPaise,
          count === 1 ? '10500' : count === 5 ? '100000' : '800000',
        );
        assert.equal(saved.receivedPaise, '5000');
        assert.equal(
          saved.balancePaise,
          (BigInt(saved.totalPaise) - 5000n).toString(),
        );
        assert.equal(saved.partyName, partyInput.name);
        assert.equal(saved.business.name, business.name);
        saved.lines.forEach((row, index) => {
          assert.equal(row.itemName, fixtures[index].name);
          assert.equal(row.unit, fixtures[index].unit);
          assert.equal(row.finalQty, fixtures[index].finalQty);
          assert.equal(row.amountPaise, fixtures[index].amountPaise);
        });
        const timing = {
          lineCount: count,
          entryMilliseconds,
          saveMilliseconds: Date.now() - saveStarted,
          note: 'Real W3C keyboard and round-trip focus assertions; automation duration is not a human typing benchmark',
        };
        report.invoices.push(saved);
        return { timing, viewports, invoiceNumber: saved.invoiceNumber };
      },
    );
    // In the focused default-template mode check() records these as SKIP.
    // Do not run failed-invoice cleanup (native writes/restarts) for a skipped case.
    if (saved || defaultTemplateOnly)
      for (const paper of ['A5'])
        await check(
          `Windows WebView2 ${count}-item ${paper} print preview and PDF output`,
          () => pdf(saved, paper),
        );
    else {
      await native('clear_draft');
      await stop();
      await start();
      // Normal close may flush the still-dirty editor after clear_draft.
      // Discard that failed case's recovered draft through the real UI.
      const discard = await execute(() =>
        [...document.querySelectorAll('[role="dialog"] button')].find(
          (node) => node.textContent.trim() === 'Discard saved draft',
        ),
      );
      if (discard) await click(discard);
      await until(
        () =>
          execute(
            () => !document.querySelector('[role="dialog"], .dialog-overlay'),
          ),
        'Failed invoice cleanup left a dialog blocking normal focus',
      );
      assert.equal(
        (await native('bootstrap')).draft,
        null,
        'Failed invoice cleanup must leave no working draft',
      );
      await newSale();
    }
  }
  await check(
    'Saved invoices survive full native application restart with identical snapshots',
    async () => {
      const before = await native('bootstrap');
      assert.equal(before.invoices.length, 3);
      assert.equal(before.draft, null);
      await stop();
      await start();
      const after = await native('bootstrap');
      assert.deepEqual(after.invoices, before.invoices);
      for (const expected of report.invoices)
        assert.deepEqual(
          await native('get_invoice', { id: expected.id }),
          expected,
        );
      await screenshot('saved-restart-native');
      return { persistedInvoices: after.invoices.length };
    },
  );
  await check(
    'Native 1/6/8/15/40-row page scrolling and unclipped choices in STANDARD and DETAILS',
    async () => {
      const before = await native('bootstrap');
      const preferences = await native('get_preferences');
      const item = before.items.find((row) => row.name === fixtures[0].name);
      const party = before.parties.find((row) => row.name === partyInput.name);
      const results = [];
      let originalFailure;
      const progress = {
        entryColumns: null,
        rowCount: null,
        phase: 'open-sales',
      };
      try {
        await click(await button('Sales'));
        for (const entryColumns of ['STANDARD', 'DETAILS']) {
          progress.entryColumns = entryColumns;
          progress.rowCount = null;
          progress.phase = 'save-entry-column-preferences';
          await native('save_preferences', {
            input: { ...preferences, entryColumns },
          });
          for (const count of [1, 6, 8, 15, 40]) {
            progress.rowCount = count;
            progress.phase = 'seed-synthetic-draft';
            const seededCount = Math.max(1, count - 1);
            await until(
              () =>
                execute(
                  () => !document.querySelector('input[aria-label="Party"]'),
                ),
              'Fixture seeding requires the previous invoice editor to be unmounted',
            );
            await native('save_draft', {
              input: {
                idempotencyKey: `native-scroll-${entryColumns}-${count}`,
                partyId: party.id,
                invoiceDate: before.invoices[0]?.invoiceDate ?? '2026-10-15',
                dueDate: null,
                notes: 'Synthetic scrolling regression',
                lines: Array.from({ length: seededCount }, () => ({
                  itemId: item.id,
                  packs: '',
                  qty: '25',
                  ratePaise: '420',
                })),
                discount: { kind: 'AMOUNT', value: '0' },
                receivedPaise: '5000',
                paymentMethod: 'Cash',
              },
            });
            const seeded = (await native('bootstrap')).draft;
            assert.equal(
              seeded.idempotencyKey,
              `native-scroll-${entryColumns}-${count}`,
            );
            assert.equal(seeded.lines.length, seededCount);
            // Reopen from SQLite rather than racing a WebDriver refresh with
            // the previous renderer's dialog and draft lifecycle.
            progress.phase = 'stop-native-for-draft-restart';
            await stop();
            progress.phase = 'start-native-for-draft-restart';
            await start();
            progress.phase = 'resume-draft-from-sqlite';
            await click(await button('Resume draft'));
            await until(
              () =>
                execute(
                  (expected) =>
                    document.querySelectorAll('.line-table tbody tr').length ===
                    expected,
                  seededCount,
                ),
              'Seeded draft rows did not render after the explicit restart',
            );
            // Use the production focus/scroll handler through normal Tab
            // navigation before testing Enter-to-add and popup placement.
            progress.phase = 'keyboard-focus-to-last-rate';
            await press('F2');
            for (let tab = 0; tab < count * 6 + 10; tab++) {
              if (
                (await active())[elementKey] ===
                (await field(`Rate ${seededCount}`))[elementKey]
              )
                break;
              await press('Tab');
            }
            await expectActive(`Rate ${seededCount}`);
            if (count > 1) await press('Enter');
            else for (let tab = 0; tab < 3; tab++) await press('Tab', 'Shift');
            await expectActive(`Item ${count}`);
            progress.phase = 'autocomplete-choice-navigation';
            await type('Synthetic Item');
            for (let down = 0; down < 7; down++) await press('ArrowDown');
            const viewports = [];
            for (const size of [
              { width: 1366, height: 768 },
              { width: 1920, height: 1080 },
            ]) {
              progress.phase = `layout-and-choice-${size.width}x${size.height}`;
              await layout(count, size.width, size.height, entryColumns);
              const metrics = await execute(() => {
                const box = (node) => {
                  const r = node.getBoundingClientRect();
                  return {
                    top: r.top,
                    bottom: r.bottom,
                    left: r.left,
                    right: r.right,
                  };
                };
                const input = document.activeElement;
                const popup = document.querySelector('.autocomplete-options');
                const option = popup.querySelector('[aria-selected="true"]');
                const grid = document.querySelector('.line-table-wrap');
                const r = option.getBoundingClientRect();
                return {
                  input: box(input),
                  grid: box(grid),
                  header: box(grid.querySelector('thead')),
                  popup: box(popup),
                  option: box(option),
                  footer: box(document.querySelector('.invoice-actions')),
                  hit: option.contains(
                    document.elementFromPoint(
                      r.left + r.width / 2,
                      r.top + r.height / 2,
                    ),
                  ),
                  gridScrollTop: grid.scrollTop,
                  pageScrollTop: scrollY,
                  gridHeight: grid.clientHeight,
                  gridScrollHeight: grid.scrollHeight,
                };
              });
              assert.ok(
                metrics.input.top >= Math.max(0, metrics.header.bottom) &&
                  metrics.input.bottom <= metrics.footer.top,
                `Focused Item is clipped: ${JSON.stringify(metrics)}`,
              );
              assert.ok(
                metrics.popup.top >= 0 &&
                  metrics.popup.bottom <= metrics.footer.top,
                `Choices overlap fixed actions: ${JSON.stringify(metrics)}`,
              );
              assert.ok(
                metrics.option.top >= metrics.popup.top &&
                  metrics.option.bottom <= metrics.popup.bottom &&
                  metrics.hit,
                `Keyboard choice is clipped: ${JSON.stringify(metrics)}`,
              );
              assert.ok(
                metrics.gridScrollHeight <= metrics.gridHeight + 1,
                'No nested vertical item scrolling',
              );
              assert.equal(metrics.gridScrollTop, 0);
              if (count >= 15)
                assert.ok(
                  metrics.pageScrollTop > 0,
                  'New row must reveal itself in the main page',
                );
              viewports.push(metrics);
            }
            progress.phase = 'commit-autocomplete-choice';
            await press('Escape');
            await replace(fixtures[0].name);
            await press('Enter');
            await expectActive(`Packs ${count}`);
            await until(async () => {
              const draft = (await native('bootstrap')).draft;
              return (
                draft?.lines.length === count &&
                draft.lines[count - 1].itemId === item.id
              );
            }, 'Latest synthetic scrolling draft was not persisted');
            results.push({ count, entryColumns, viewports });
            progress.phase = 'discard-synthetic-invoice';
            await click(await button('Cancel / Back'));
            await click(await button('Discard invoice'));
            await until(
              () =>
                execute(
                  () => !document.querySelector('input[aria-label="Party"]'),
                ),
              'Synthetic scrolling editor was not discarded through its normal UI',
            );
            assert.equal((await native('bootstrap')).draft, null);
          }
        }
      } catch (error) {
        originalFailure = error;
        report.nativeLayoutFailure = {
          ...progress,
          sessionPresent: Boolean(session),
          applicationPid: application?.pid ?? null,
          applicationExitCode: application?.exitCode ?? null,
          completedCases: results.map(({ count, entryColumns }) => ({
            count,
            entryColumns,
          })),
          originalError: error.stack ?? String(error),
        };
        throw error;
      } finally {
        await cleanupAfterScenario(
          originalFailure,
          session
            ? [
                { name: 'clear_draft', run: () => native('clear_draft') },
                {
                  name: 'restore_preferences',
                  run: () => native('save_preferences', { input: preferences }),
                },
                {
                  name: 'refresh',
                  run: () => command('POST', '/refresh', {}),
                },
              ]
            : [
                {
                  name: 'missing_driver_session',
                  run: async () => {
                    throw new Error(
                      'No active WebDriver session; native cleanup cannot run',
                    );
                  },
                },
              ],
          (name, error) => {
            report.nativeLayoutCleanupErrors ??= [];
            report.nativeLayoutCleanupErrors.push({
              name,
              error: error.stack ?? String(error),
            });
          },
        );
      }
      assert.deepEqual((await native('bootstrap')).invoices, before.invoices);
      return { cases: results, financialRecordsUnchanged: true };
    },
  );
  await check(
    'Invalid Packs, Qty, date and overpayment retain fields and never create invoices',
    async () => {
      if (
        !(await execute(
          () => !!document.querySelector('input[aria-label="Party"]'),
        ))
      )
        await newSale();
      await enterLines(1);
      const before = await native('bootstrap');
      const billDate = await execute(
        () =>
          [...document.querySelectorAll('label')]
            .find(
              (node) => node.querySelector('span')?.textContent === 'Bill date',
            )
            .querySelector('input').value,
      );
      const cases = [
        { label: 'Packs 1', invalid: '0', restore: '' },
        { label: 'Packs 1', invalid: '1.5', restore: '' },
        { label: 'Packs 1', invalid: '-1', restore: '' },
        { label: 'Qty 1', invalid: '0', restore: '25' },
        { label: 'Qty 1', invalid: '1.25', restore: '25' },
        { label: 'Rate 1', invalid: '-4.20', restore: '4.20' },
        { label: 'Bill date', invalid: '31/02/2026', restore: billDate },
        { label: 'Received now (₹)', invalid: '106.00', restore: '50.00' },
      ];
      for (const entry of cases) {
        await fill(entry.label, entry.invalid);
        await press('F8');
        await until(
          () => execute(() => !!document.querySelector('[role="alert"]')),
          `No visible validation error for ${entry.label}=${entry.invalid}`,
        );
        assert.equal(
          (await native('bootstrap')).invoices.length,
          before.invoices.length,
          `${entry.label} invalid input persisted an invoice`,
        );
        const element = await field(entry.label);
        assert.equal(
          await command(
            'GET',
            `/element/${element[elementKey]}/property/value`,
          ),
          entry.invalid,
          'Failed save must preserve entered data',
        );
        await fill(entry.label, entry.restore);
        if (entry.label === 'Rate 1') await press('Escape');
      }
      await screenshot('validation-native');
      await until(async () => {
        const draft = (await native('bootstrap')).draft;
        return (
          draft?.receivedPaise === '5000' &&
          draft.editorState?.invoiceDate === billDate &&
          draft.lines[0]?.packs === '' &&
          draft.lines[0]?.qty === '25' &&
          draft.lines[0]?.ratePaise === '420' &&
          draft.editorState?.lines[0]?.packs === '' &&
          draft.editorState.lines[0]?.qty === '25' &&
          draft.editorState.lines[0]?.rate === '4.20' &&
          draft.editorState?.received === '50.00'
        );
      }, 'Corrected working draft was not persisted');
      return {
        rejectedInputs: cases.map(({ label, invalid }) => ({ label, invalid })),
      };
    },
  );
  const draftClosePassed = await check(
    'Unsaved invoice draft survives native close/restart and restores focus and values',
    async () => {
      const before = await native('bootstrap');
      assert.ok(
        before.draft,
        'Prior UI validation scenario must leave a real draft',
      );
      assert.equal(before.draft.lines[0].qty, '25');
      await expectActive('Received now (₹)');
      const closeOpener = await active();
      await native('plugin:window|close', { label: 'main' });
      await until(
        () =>
          execute(() =>
            [...document.querySelectorAll('[role="dialog"]')].some((node) =>
              node.textContent.includes('Keep your unfinished invoice?'),
            ),
          ),
        'Native close did not protect dirty invoice',
      );
      await screenshot('keep-draft-close-native');
      await click(await button('Continue editing'));
      // Radix restores the opener focus asynchronously after dialog unmount.
      // Wait for that user-visible transition, not just the click response.
      await until(
        () => execute(modalDismissedWithRestoredFocus, closeOpener),
        'Continue editing did not dismiss the modal and restore its originating focus',
      );
      await press('F2');
      await expectActive('Party');
      await native('plugin:window|close', { label: 'main' });
      const closeExit = await keepDraftAndWaitForCleanExit(
        'valid working draft',
      );
      await stop();
      await start();
      await click(await button('Resume draft'));
      await expectActive('Party');
      const after = await native('bootstrap');
      assert.deepEqual(after.draft, before.draft);
      assert.deepEqual(after.invoices, before.invoices);
      const quantity = await field('Qty 1');
      assert.equal(
        await command('GET', `/element/${quantity[elementKey]}/property/value`),
        '25',
      );
      const packs = await field('Packs 1');
      assert.equal(
        await command('GET', `/element/${packs[elementKey]}/property/value`),
        '',
      );
      const received = await field('Received now (₹)');
      assert.equal(
        await command('GET', `/element/${received[elementKey]}/property/value`),
        '50.00',
      );
      await screenshot('draft-restored-native');
      // Save the restored draft using its normal GUI shortcut; prove it clears atomically.
      await press('F8');
      await until(
        () =>
          execute(
            () => !!document.querySelector('[data-testid="invoice-print"]'),
          ),
        'Restored draft could not save',
      );
      const final = await native('bootstrap');
      assert.equal(final.draft, null);
      assert.equal(final.invoices.length, before.invoices.length + 1);
      assert.equal((await native('health')).integrity, 'ok');
      return {
        closeExit,
        restoredInvoiceCount: final.invoices.length,
        foreignKeyViolations: (await native('health')).foreignKeyViolations,
      };
    },
  );
  if (!draftClosePassed)
    throw new Error(
      'Native draft close/restart failed; stopping dependent checks',
    );
  const incompleteClosePassed = await check(
    'Incomplete date and money text survives native draft close/restart without creating a sale',
    async () => {
      await newSale();
      await enterLines(1);
      const validDateElement = await field('Bill date');
      const validDate = await command(
        'GET',
        `/element/${validDateElement[elementKey]}/property/value`,
      );
      const raw = {
        'Bill date': '31/02/2026',
        'Due date (optional)': '2/',
        'Packs 1': '-',
        'Qty 1': '1.',
        'Rate 1': '4.',
        Discount: '9.',
        'Received now (₹)': '5.',
        'Notes (optional)': 'Synthetic latest notes before native close',
      };
      for (const [label, value] of Object.entries(raw))
        await fill(label, value);
      const before = await native('bootstrap');
      await native('plugin:window|close', { label: 'main' });
      await until(
        () =>
          execute(() =>
            [...document.querySelectorAll('[role="dialog"]')].some((node) =>
              node.textContent.includes('Keep your unfinished invoice?'),
            ),
          ),
        'Native close did not protect incomplete draft',
      );
      const closeExit = await keepDraftAndWaitForCleanExit(
        'incomplete working draft',
      );
      await stop();
      await start();
      await click(await button('Resume draft'));
      await expectActive('Party');
      const resumed = await native('bootstrap');
      assert.deepEqual(resumed.invoices, before.invoices);
      assert.equal(resumed.draft.editorState.invoiceDate, raw['Bill date']);
      assert.equal(
        resumed.draft.editorState.dueDate,
        raw['Due date (optional)'],
      );
      assert.equal(resumed.draft.editorState.lines[0].rate, raw['Rate 1']);
      assert.equal(resumed.draft.editorState.lines[0].qty, raw['Qty 1']);
      assert.equal(resumed.draft.editorState.lines[0].packs, raw['Packs 1']);
      assert.equal(resumed.draft.editorState.discount, raw.Discount);
      assert.equal(resumed.draft.editorState.received, raw['Received now (₹)']);
      assert.equal(resumed.draft.notes, raw['Notes (optional)']);
      for (const [label, value] of Object.entries(raw)) {
        const element = await field(label);
        assert.equal(
          await command(
            'GET',
            `/element/${element[elementKey]}/property/value`,
          ),
          value,
          `Recovered ${label} changed typed text`,
        );
      }
      await press('F8');
      await until(
        () => execute(() => !!document.querySelector('[role="alert"]')),
        'Incomplete recovered draft was not rejected on save',
      );
      assert.equal(
        (await native('bootstrap')).invoices.length,
        before.invoices.length,
      );
      await screenshot('incomplete-draft-restored-native');
      const corrected = {
        'Bill date': validDate,
        'Due date (optional)': '',
        'Packs 1': '',
        'Qty 1': '25',
        'Rate 1': '4.20',
        Discount: '0.00',
        'Received now (₹)': '50.00',
      };
      for (const [label, value] of Object.entries(corrected))
        await fill(label, value);
      await press('F8');
      await until(
        () =>
          execute(
            () => !!document.querySelector('[data-testid="invoice-print"]'),
          ),
        'Corrected recovered draft could not save',
      );
      const final = await native('bootstrap');
      assert.equal(final.invoices.length, before.invoices.length + 1);
      assert.equal(final.draft, null);
      return {
        closeExit,
        recoveredFields: Object.keys(raw),
        finalSavedInvoiceCount: final.invoices.length,
      };
    },
  );
  if (!incompleteClosePassed)
    throw new Error(
      'Incomplete native draft recovery failed; stopping dependent checks',
    );
  await check(
    'Isolated Unicode compatibility: native masters, GUI entry, saved snapshots and print text',
    async () => {
      // Non-English synthetic data belongs only in this compatibility scenario.
      const compatibilityParty = {
        name: 'Compatibility नमूना વેપારી 😀',
        address: 'Synthetic पता સરનામું',
        phone: '0000000002',
      };
      const compatibilityItem = {
        name: 'Compatibility चावल ચોખા 😀',
        unit: 'किलो',
        saleRatePaise: '420',
        qtyPrecision: 3,
        brand: 'Synthetic ब्रांड',
        packing: 'Synthetic પેકિંગ',
      };
      const notes = 'Synthetic note: नमूना વેપારી, combining e\u0301.';
      const party = await native('create_party', { input: compatibilityParty });
      const item = await native('create_item', { input: compatibilityItem });
      for (const [field, value] of Object.entries(compatibilityParty))
        assert.equal(party[field], value);
      for (const [field, value] of Object.entries(compatibilityItem))
        assert.equal(item[field], value);
      await command('POST', '/refresh', {});
      await until(
        () =>
          execute(() => !!document.querySelector('input[aria-label="Party"]')),
        'Unicode master reload did not open the English invoice editor',
      );
      const before = await native('bootstrap');
      await press('F2');
      // Select by an ASCII prefix; master values still include their full Unicode.
      await type('Compatibility');
      await press('Enter');
      await expectActive('Item 1');
      await type('Compatibility');
      await press('Enter');
      await expectActive('Packs 1');
      for (const [label, value] of [
        ['Party', compatibilityParty.name],
        ['Item 1', compatibilityItem.name],
      ]) {
        const element = await field(label);
        assert.equal(
          await command(
            'GET',
            `/element/${element[elementKey]}/property/value`,
          ),
          value,
          `Unicode ${label} changed during GUI selection`,
        );
      }
      await fill('Qty 1', '1.25');
      await fill('Rate 1', '4.20');
      await fill('Notes (optional)', notes);
      await press('F8');
      await until(
        () =>
          execute(
            () => !!document.querySelector('[data-testid="invoice-print"]'),
          ),
        'Unicode invoice did not save through the GUI',
      );
      const after = await native('bootstrap');
      assert.equal(after.invoices.length, before.invoices.length + 1);
      assert.equal(after.draft, null);
      const summary = after.invoices.find(
        (row) => !before.invoices.some((old) => old.id === row.id),
      );
      const invoice = await native('get_invoice', { id: summary.id });
      assert.equal(invoice.partyName, compatibilityParty.name);
      assert.equal(invoice.partyAddress, compatibilityParty.address);
      assert.equal(invoice.notes, notes);
      assert.equal(invoice.lines.length, 1);
      for (const [field, value] of [
        ['itemName', compatibilityItem.name],
        ['unit', compatibilityItem.unit],
        ['brand', compatibilityItem.brand],
        ['packing', compatibilityItem.packing],
        ['finalQty', '1.25'],
        ['amountPaise', '525'],
      ])
        assert.equal(invoice.lines[0][field], value);
      assert.equal(invoice.totalPaise, '525');
      const printText = await execute(
        () =>
          document.querySelector('[data-testid="invoice-print"]').textContent,
      );
      for (const text of [
        compatibilityParty.name,
        compatibilityParty.address,
        compatibilityItem.name,
        compatibilityItem.unit,
        compatibilityItem.brand,
        compatibilityItem.packing,
        notes,
      ])
        assert.ok(
          printText.includes(text),
          `Unicode print text changed: ${text}`,
        );
      await screenshot('unicode-compatibility-native');
      const output = await pdf(invoice, 'A5', 'unicode-compatibility');
      await stop();
      await start();
      assert.deepEqual(
        await native('get_invoice', { id: invoice.id }),
        invoice,
      );
      return {
        invoice,
        pdf: output,
        exactUnicodePrintText: true,
        persistedAfterNativeRestart: true,
        limitation:
          'PDF bytes are exported from Windows WebView2; this check does not independently inspect Unicode glyph rendering or physical print output.',
      };
    },
  );
  await check(
    'Phase 1B native GUI multi-invoice receipt, audited reversal and restart reconciliation',
    async () => {
      const state = await native('bootstrap');
      const party = state.parties.find((row) => row.name === partyInput.name);
      const selected = report.invoices.slice(0, 2);
      assert.equal(selected.length, 2);
      await click(await button('Sales'));
      await click(await button(`Open invoice ${selected[0].invoiceNumber}`));
      for (const name of ['Edit Invoice', 'Cancel invoice']) {
        const element = await button(name);
        assert.equal(
          await command(
            'GET',
            `/element/${element[elementKey]}/property/disabled`,
          ),
          true,
        );
      }
      await click(await button('Payment-In'));
      await choose('Party', party.id);
      await fill('Receipt amount (₹)', '100.00');
      await fill('Reference', 'Synthetic native multi-invoice receipt');
      await fill(`Allocate to ${selected[0].invoiceNumber}`, '40.00');
      await click(await button('Save receipt'));
      await until(
        () =>
          execute(() =>
            document
              .querySelector('[role="alert"]')
              ?.textContent.includes('Allocations must exactly match'),
          ),
        'Native mismatched allocation validation was absent',
      );
      await fill(`Allocate to ${selected[1].invoiceNumber}`, '60.00');
      const before = await native('list_payments', {
        filter: {
          partyId: party.id,
          fromDate: null,
          toDate: null,
          offset: 0,
          limit: 100,
        },
      });
      await click(await button('Save receipt'));
      await until(
        () =>
          execute(() =>
            [...document.querySelectorAll('[role="status"]')].some((row) =>
              row.textContent.includes('saved: ₹100.00'),
            ),
          ),
        'Native receipt did not save',
      );
      const after = await native('list_payments', {
        filter: {
          partyId: party.id,
          fromDate: null,
          toDate: null,
          offset: 0,
          limit: 100,
        },
      });
      assert.equal(after.totalRows, before.totalRows + 1);
      const receipt = after.rows.find(
        (row) => row.reference === 'Synthetic native multi-invoice receipt',
      );
      assert.ok(receipt);
      assert.equal(
        (await native('get_invoice', { id: selected[0].id })).balancePaise,
        (BigInt(selected[0].balancePaise) - 4000n).toString(),
      );
      assert.equal(
        (await native('get_invoice', { id: selected[1].id })).balancePaise,
        (BigInt(selected[1].balancePaise) - 6000n).toString(),
      );
      await screenshot('payment-in-native');
      await stop();
      await start();
      await click(await button('Payment-In'));
      const reverse = await until(
        () =>
          execute((id) => {
            const identity = [
              ...document.querySelectorAll('.receipt-id-tag'),
            ].find(
              (node) => node.getAttribute('aria-label') === `Receipt ID ${id}`,
            );
            return [
              ...(identity?.closest('tr')?.querySelectorAll('button') ?? []),
            ].find(
              (node) => node.textContent.trim() === 'Reverse' && !node.disabled,
            );
          }, receipt.id),
        'Saved receipt did not survive native restart',
      );
      await click(reverse);
      await fill(
        'Reason for reversal',
        'Synthetic native acceptance correction',
      );
      await click(await button('Reverse receipt'));
      await until(
        async () =>
          (
            await native('list_payments', {
              filter: {
                partyId: party.id,
                fromDate: null,
                toDate: null,
                offset: 0,
                limit: 100,
              },
            })
          ).rows.find((row) => row.id === receipt.id)?.status === 'REVERSED',
        'Native reversal did not persist',
      );
      for (const invoice of selected)
        assert.equal(
          (await native('get_invoice', { id: invoice.id })).balancePaise,
          invoice.balancePaise,
        );
      await screenshot('payment-reversed-native');
      return {
        receiptId: receipt.id,
        amountPaise: '10000',
        allocationPaise: ['4000', '6000'],
        persistedAfterNativeRestart: true,
        reversalRestoredBothBalances: true,
      };
    },
  );
  await check(
    'Phase 1B native GUI unpaid revision, immutable history, cancellation and reports',
    async () => {
      await newSale();
      await enterLines(1);
      await fill('Received now (₹)', '0.00');
      const before = await native('bootstrap');
      await press('F8');
      await until(
        () =>
          execute(
            () => !!document.querySelector('[data-testid="invoice-print"]'),
          ),
        'Unpaid synthetic invoice did not save',
      );
      const state = await native('bootstrap');
      const summary = state.invoices.find(
        (row) => !before.invoices.some((old) => old.id === row.id),
      );
      assert.ok(summary);
      const original = await native('get_invoice', { id: summary.id });
      assert.equal(original.totalPaise, '10500');
      await click(await button('Edit Invoice'));
      await fill('Qty 1', '30');
      await fill('Reason for changes', 'Synthetic native quantity correction');
      await click(await button('Save Changes'));
      await until(
        async () =>
          (await native('get_invoice', { id: summary.id })).revision === 2,
        'Native amendment did not commit',
      );
      const amended = await native('get_invoice', { id: summary.id });
      assert.equal(amended.totalPaise, '12600');
      assert.equal(amended.invoiceNumber, original.invoiceNumber);
      await click(await button('Invoice History'));
      await click(await button('View Version 1'));
      await until(
        () =>
          execute(
            () =>
              !!document.querySelector(
                '[role="dialog"] [data-testid="invoice-print"]',
              ),
          ),
        'Original revision did not render in its history dialog',
      );
      const historyText = await execute(
        () => document.querySelector('[role="dialog"]').textContent,
      );
      assert.ok(historyText.includes('₹105.00'));
      await screenshot('invoice-history-native');
      await press('Escape');
      await pdf(original, 'A5', 'revision-1');
      await click(await button('Back to Latest Invoice'));
      await click(await button('Cancel invoice'));
      await fill('Reason for cancellation', 'Synthetic native cancellation');
      await click(await button('Confirm cancellation'));
      await until(
        async () =>
          (await native('get_invoice', { id: summary.id })).status ===
          'CANCELLED',
        'Native cancellation did not commit',
      );
      const cancelled = await native('get_invoice', { id: summary.id });
      assert.equal(cancelled.invoiceNumber, original.invoiceNumber);
      assert.equal(cancelled.revision, 3);
      await screenshot('invoice-cancelled-native');
      await pdf(cancelled, 'A5', 'cancelled');
      const filter = {
        kind: 'RECEIVABLES',
        partyId: null,
        fromDate: null,
        toDate: null,
        asOfDate: new Date().toLocaleDateString('en-CA', {
          timeZone: 'Asia/Kolkata',
        }),
        offset: 0,
        limit: 200,
      };
      const financial = await native('financial_report', { filter });
      assert.ok(!financial.rows.some((row) => row.id === summary.id));
      const issued = (await native('bootstrap')).invoices;
      assert.equal(
        financial.balancePaise,
        issued
          .reduce((total, row) => total + BigInt(row.balancePaise), 0n)
          .toString(),
      );
      await click(await button('Reports'));
      await click(await button('Run report'));
      await until(
        () =>
          execute(
            () =>
              !!document.querySelector(
                '[aria-label="Report financial summary"]',
              ),
          ),
        'Native report did not render',
      );
      await screenshot('receivables-report-native');
      const downloadDirectory = resolve(output, `report-exports-${Date.now()}`);
      await mkdir(downloadDirectory, { recursive: true });
      let csvExport;
      try {
        await command('POST', '/ms/cdp/execute', {
          cmd: 'Browser.setDownloadBehavior',
          params: { behavior: 'allow', downloadPath: downloadDirectory },
        });
      } catch (error) {
        if (
          !(error instanceof DriverError) ||
          (![
            'unknown command',
            'unsupported operation',
            'unknown method',
          ].includes(error.driverError) &&
            !/wasn't found|method not found|not supported/i.test(error.message))
        )
          throw error;
        csvExport = {
          status: 'UNVERIFIED',
          reason: `WebView2 download automation unavailable: ${error.message}`,
        };
        report.limitations.push(csvExport.reason);
      }
      if (!csvExport) {
        await click(await button('Export all rows (CSV)'));
        const fileName = await until(
          async () =>
            (await readdir(downloadDirectory)).find((name) =>
              name.endsWith('.csv'),
            ),
          'Native report CSV was not downloaded',
          20_000,
        );
        const filePath = resolve(downloadDirectory, fileName);
        const bytes = await readFile(filePath);
        const csv = bytes.toString('utf8');
        assert.ok(csv.includes('Debit (paise)'));
        assert.ok(csv.includes(report.invoices[0].invoiceNumber));
        assert.ok(
          !csv.includes(original.invoiceNumber),
          'Cancelled invoice appeared in receivables export',
        );
        csvExport = {
          status: 'PASS',
          file: filePath,
          bytes: bytes.length,
          sha256: createHash('sha256').update(bytes).digest('hex'),
        };
      }
      await stop();
      await start();
      assert.deepEqual(
        await native('get_invoice', { id: summary.id }),
        cancelled,
      );
      await click(await button('Sales'));
      await click(await button(`Open invoice ${original.invoiceNumber}`));
      await until(
        () =>
          execute(
            () => !!document.querySelector('[data-testid="invoice-print"]'),
          ),
        'Cancelled saved invoice did not reopen after native restart',
      );
      assert.ok(
        await execute(() =>
          document
            .querySelector('[data-testid="invoice-print"]')
            .textContent.includes('CANCELLED INVOICE'),
        ),
      );
      return {
        invoiceNumber: original.invoiceNumber,
        revision: cancelled.revision,
        historyPreserved: true,
        totalPaiseBefore: '10500',
        totalPaiseAfter: '12600',
        status: cancelled.status,
        outstandingPaise: financial.balancePaise,
        csvExport,
      };
    },
  );
  await check(
    'Issue 7 native City create/edit, keyboard Name/City lookup, authoritative receipt/reversal balance and draft restart',
    async () => {
      await click(await button('Parties'));
      await click(await button('Add Party'));
      const name = 'Synthetic City QA — શ્રી ट्रेडिंग';
      const city = 'અમદાવાદ — जयपुर';
      const address = '42 Fictional Road — Address is not City';
      await fill('Party name', name);
      await fill('City (optional)', `  ${city}  `);
      await fill('Phone (optional)', '0000000087');
      await fill('Address (optional)', address);
      await click(await button('Create Party'));
      await until(
        () => execute(() => !document.querySelector('[role="dialog"]')),
        'Native City Party creation did not complete',
      );
      let state = await native('bootstrap');
      let party = state.parties.find((row) => row.name === name);
      assert.ok(party);
      assert.equal(party.city, city);
      const legacy = state.parties.find((row) => row.name === partyInput.name);
      assert.equal(
        legacy.city,
        '',
        'Old create requests must retain blank structured City',
      );
      const assertPicker = async (
        query,
        expectedCity,
        expectedOutstanding,
        expectedName = name,
      ) => {
        await press('F2');
        await expectActive('Party');
        await replace(query);
        const input = await field('Party');
        assert.equal(
          await command('GET', `/element/${input[elementKey]}/property/value`),
          query,
          'Party lookup must replace the prior selected name with the exact search query',
        );
        const choice = await until(
          () =>
            execute(
              (target) =>
                [...document.querySelectorAll('[role="option"]')].find((node) =>
                  node.textContent.includes(target),
                ),
              expectedName,
            ),
          `Native Party lookup did not match ${query}`,
        );
        const actual = await execute((node) => {
          const r = node.getBoundingClientRect();
          const input = document.querySelector('input[aria-label="Party"]');
          return {
            text: node.textContent,
            selected: node.getAttribute('aria-selected'),
            activeId: input.getAttribute('aria-activedescendant'),
            id: node.id,
            visible:
              r.top >= 0 &&
              r.bottom <= innerHeight &&
              node.contains(
                document.elementFromPoint(
                  r.left + r.width / 2,
                  r.top + r.height / 2,
                ),
              ),
          };
        }, choice);
        assert.ok(actual.text.includes(expectedCity));
        assert.ok(
          actual.text.includes(`Current outstanding: ${expectedOutstanding}`),
        );
        assert.equal(actual.selected, 'true');
        assert.equal(actual.activeId, actual.id);
        assert.equal(actual.visible, true);
        return actual;
      };
      await newSale();
      await assertPicker(
        legacy.name,
        'City not provided',
        `₹${(BigInt(legacy.outstandingPaise) / 100n).toLocaleString('en-IN')}.${(BigInt(legacy.outstandingPaise) % 100n).toString().padStart(2, '0')}`,
        legacy.name,
      );
      await press('Escape');
      await assertPicker('जयपुर', `City: ${city}`, '₹0.00');
      await press('Enter');
      await expectActive('Item 1');
      await type(fixtures[0].name);
      await press('Enter');
      await expectActive('Packs 1');
      await press('Tab');
      await replace('25');
      await fill('Received now (₹)', '25.00');
      await press('F8');
      await until(
        () =>
          execute(
            () => !!document.querySelector('[data-testid="invoice-print"]'),
          ),
        'City invoice did not save',
      );
      state = await native('bootstrap');
      const summary = state.invoices.find((row) => row.partyName === name);
      const invoice = await native('get_invoice', { id: summary.id });
      const originalHistory = await native('invoice_history', {
        id: invoice.id,
      });
      assert.equal(invoice.totalPaise, '10500');
      assert.equal(invoice.balancePaise, '8000');
      assert.equal(invoice.partyAddress, address);
      await click(await button('Parties'));
      await click(await button(`Select Party ${name}`));
      await click(await button(`Edit City for ${name}`));
      await fill('City (optional)', 'વડોદરા — उदयपुर');
      await click(await button('Save City'));
      await until(
        () => execute(() => !document.querySelector('[role="dialog"]')),
        'Native City maintenance did not complete',
      );
      party = (await native('bootstrap')).parties.find(
        (row) => row.id === party.id,
      );
      assert.equal(party.city, 'વડોદરા — उदयपुर');
      assert.equal(party.address, address);
      assert.equal(party.phone, '0000000087');
      assert.equal(party.name, name);
      assert.deepEqual(
        await native('get_invoice', { id: invoice.id }),
        invoice,
      );
      assert.deepEqual(
        await native('invoice_history', { id: invoice.id }),
        originalHistory,
      );
      await newSale();
      await assertPicker('उदयपुर', 'City: વડોદરા — उदयपुर', '₹80.00');
      await screenshot('party-city-keyboard-native');
      await press('Escape');
      await click(await button('Payment-In'));
      await choose('Party', party.id);
      await fill('Receipt amount (₹)', '30.00');
      await fill('Reference', 'Synthetic City receipt');
      await fill(`Allocate to ${invoice.invoiceNumber}`, '30.00');
      await click(await button('Save receipt'));
      await until(
        () =>
          execute(() =>
            [...document.querySelectorAll('[role="status"]')].some((node) =>
              node.textContent.includes('saved: ₹30.00'),
            ),
          ),
        'Native City receipt did not complete',
      );
      await newSale();
      await assertPicker('उदयपुर', 'City: વડોદરા — उदयपुर', '₹50.00');
      assert.equal(
        (await native('bootstrap')).parties.find((row) => row.id === party.id)
          .outstandingPaise,
        '5000',
      );
      await press('Escape');
      await click(await button('Payment-In'));
      const receipt = (
        await native('list_payments', {
          filter: {
            partyId: party.id,
            fromDate: null,
            toDate: null,
            offset: 0,
            limit: 100,
          },
        })
      ).rows.find((row) => row.reference === 'Synthetic City receipt');
      assert.ok(receipt);
      const reverse = await until(
        () =>
          execute((id) => {
            const identity = [
              ...document.querySelectorAll('.receipt-id-tag'),
            ].find(
              (node) => node.getAttribute('aria-label') === `Receipt ID ${id}`,
            );
            return [
              ...(identity?.closest('tr')?.querySelectorAll('button') ?? []),
            ].find(
              (node) => node.textContent.trim() === 'Reverse' && !node.disabled,
            );
          }, receipt.id),
        'Native City receipt row unavailable',
      );
      await click(reverse);
      await fill('Reason for reversal', 'Synthetic City acceptance correction');
      await click(await button('Reverse receipt'));
      await until(
        () =>
          execute(() =>
            [...document.querySelectorAll('[role="status"]')].some((node) =>
              node.textContent.includes('Receipt reversed'),
            ),
          ),
        'Native City reversal did not complete',
      );
      await newSale();
      await assertPicker('उदयपुर', 'City: વડોદરા — उदयपुर', '₹80.00');
      await press('Tab');
      await expectActive('Item 1');
      await type(fixtures[0].name);
      await press('Enter');
      await fill('Qty 1', '50');
      await fill('Received now (₹)', '10.00');
      await until(async () => {
        const draft = (await native('bootstrap')).draft;
        return (
          draft?.partyId === party.id &&
          draft.lines[0].qty === '50' &&
          draft.receivedPaise === '1000' &&
          draft.editorState?.lines[0].qty === '50'
        );
      }, 'Native City draft was not fully flushed');
      const draft = (await native('bootstrap')).draft;
      await native('update_party_city', {
        input: { partyId: party.id, city: 'Surat — સુરત' },
      });
      await native('plugin:window|close', { label: 'main' });
      const closeExit = await keepDraftAndWaitForCleanExit(
        'Party City working draft',
      );
      await stop();
      await start();
      await click(await button('Resume draft'));
      await expectActive('Party');
      const restarted = await native('bootstrap');
      assert.deepEqual(restarted.draft, draft);
      assert.equal(
        restarted.parties.find((row) => row.id === party.id).city,
        'Surat — સુરત',
      );
      await assertPicker('સુરત', 'City: Surat — સુરત', '₹80.00');
      await press('Enter');
      await expectActive('Item 1');
      await screenshot('party-city-draft-restored-native');
      await press('F8');
      await until(
        () =>
          execute(
            () => !!document.querySelector('[data-testid="invoice-print"]'),
          ),
        'Native City restored draft did not save',
      );
      const final = await native('bootstrap');
      assert.equal(final.draft, null);
      const next = final.invoices.find(
        (row) => row.partyName === name && row.id !== invoice.id,
      );
      const nextInvoice = await native('get_invoice', { id: next.id });
      assert.equal(nextInvoice.partyId, party.id);
      assert.equal(nextInvoice.totalPaise, '21000');
      assert.equal(nextInvoice.receivedPaise, '1000');
      assert.equal(nextInvoice.balancePaise, '20000');
      assert.deepEqual(
        await native('get_invoice', { id: invoice.id }),
        invoice,
      );
      assert.deepEqual(
        await native('invoice_history', { id: invoice.id }),
        originalHistory,
      );
      assert.equal((await native('health')).schemaVersion, 11);
      return {
        partyId: party.id,
        unicodeCity: city,
        maintainedCity: 'વડોદરા — उदयपुर',
        restartedCity: 'Surat — સુરત',
        outstandingPaise: ['8000', '5000', '8000'],
        legacyCityBlank: true,
        nativeKeyboardAndActiveDescendant: true,
        immutableInvoiceAndHistory: true,
        restoredDraft: {
          partyId: draft.partyId,
          qty: draft.lines[0].qty,
          receivedPaise: draft.receivedPaise,
        },
        restoredInvoice: {
          id: nextInvoice.id,
          totalPaise: nextInvoice.totalPaise,
          receivedPaise: nextInvoice.receivedPaise,
          balancePaise: nextInvoice.balancePaise,
        },
        closeExit,
      };
    },
  );
  await check(
    'Issue 3 native quick-create search prefill, originating row, cancellation, draft restart and exact invoice',
    async () => {
      const before = await native('bootstrap');
      // WebDriver commands share one session and must complete in sequence.
      const oldInvoices = [];
      for (const row of before.invoices)
        oldInvoices.push(await native('get_invoice', { id: row.id }));
      const existingItem = before.items.find(
        (row) => row.name === fixtures[0].name,
      );
      assert.ok(existingItem);
      const value = async (label) => {
        const node = await field(label);
        return command('GET', `/element/${node[elementKey]}/property/value`);
      };
      const closed = () =>
        until(
          () => execute(() => !document.querySelector('[role="dialog"]')),
          'Quick create dialog did not close',
        );
      await newSale();
      await click(await button('+ Add Party'));
      await expectActive('Party name');
      assert.equal(await value('Party name'), '');
      await click(await button('Cancel'));
      await expectActive('Party');
      const partyName = 'Synthetic Quick Party — શ્રી ट्रेडिंग';
      await replace(`  ${partyName}  `);
      await click(await button('+ Add new Party'));
      await expectActive('Party name');
      assert.equal(await value('Party name'), partyName);
      await replace('Discarded synthetic dialog edits');
      await press('Escape');
      await expectActive('Party');
      assert.equal(await value('Party'), `  ${partyName}  `);
      assert.equal(
        (await native('bootstrap')).parties.length,
        before.parties.length,
      );
      await press('n', 'Alt');
      await expectActive('Party name');
      assert.equal(await value('Party name'), partyName);
      await fill('City (optional)', 'Example City');
      await screenshot('quick-party-name-prefill-native');
      await click(await button('Create Party'));
      await closed();
      await expectActive('Item 1');
      let state = await native('bootstrap');
      const party = state.parties.find((row) => row.name === partyName);
      assert.ok(party);
      assert.equal(party.city, 'Example City');
      assert.equal(state.parties.length, before.parties.length + 1);
      await press('F2');
      await expectActive('Party');
      await replace(partyName);
      await press('n', 'Alt');
      await expectActive('Party name');
      await click(await button('Create Party'));
      await until(
        () =>
          execute(() =>
            [...document.querySelectorAll('[role="alert"]')].some((node) =>
              node.textContent.includes('already exists'),
            ),
          ),
        'Quick create duplicate Party was not refused',
      );
      assert.equal(
        (await native('bootstrap')).parties.length,
        before.parties.length + 1,
      );
      await press('Escape');
      await expectActive('Party');
      await press('Enter');
      await expectActive('Item 1');
      const amounts = [
        { packs: '2', qty: '25', rate: '9.99' },
        { packs: '', qty: '7', rate: '5.00' },
        { packs: '3', qty: '11', rate: '6.01' },
      ];
      for (const [index, row] of amounts.entries()) {
        await expectActive(`Item ${index + 1}`);
        await replace(fixtures[0].name);
        await press('Enter');
        await fill(`Packs ${index + 1}`, row.packs);
        await fill(`Qty ${index + 1}`, row.qty);
        await fill(`Rate ${index + 1}`, row.rate);
        if (index < amounts.length - 1) await press('Enter');
      }
      await fill('Discount', '1.23');
      await fill('Received now (₹)', '10.00');
      await fill(
        'Notes (optional)',
        'Retain synthetic quick-create draft values',
      );
      await until(async () => {
        const d = (await native('bootstrap')).draft;
        return (
          d?.lines.length === 3 &&
          d.editorState?.lines.map((row) => row.rate).join('|') ===
            '9.99|5.00|6.01' &&
          d.receivedPaise === '1000' &&
          d.discount.value === '123'
        );
      }, 'Original quick-create draft values were not flushed');
      const originalKey = (await native('bootstrap')).draft.idempotencyKey;
      // Reach the existing row through normal entry navigation before clicking.
      // WebDriver's automatic click-scroll alone can place it under sticky ths.
      await press('F2');
      await expectActive('Party');
      for (const label of ['Bill date', 'Due date (optional)']) {
        await press('Tab');
        await expectActive(label);
      }
      // Focus Mode keeps the collapsed Party history keyboard-accessible.
      await press('Tab');
      await until(
        () =>
          execute(() => {
            const summary = document.querySelector(
              'details.billing-party-history > summary',
            );
            return (
              summary !== null &&
              document.activeElement === summary &&
              summary.textContent.trim() === 'Recent Party invoices' &&
              !summary.parentElement.open
            );
          }),
        'Keyboard focus did not reach the collapsed Recent Party invoices control',
      );
      for (const label of ['Item 1', 'Packs 1', 'Qty 1', 'Rate 1']) {
        await press('Tab');
        await expectActive(label);
      }
      await press('Enter');
      await expectActive('Item 2');
      await click(await field('Item 2'));
      await press('n', 'Alt');
      await expectActive('Item name');
      assert.equal(await value('Item name'), '');
      await press('Escape');
      await expectActive('Item 2');
      const itemName = 'Synthetic Quick Item — सामान';
      await replace(`  ${itemName}  `);
      await press('Enter');
      await expectActive('Item name');
      assert.equal(await value('Item name'), itemName);
      await fill('Unit', 'kg');
      await press('Escape');
      await expectActive('Item 2');
      assert.equal(await value('Item 2'), `  ${itemName}  `);
      await press('n', 'Alt');
      await expectActive('Item name');
      assert.equal(await value('Item name'), itemName);
      assert.equal(await value('Unit'), 'pcs');
      assert.equal(await value('Sale rate (₹)'), '0.00');
      await fill('Sale rate (₹)', '-1');
      await click(await button('Create Item'));
      await until(
        () => execute(() => !!document.querySelector('[role="alert"]')),
        'Quick-create invalid rate was not refused',
      );
      assert.equal(await value('Item name'), itemName);
      assert.equal(
        (await native('bootstrap')).items.length,
        before.items.length,
      );
      await fill('Sale rate (₹)', '7.77');
      await screenshot('quick-item-row-two-prefill-native');
      await click(await button('Create Item'));
      await closed();
      await expectActive('Packs 2');
      assert.equal(await value('Qty 2'), '7');
      assert.equal(await value('Rate 2'), '7.77');
      assert.equal(await value('Rate 1'), '9.99');
      assert.equal(await value('Rate 3'), '6.01');
      assert.equal(await value('Packs 1'), '2');
      assert.equal(await value('Packs 3'), '3');
      await until(async () => {
        const d = (await native('bootstrap')).draft;
        return (
          d?.editorState?.lines.map((row) => row.rate).join('|') ===
          '9.99|7.77|6.01'
        );
      }, 'Created Item was not committed to the same working draft');
      state = await native('bootstrap');
      const item = state.items.find((row) => row.name === itemName);
      assert.ok(item);
      assert.equal(state.items.length, before.items.length + 1);
      const draft = state.draft;
      assert.equal(draft.idempotencyKey, originalKey);
      assert.equal(draft.partyId, party.id);
      assert.deepEqual(
        draft.lines.map((row) => row.itemId),
        [existingItem.id, item.id, existingItem.id],
      );
      await native('plugin:window|close', { label: 'main' });
      const closeExit = await keepDraftAndWaitForCleanExit(
        'Quick create working draft',
      );
      await stop();
      await start();
      await click(await button('Resume draft'));
      await expectActive('Party');
      assert.deepEqual((await native('bootstrap')).draft, draft);
      // Close the search before Tab so a visible match cannot accept/focus Item 1.
      await press('Escape');
      await press('Tab');
      await expectActive('Bill date');
      await until(
        async () => (await value('Party')) === partyName,
        'Restored quick-create Party name changed',
      );
      assert.deepEqual((await native('bootstrap')).draft, draft);
      assert.equal(await value('Item 2'), itemName);
      assert.equal(await value('Rate 1'), '9.99');
      assert.equal(await value('Rate 3'), '6.01');
      await press('F8');
      await until(
        () =>
          execute(
            () => !!document.querySelector('[data-testid="invoice-print"]'),
          ),
        'Quick-create restored invoice did not save',
      );
      state = await native('bootstrap');
      assert.equal(state.draft, null);
      assert.equal(state.invoices.length, before.invoices.length + 1);
      const saved = await native('get_invoice', {
        id: state.invoices.find((row) => row.partyName === partyName).id,
      });
      assert.equal(saved.totalPaise, '75099');
      assert.equal(saved.receivedPaise, '1000');
      assert.equal(saved.balancePaise, '74099');
      assert.deepEqual(
        saved.lines.map((row) => row.finalQty),
        ['50', '7', '33'],
      );
      assert.equal(saved.partyId, party.id);
      for (const invoice of oldInvoices)
        assert.deepEqual(
          await native('get_invoice', { id: invoice.id }),
          invoice,
        );
      const pdfs = [];
      for (const paper of ['A5'])
        pdfs.push(await pdf(saved, paper, 'quick-create'));
      return {
        partyId: party.id,
        itemId: item.id,
        partyName,
        itemName,
        blankSeparateCreate: true,
        liveQueryPrefilled: true,
        duplicateRefused: true,
        cancellationPreservesSource: true,
        originatingRow: 2,
        packsFocus: true,
        draftKey: originalKey,
        otherRowsUnchanged: true,
        originalInvoicesUnchanged: true,
        invoice: {
          id: saved.id,
          totalPaise: saved.totalPaise,
          receivedPaise: saved.receivedPaise,
          balancePaise: saved.balancePaise,
        },
        closeExit,
        pdfs,
      };
    },
  );
  await check(
    'Customer backup and manual opening: native pickers, allocations, reversal, in-app switch and restart',
    () =>
      workspaceToolsAcceptance({
        native,
        click,
        button,
        fill,
        field,
        choose,
        execute,
        until,
        selectNativeFolder,
        screenshot,
        start,
        stop,
        output,
        report,
      }),
  );
  await check(
    'Phase 1C native verified online backup and isolated restore with manifest and unchanged live profile',
    async () => {
      const destinationDirectory = resolve(output, 'verified-backup');
      const restoreProfileDirectory = resolve(
        output,
        'restored-synthetic-profile',
      );
      const before = await native('bootstrap');
      const receiptsBefore = await native('list_payments', {
        filter: {
          partyId: null,
          fromDate: null,
          toDate: null,
          offset: 0,
          limit: 200,
        },
      });
      const backup = await native('create_backup', { destinationDirectory });
      assert.equal(backup.manifest.schemaVersion, 11);
      assert.ok(backup.manifest.databaseBytes > 0);
      assert.match(backup.manifest.databaseSha256, /^[a-f0-9]{64}$/);
      assert.deepEqual(
        await native('validate_backup', {
          backupDirectory: destinationDirectory,
        }),
        backup.manifest,
      );
      const restored = await native('restore_backup', {
        backupDirectory: destinationDirectory,
        destinationDirectory: restoreProfileDirectory,
        confirmation: 'RESTORE TO NEW TEST PROFILE',
      });
      assert.deepEqual(restored.manifest, backup.manifest);
      assert.deepEqual(await native('bootstrap'), before);
      assert.deepEqual(
        await native('list_payments', {
          filter: {
            partyId: null,
            fromDate: null,
            toDate: null,
            offset: 0,
            limit: 200,
          },
        }),
        receiptsBefore,
      );
      assert.equal((await native('health')).integrity, 'ok');
      assert.equal((await native('health')).foreignKeyViolations, 0);
      report.restoreProfileDirectory =
        report.ownerBackupRestoredProfileDirectory ?? restoreProfileDirectory;
      report.restoreBackupDirectory = destinationDirectory;
      report.restoreBackupSha256 = backup.manifest.databaseSha256;
      report.restoreExpected = {
        invoiceCount: before.invoices.length,
        businessName: before.business.name,
        receiptCount: receiptsBefore.totalRows,
      };
      await click(await button('Settings'));
      await screenshot('backup-restore-native');
      return {
        backupDirectory: destinationDirectory,
        restoreProfileDirectory,
        manifest: backup.manifest,
        liveProfileUnchanged: true,
        expectedRestoredData: report.restoreExpected,
      };
    },
  );
  await check(
    retiredIpcOnly
      ? 'Retired legacy JSON import IPC is absent from the production-feature QA binary'
      : 'Native supported imported records, unified Sales and Payments, reversal, restart and schema-11 recovery',
    async () => {
      assert.ok(
        application?.pid,
        'Migration acceptance requires an owned native application',
      );
      const originalDirectory = process.env.XL_WINDOWS_PROFILE_DIR;
      assert.ok(
        originalDirectory,
        'Focused migration requires an explicitly isolated profile',
      );
      // The import entry was intentionally retired; verify GUI and live IPC
      // only against a newly built, isolated production-feature QA binary.
      const assertNoImportEntry = async () => {
        assert.equal(
          await execute(
            () =>
              [...document.querySelectorAll('button, a')].some((node) =>
                /^(Import Existing Data|Browse for legacy JSON|Validate and preview import|Import into new profile)$/.test(
                  node.textContent.trim(),
                ),
              ) ||
              !!document.querySelector('[aria-label="Legacy import preview"]'),
          ),
          false,
          'Retired legacy JSON import GUI must remain absent',
        );
      };
      await assertNoImportEntry();
      await click(await button('Settings'));
      await assertNoImportEntry();
      const pointerPath = resolve(originalDirectory, 'xl-active-profile.json');
      const readPointer = () =>
        readFile(pointerPath).catch((error) => {
          if (error.code === 'ENOENT') return null;
          throw error;
        });
      const originalPointer = await readPointer();
      const expectedDatabasePath = await validatedProfile(
        originalDirectory,
        false,
      );
      const nativeHealth = await native('health');
      assert.equal(
        await realpath(nativeHealth.databasePath),
        await realpath(expectedDatabasePath),
      );
      const retiredImportIpcAbsence = [];
      // Probe input-taking commands first so an old binary fails before the
      // argument-free picker. Never supply a real source or import confirmation.
      for (const name of [
        'preview_legacy_import',
        'import_legacy',
        'select_legacy_backup',
      ]) {
        const result = await execute(async (name) => {
          let timer;
          try {
            return await Promise.race([
              window.__TAURI_INTERNALS__.invoke(name, { input: null }).then(
                () => ({ status: 'resolved' }),
                (error) => ({ status: 'rejected', message: String(error) }),
              ),
              new Promise((_, reject) => {
                timer = setTimeout(
                  () => reject(new Error(`Retired IPC ${name} timed out`)),
                  3_000,
                );
              }),
            ]);
          } finally {
            clearTimeout(timer);
          }
        }, name);
        assert.equal(
          result.status,
          'rejected',
          `Retired IPC ${name} unexpectedly resolved`,
        );
        assert.equal(
          result.message,
          `Command ${name} not found`,
          `Retired IPC ${name} must be unknown, not fail input validation: ${result.message}`,
        );
        retiredImportIpcAbsence.push({ command: name, ...result });
      }
      report.importedRecordsCoverage.retiredImportIpcAbsence =
        retiredImportIpcAbsence;
      if (retiredIpcOnly) {
        return {
          retiredImportIpcAbsence,
          financeChecks: 'NOT_RUN',
          historicalFinanceEvidence:
            report.importedRecordsCoverage.historicalFinanceEvidence,
        };
      }
      const paymentFilter = {
        partyId: null,
        fromDate: null,
        toDate: null,
        offset: 0,
        limit: 200,
      };
      const original = await native('bootstrap');
      const originalReceipts = await native('list_payments', {
        filter: paymentFilter,
      });
      const sourcePath = resolve(output, 'independent-legacy-synthetic.json');
      const parent = resolve(output, 'native-synthetic-imports');
      await mkdir(parent);
      // Fictional source snapshots, independent of Desktop financial calculation.
      const envelope = JSON.parse(buildLegacySyntheticBackup());
      const replaceCollection = (name, records) => {
        const entry = envelope.payload.records.find((row) => row.key === name);
        assert.ok(entry, `Missing synthetic source collection ${name}`);
        entry.value = JSON.stringify(records);
      };
      replaceCollection('shop4_parties', [
        { id: 'p1', name: 'Synthetic Legacy Customer', openingBal: 2500 },
      ]);
      const sourceInvoice = (id, invoiceNo, total, extra = {}) => ({
        id,
        invoiceNo,
        date: '2026-10-09',
        partyId: 'p1',
        partyName: 'Synthetic Legacy Customer',
        status: 'active',
        subtotal: total,
        discount: 0,
        taxAmt: 0,
        total,
        paid: 0,
        balance: total,
        payments: [],
        items: [
          {
            itemId: 'i1',
            name: 'Synthetic saved Item',
            qty: 1,
            rate: total,
            amt: total,
          },
        ],
        ...extra,
      });
      replaceCollection('shop4_invoices', [
        sourceInvoice('native-old-1', 'LEGACY-ACTIVE-1', 10000, {
          paid: 4000,
          balance: 6000,
          payments: [
            {
              id: 'native-cash-1',
              date: '2026-10-09',
              amt: 3000,
              mode: 'Cash',
              note: 'Synthetic original receipt',
            },
            {
              id: 'native-discount-1',
              date: '2026-10-09',
              amt: 1000,
              mode: 'Discount',
              note: 'Synthetic settlement adjustment',
            },
          ],
          items: [
            {
              itemId: 'missing-source-item',
              name: 'Synthetic saved orphan Item',
              qty: 1,
              rate: 10000,
              amt: 10000,
            },
          ],
        }),
        sourceInvoice('native-old-2', 'LEGACY-ACTIVE-2', 2000),
        sourceInvoice('native-old-cancelled', 'LEGACY-CANCELLED-1', 30, {
          status: 'cancelled',
          cancelledAt: '2026-10-10T12:00:00.000Z',
        }),
      ]);
      const signed = {
        format: envelope.format,
        version: envelope.version,
        createdAt: envelope.createdAt,
        payload: envelope.payload,
      };
      const sourceBytes = JSON.stringify({
        ...signed,
        checksum: {
          algorithm: 'SHA-256',
          value: createHash('sha256')
            .update(JSON.stringify(signed), 'utf8')
            .digest('hex'),
        },
      });
      await writeFile(sourcePath, sourceBytes, {
        encoding: 'utf8',
        flag: 'wx',
      });
      const cutoffDate = new Date(Date.now() + 19_800_000)
        .toISOString()
        .slice(0, 10);
      const bridgePath = process.env.XL_WINDOWS_ACCEPTANCE_BRIDGE;
      const { preview, importedResult, replay } = await withMigrationBridge(
        {
          bridgePath,
          profileDirectory: originalDirectory,
          evidenceDirectory: output,
          expectedDatabasePath,
          syntheticOptIn: process.env.XL_WINDOWS_ACCEPTANCE_SYNTHETIC,
        },
        async (bridge) => {
          const preview = await bridge('preview_legacy_import', {
            input: {
              sourcePath,
              cutoffDate,
              independentOpeningsApproved: true,
            },
          });
          assert.deepEqual(preview.errors, []);
          assert.equal(preview.openingTotalPaise, '250000');
          assert.equal(preview.invoiceOutstandingPaise, '800000');
          assert.equal(preview.sourceTotalPaise, '1200000');
          assert.equal(preview.sourcePaidPaise, '300000');
          assert.equal(preview.settlementDiscountPaise, '100000');
          assert.equal(preview.invoiceCount, 3);
          assert.equal(preview.paymentCount, 1);
          assert.equal(preview.cancelledCount, 1);
          const input = {
            sourcePath,
            cutoffDate,
            sourceSha256: preview.sourceSha256,
            destinationParent: parent,
            confirmation: 'IMPORT INTO NEW PROFILE',
            syntheticOnly: true,
            independentOpeningsApproved: true,
          };
          const importedResult = await bridge('import_legacy', { input });
          assert.equal(
            await realpath(dirname(importedResult.directory)),
            await realpath(parent),
          );
          await validatedProfile(importedResult.directory, true);
          const marker = JSON.parse(
            await readFile(
              resolve(importedResult.directory, 'xl-imported-profile.json'),
              'utf8',
            ),
          );
          assert.equal(marker.sourceSha256, preview.sourceSha256);
          assert.equal(marker.batchId, importedResult.batchId);
          assert.ok(marker.batchId);
          const replay = await bridge('import_legacy', { input });
          assert.deepEqual(
            replay,
            importedResult,
            'Import retry must return the same completed profile',
          );
          return { preview, importedResult, replay };
        },
      );
      report.environment.migrationBridge = {
        path: bridgePath,
        sha256: createHash('sha256')
          .update(await readFile(bridgePath))
          .digest('hex'),
        database: expectedDatabasePath,
        syntheticOnly: true,
        transport: 'test-support CLI JSON lines; no production import IPC',
      };
      const importedDirectory = importedResult.directory;
      assert.deepEqual(
        await readdir(parent),
        [importedDirectory.split(/[\\/]/).at(-1)],
        'Replay must not create a duplicate imported profile',
      );
      assert.deepEqual(
        await native('bootstrap'),
        original,
        'Import must leave original database unchanged',
      );
      assert.deepEqual(
        await native('list_payments', { filter: paymentFilter }),
        originalReceipts,
      );
      assert.deepEqual(
        await readPointer(),
        originalPointer,
        'Test seeding must not select an active profile',
      );
      assert.equal(await readFile(sourcePath, 'utf8'), sourceBytes);
      await screenshot('native-import-entry-absent');
      let importedState;
      let importedReceipts;
      let recoveredDirectory;
      try {
        await stop();
        // Explicit inspection protects the real installed shortcut/app-data folder.
        await start({ profileDirectory: importedDirectory, imported: true });
        const imported = await native('bootstrap');
        assert.equal(imported.parties.length, 1);
        assert.equal(imported.items.length, 1);
        assert.equal(imported.invoices.length, 3);
        const party = imported.parties[0];
        const item = imported.items[0];
        const old = imported.invoices.find(
          (row) => row.invoiceNumber === 'LEGACY-ACTIVE-1',
        );
        assert.ok(old?.imported);
        assert.equal(old.totalPaise, '1000000');
        assert.equal(old.receivedPaise, '300000');
        assert.equal(old.balancePaise, '600000');
        assert.equal(party.outstandingPaise, '1050000');
        const openings = await native('list_opening_receivables', {
          partyId: party.id,
        });
        assert.equal(openings.length, 1);
        assert.equal(openings[0].amountPaise, '250000');
        const historicalReceipts = await native('list_payments', {
          filter: paymentFilter,
        });
        assert.equal(historicalReceipts.totalRows, 1);
        assert.equal(historicalReceipts.activeTotalPaise, '300000');
        assert.equal(historicalReceipts.rows[0].imported, true);
        assert.equal(
          historicalReceipts.rows[0].allocations[0].invoiceId,
          old.id,
        );
        const archiveFilter = {
          search: '',
          collection: null,
          offset: 0,
          limit: 200,
        };
        const archive = await native('legacy_archive', {
          filter: archiveFilter,
        });
        assert.equal(archive.totalRows, preview.archiveCount);
        assert.equal(
          archive.rows.filter((row) => row.collection === 'invoices').length,
          3,
        );
        const sourceSnapshots = await Promise.all(
          imported.invoices.map((row) => native('get_invoice', { id: row.id })),
        );
        // Current allocations may change received/balance, never source snapshots.
        const immutable = (invoice) => {
          const snapshot = { ...invoice };
          delete snapshot.receivedPaise;
          delete snapshot.balancePaise;
          return snapshot;
        };
        const assertSourcePreserved = async () => {
          for (const snapshot of sourceSnapshots)
            assert.deepEqual(
              immutable(await native('get_invoice', { id: snapshot.id })),
              immutable(snapshot),
            );
          assert.deepEqual(
            await native('legacy_archive', { filter: archiveFilter }),
            archive,
          );
          assert.deepEqual(
            await native('list_opening_receivables', { partyId: party.id }),
            openings,
          );
          const receipts = await native('list_payments', {
            filter: paymentFilter,
          });
          assert.deepEqual(
            receipts.rows.find(
              (row) => row.id === historicalReceipts.rows[0].id,
            ),
            historicalReceipts.rows[0],
          );
        };
        await click(await button('Show navigation'));
        await click(await button('Old Import Records'));
        for (const number of [
          'LEGACY-ACTIVE-1',
          'LEGACY-ACTIVE-2',
          'LEGACY-CANCELLED-1',
        ])
          assert.ok(await button(`View ${number}`));
        await click(await button('View LEGACY-ACTIVE-1'));
        await until(
          () =>
            execute(
              () =>
                document
                  .querySelector('[aria-label="Historical source snapshot"]')
                  ?.textContent.includes('Synthetic saved orphan Item') &&
                document.body.textContent.includes('Read-only archive'),
            ),
          'Read-only Old Import Records snapshot missing',
        );
        await screenshot('native-old-import-records');
        await click(await button('Close snapshot'));
        await click(await button('Sales'));
        await fill('Search invoices', 'LEGACY-');
        for (const number of [
          'LEGACY-ACTIVE-1',
          'LEGACY-ACTIVE-2',
          'LEGACY-CANCELLED-1',
        ])
          assert.ok(await button(`Open invoice ${number}`));
        await click(await button('Open invoice LEGACY-ACTIVE-1'));
        for (const name of ['Edit Invoice', 'Cancel invoice'])
          assert.equal(
            await execute((node) => node.disabled, await button(name)),
            true,
          );
        assert.equal(
          await execute(() =>
            document
              .querySelector('[data-testid="invoice-print"]')
              ?.textContent.includes('Settlement discount (non-cash)'),
          ),
          true,
        );
        await screenshot('native-imported-invoice-detail');
        await pdf(
          await native('get_invoice', { id: old.id }),
          'A5',
          'imported-history',
          { fixedA5: true },
        );
        await click(await button('Payment-In'));
        await choose('Party', party.id);
        await until(
          () =>
            execute((id) => {
              const identity = [
                ...document.querySelectorAll('.receipt-id-tag'),
              ].find(
                (node) =>
                  node.getAttribute('aria-label') === `Receipt ID ${id}`,
              );
              const reverse = [
                ...(identity?.closest('tr')?.querySelectorAll('button') ?? []),
              ].find((node) => node.textContent.trim() === 'Reverse');
              return reverse?.disabled === true;
            }, historicalReceipts.rows[0].id),
          'Imported receipt reversal must be restricted',
        );
        await fill('Receipt amount (₹)', '500.00');
        await fill('Reference', 'Native imported partial');
        await fill('Allocate to LEGACY-ACTIVE-1', '500.00');
        await click(await button('Save receipt'));
        await until(
          async () =>
            (await native('bootstrap')).parties[0].outstandingPaise ===
            '1000000',
          'Native partial receipt did not reduce imported debt',
        );
        const invoice = await native('create_invoice', {
          input: {
            idempotencyKey: 'native-new-3000',
            partyId: party.id,
            invoiceDate: cutoffDate,
            dueDate: null,
            notes: 'Synthetic current Sale after migration',
            lines: [
              { itemId: item.id, packs: '', qty: '1', ratePaise: '300000' },
            ],
            discount: { kind: 'AMOUNT', value: '0' },
            receivedPaise: '0',
            paymentMethod: 'Cash',
          },
        });
        assert.equal(
          (await native('bootstrap')).parties[0].outstandingPaise,
          '1300000',
        );
        assert.ok(
          !imported.invoices.some(
            (row) => row.invoiceNumber === invoice.invoiceNumber,
          ),
          'New invoice number collided with source history',
        );
        await command('POST', '/refresh', {});
        await click(await button('Sales'));
        await fill('Search invoices', '');
        assert.ok(await button(`Open invoice ${invoice.invoiceNumber}`));
        assert.ok(await button('Open invoice LEGACY-ACTIVE-1'));
        await screenshot('native-unified-sales');
        await click(await button('Payment-In'));
        await choose('Party', party.id);
        await fill('Receipt amount (₹)', '4000.00');
        await fill('Reference', 'Native imported and current settlement');
        await fill('Allocate to LEGACY-ACTIVE-1', '2500.00');
        await fill(`Allocate to ${invoice.invoiceNumber}`, '1500.00');
        await click(await button('Save receipt'));
        await until(
          async () =>
            (await native('bootstrap')).parties[0].outstandingPaise ===
            '900000',
          'Multi-invoice GUI receipt did not reconcile',
        );
        const mixed = (
          await native('list_payments', { filter: paymentFilter })
        ).rows.find(
          (row) => row.reference === 'Native imported and current settlement',
        );
        assert.ok(mixed);
        assert.equal(mixed.allocations.length, 2);
        await screenshot('native-unified-payments');
        const reverse = await until(
          () =>
            execute((id) => {
              const identity = [
                ...document.querySelectorAll('.receipt-id-tag'),
              ].find(
                (node) =>
                  node.getAttribute('aria-label') === `Receipt ID ${id}`,
              );
              return [
                ...(identity?.closest('tr')?.querySelectorAll('button') ?? []),
              ].find(
                (node) =>
                  node.textContent.trim() === 'Reverse' && !node.disabled,
              );
            }, mixed.id),
          'New mixed receipt reversal control missing',
        );
        await click(reverse);
        await fill('Reason for reversal', 'Synthetic native unified reversal');
        await click(await button('Reverse receipt'));
        await until(
          async () =>
            (await native('bootstrap')).parties[0].outstandingPaise ===
            '1300000',
          'Audited reversal did not restore invoice balances',
        );
        const reportFilter = {
          partyId: party.id,
          fromDate: null,
          toDate: null,
          asOfDate: '2099-01-01',
          offset: 0,
          limit: 200,
        };
        const sales = await native('financial_report', {
          filter: { ...reportFilter, kind: 'SALES' },
        });
        assert.equal(sales.debitPaise, '1500000');
        assert.equal(sales.totalRows, 3);
        const historicalSales = await native('financial_report', {
          filter: {
            ...reportFilter,
            kind: 'SALES',
            fromDate: '2026-10-09',
            toDate: '2026-10-09',
          },
        });
        assert.equal(historicalSales.debitPaise, '1200000');
        assert.equal(historicalSales.totalRows, 2);
        const receivables = await native('financial_report', {
          filter: { ...reportFilter, kind: 'RECEIVABLES' },
        });
        assert.equal(receivables.balancePaise, '1300000');
        assert.equal(
          receivables.rows.filter((row) => row.kind === 'OPENING').length,
          1,
        );
        assert.equal(
          receivables.rows.find((row) => row.kind === 'OPENING').debitPaise,
          '250000',
        );
        assert.ok(
          !receivables.rows.some(
            (row) => row.reference === 'LEGACY-CANCELLED-1',
          ),
        );
        const statement = await native('financial_report', {
          filter: { ...reportFilter, kind: 'STATEMENT' },
        });
        assert.equal(statement.closingBalancePaise, '1300000');
        assert.equal(
          statement.rows.find((row) => row.kind === 'NON_CASH_DISCOUNT')
            .creditPaise,
          '100000',
        );
        importedState = await native('bootstrap');
        importedReceipts = await native('list_payments', {
          filter: paymentFilter,
        });
        assert.equal(
          importedReceipts.activeTotalPaise,
          '350000',
          'Discount and reversed receipt must not count as active cash',
        );
        assert.equal(
          importedReceipts.rows.find((row) => row.id === mixed.id).status,
          'REVERSED',
        );
        await assertSourcePreserved();
        await stop();
        await start({ profileDirectory: importedDirectory, imported: true });
        assert.deepEqual(
          await native('bootstrap'),
          importedState,
          'Unified records must survive native restart',
        );
        assert.deepEqual(
          await native('list_payments', { filter: paymentFilter }),
          importedReceipts,
        );
        await assertSourcePreserved();
        const backup = await native('create_backup', {
          destinationDirectory: resolve(output, 'native-migrated-backup'),
        });
        assert.equal(backup.manifest.schemaVersion, 11);
        recoveredDirectory = resolve(output, 'native-migrated-recovery');
        await native('restore_backup', {
          backupDirectory: backup.directory,
          destinationDirectory: recoveredDirectory,
          confirmation: 'RESTORE TO NEW TEST PROFILE',
        });
        await stop();
        await start({ profileDirectory: recoveredDirectory, imported: true });
        assert.deepEqual(
          await native('bootstrap'),
          importedState,
          'Isolated native restore must preserve unified financial records',
        );
        assert.deepEqual(
          await native('list_payments', { filter: paymentFilter }),
          importedReceipts,
        );
        await assertSourcePreserved();
        assert.equal(await readFile(sourcePath, 'utf8'), sourceBytes);
      } finally {
        await stop();
        await start();
      }
      assert.deepEqual(
        await native('bootstrap'),
        original,
        'Original explicit synthetic database changed after imported/recovered launches',
      );
      assert.deepEqual(
        await native('list_payments', { filter: paymentFilter }),
        originalReceipts,
      );
      assert.deepEqual(await readPointer(), originalPointer);
      report.limitations.push(
        'Historical JSON is seeded only by the test-support CLI into a separate synthetic folder. Retired wizard/picker/confirmation GUI checks are not applicable. GUI activation and normal installed shortcut: NOT_RUN; imported/restored copies use explicit harness arguments and no activation pointer is written. Profile activation is covered by independent profile tests. Removed production IPC absence is checked through live WebView invoke; this scenario requires a newly built isolated production-feature QA binary.',
      );
      return {
        importedDirectory,
        recoveredDirectory,
        sourceSha256: preview.sourceSha256,
        originalProfileUnchanged: true,
        sourceBytesUnchanged: true,
        importedInvoices: 3,
        historicalCashReceipts: 1,
        initialInvoiceOutstandingPaise: '800000',
        approvedIndependentOpeningPaise: '250000',
        finalOutstandingPaise: '1300000',
        activeCashPaise: '350000',
        nonCashSettlementPaise: '100000',
        guiPartialMultiReceiptAndReversal: true,
        historicalDateSales: true,
        oldImportRecordsReadOnly: true,
        importedSourceSnapshotsUnchanged: true,
        fixtureSeed: 'test-support JSON-lines CLI, syntheticOnly:true',
        replaySameProfile: replay.directory === importedDirectory,
        retiredImportGuiAbsent: true,
        activeProfilePointerUnchanged: true,
        nativeRestartAndRecovery: true,
        backupManifestSchemaVersion: 11,
        guiActivation:
          'NOT_RUN: explicit harness profile launch; independent profile tests cover activation',
        retiredImportIpcAbsence,
        normalInstalledShortcut:
          'NOT_RUN: explicit harness relaunch used; no pointer write',
      };
    },
  );
} catch (error) {
  report.checks.push({
    name: 'Acceptance execution prerequisites',
    status: 'FAIL',
    error: error.stack ?? String(error),
  });
  console.error(error.stack ?? error);
} finally {
  if (
    process.env.XL_NATIVE_PRINT_CASE_MATCH &&
    !report.checks.some(
      (entry) =>
        entry.name.includes(process.env.XL_NATIVE_PRINT_CASE_MATCH) &&
        entry.name.startsWith('Final print:') &&
        entry.status !== 'SKIP',
    )
  ) {
    report.checks.push({
      name: 'Selected independent print case was attempted',
      status: 'FAIL',
      error: 'The requested imported-document print check did not execute',
    });
  }
  try {
    await stop();
  } catch (error) {
    report.checks.push({
      name: 'Native test process cleanup',
      status: 'FAIL',
      error: error.stack ?? String(error),
    });
  }
  report.finishedAt = new Date().toISOString();
  report.summary = Object.fromEntries(
    ['PASS', 'FAIL', 'BLOCKED', 'SKIP'].map((status) => [
      status,
      report.checks.filter((entry) => entry.status === status).length,
    ]),
  );
  await mkdir(output, { recursive: true });
  await persistReport();
  console.log(JSON.stringify(report.summary));
  if (report.summary.FAIL || report.summary.BLOCKED) process.exitCode = 1;
}
