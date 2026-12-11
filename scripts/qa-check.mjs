import { spawnSync } from 'node:child_process';
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { arch, platform } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const manifest = ['--manifest-path', 'apps/desktop/src-tauri/Cargo.toml'];
const evidence = 'artifacts/rapid-mvp';
const npm = (...args) => ['npm', ...args];

export function selectLinuxScope(paths) {
  return paths.length > 0 &&
    paths.every((path) =>
      /^(AGENTS\.md|README\.md|CHANGELOG\.md|docs\/.+\.md)$/.test(path),
    )
    ? 'docs'
    : 'full';
}

function git(...args) {
  const result = spawnSync('git', args, {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
  });
  if (result.status !== 0)
    throw new Error(result.stderr?.trim() || `git ${args[0]} failed`);
  return result.stdout;
}

function plan(base) {
  if (!base) return 'full';
  if (!/^[0-9a-f]{40}$/.test(base))
    throw new Error('An exact base commit SHA is required');
  git('merge-base', '--is-ancestor', base, 'HEAD');
  return selectLinuxScope(
    git('diff', '--no-renames', '--name-only', '-z', base, 'HEAD')
      .split('\0')
      .filter(Boolean),
  );
}

// A missing, non-ancestor or unreadable comparison must never reduce coverage.
export function selectHostedScope(
  event,
  requestedScope,
  base,
  readScope = plan,
) {
  if (event === 'workflow_dispatch') {
    if (requestedScope !== 'full' && requestedScope !== 'invoice-scroll')
      throw new Error('Unsupported manual QA scope');
    return requestedScope;
  }
  if (!['push', 'pull_request'].includes(event) || !base) return 'full';
  try {
    return readScope(base) === 'docs' ? 'docs' : 'full';
  } catch {
    console.error('Unable to establish docs-only scope; using full QA.');
    return 'full';
  }
}

function run(command, args, options = {}) {
  const { env = {}, capture } = options;
  console.log(`\n> ${[command, ...args].join(' ')}`);
  const result = spawnSync(command, args, {
    cwd: root,
    env: { ...process.env, ...env },
    stdio: capture ? ['ignore', 'pipe', 'inherit'] : 'inherit',
    encoding: 'utf8',
  });
  if (capture && result.stdout) {
    process.stdout.write(result.stdout);
    writeFileSync(join(root, capture), result.stdout);
  }
  if (result.status !== 0) {
    throw new Error(
      result.error?.message ||
        `${command} exited with ${result.signal ?? result.status}`,
    );
  }
}

function browser(scrollOnly) {
  run('npm', ['run', 'build:bridge']);
  const chromium = spawnSync(
    process.execPath,
    ['-p', "require('playwright').chromium.executablePath()"],
    {
      cwd: root,
      encoding: 'utf8',
    },
  );
  if (chromium.status !== 0)
    throw new Error(
      chromium.stderr?.trim() || 'Playwright Chromium path unavailable',
    );
  const env = {
    XL_SCALE_ACCEPTANCE: '1',
    XL_QA_BRIDGE_PREBUILT: '1',
    PLAYWRIGHT_CHROMIUM_PATH: chromium.stdout.trim(),
  };
  if (scrollOnly) {
    env.XL_SCROLL_DIAGNOSTICS = '1';
    run(
      'npm',
      [
        'run',
        'test:e2e',
        '--',
        'tests/e2e/invoice-scroll.spec.ts',
        '--grep',
        '1366x768 at 150% simulated scaling.*(STANDARD (1|8)|DETAILS 1) rows',
      ],
      { env },
    );
  } else {
    run('npm', ['run', 'test:e2e'], { env });
  }
}

const suites = {
  docs: [['Formatting', npm('run', 'format:check')]],
  core: [
    ['Architecture', npm('run', 'test:architecture')],
    ['Formatting', npm('run', 'format:check')],
    ['Types', npm('run', 'typecheck')],
    ['Lint', npm('run', 'lint')],
    ['Unit tests', npm('test')],
    ['Rust formatting', ['cargo', 'fmt', ...manifest, '--check']],
    ['Rust and SQLite tests', npm('run', 'test:rust')],
    [
      'Clippy',
      [
        'cargo',
        'clippy',
        '--locked',
        ...manifest,
        '--all-targets',
        '--',
        '-D',
        'warnings',
      ],
    ],
    ['Frontend build', npm('run', 'build')],
  ],
  browser: [['Browser acceptance', () => browser(false)]],
  'invoice-scroll': [['Invoice-scroll diagnostics', () => browser(true)]],
  pdf: [
    [
      'PDF inspector tests',
      [
        'python3',
        '-m',
        'unittest',
        'discover',
        '-s',
        'tests/e2e',
        '-p',
        'test_verify_pdf_evidence.py',
      ],
    ],
    [
      'Independent PDF inspection',
      ['python3', 'tests/e2e/verify_pdf_evidence.py'],
    ],
  ],
  scale: [
    [
      'Audited data-scale drill',
      (source) => {
        const dir = join(evidence, 'performance');
        mkdirSync(join(root, dir), { recursive: true });
        writeFileSync(
          join(root, dir, 'identity.txt'),
          `Source: ${source}; OS: ${platform()}; architecture: ${arch()}; build: release; synthetic-only\n`,
        );
        run(
          'cargo',
          [
            'test',
            '--locked',
            '--release',
            ...manifest,
            '--test',
            'performance',
            '--',
            '--ignored',
            '--nocapture',
          ],
          {
            capture: join(dir, 'backend-scale.log'),
          },
        );
      },
    ],
  ],
};

function verify(suite) {
  const source = git('rev-parse', 'HEAD').trim();
  if (git('status', '--porcelain', '--untracked-files=normal')) {
    throw new Error('Use a clean checkout to publish exact-source QA evidence');
  }
  const startedAt = new Date().toISOString();
  const checks = suites[suite].map(([name]) => ({ name, outcome: 'skipped' }));
  const report = {
    version: 1,
    source,
    suite,
    platform: platform(),
    arch: arch(),
    node: process.version,
    startedAt,
    checks,
    outcome: 'pass',
  };
  for (const [index, [, check]] of suites[suite].entries()) {
    const started = Date.now();
    try {
      if (typeof check === 'function') check(source);
      else run(check[0], check.slice(1));
      checks[index].outcome = 'pass';
    } catch (error) {
      checks[index].outcome = 'fail';
      checks[index].detail = error.message;
      report.outcome = 'fail';
      process.exitCode = 1;
    } finally {
      checks[index].durationMs = Date.now() - started;
    }
    if (report.outcome === 'fail') break;
  }

  const receipt = join(root, evidence, 'qa', `${suite}.json`);
  mkdirSync(dirname(receipt), { recursive: true });
  writeFileSync(receipt, `${JSON.stringify(report, null, 2)}\n`);
  const title = `${suite}: ${report.outcome.toUpperCase()} (${source})`;
  console.log(title);
  for (const check of checks)
    console.log(
      `${check.outcome.toUpperCase()} ${check.name}${check.detail ? `: ${check.detail}` : ''}`,
    );
  if (process.env.GITHUB_STEP_SUMMARY) {
    const rows = checks.map(
      ({ outcome, name }) => `- ${outcome.toUpperCase()} ${name}`,
    );
    appendFileSync(
      process.env.GITHUB_STEP_SUMMARY,
      `### ${title}\n\n${rows.join('\n')}\n\n`,
    );
  }
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  try {
    const [mode, base, ...extra] = process.argv.slice(2);
    if (mode === 'plan' && extra.length === 0) console.log(plan(base));
    else if (mode === 'hosted-plan' && !base)
      console.log(
        selectHostedScope(
          process.env.GITHUB_EVENT_NAME,
          process.env.XL_QA_REQUESTED_SCOPE,
          process.env.XL_QA_BASE_SHA,
        ),
      );
    else if (Object.hasOwn(suites, mode) && !base) verify(mode);
    else
      throw new Error(
        'Usage: node scripts/qa-check.mjs plan [base-sha] | hosted-plan | docs | core | browser | invoice-scroll | pdf | scale',
      );
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
