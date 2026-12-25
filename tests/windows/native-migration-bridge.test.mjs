import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtemp, mkdir, realpath, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PassThrough, Writable } from 'node:stream';
import { test } from 'node:test';
import { withMigrationBridge } from './native-migration-bridge.mjs';

// Unit doubles only: no real CLI, SQLite, app or native financial execution.
async function fixture(behavior) {
  const evidenceDirectory = await mkdtemp(join(tmpdir(), 'xl-migration-unit-'));
  const profileDirectory = join(evidenceDirectory, 'synthetic-profile');
  const destinationParent = join(evidenceDirectory, 'native-synthetic-imports');
  await mkdir(profileDirectory);
  await mkdir(destinationParent);
  await writeFile(
    join(profileDirectory, 'xl-synthetic-profile.json'),
    JSON.stringify({ formatVersion: 1, syntheticOnly: true }),
  );
  const expectedDatabasePath = join(
    profileDirectory,
    'xl-billing-test-profile.sqlite3',
  );
  await writeFile(
    expectedDatabasePath,
    'Unit placeholder, never opened by SQLite',
  );
  const requests = [];
  const launches = [];
  let kills = 0;
  const spawnProcess = (executable, args, options) => {
    launches.push({ executable, args, options });
    const child = new EventEmitter();
    child.stdout = new PassThrough();
    child.stderr = new PassThrough();
    let closed = false;
    child.exitCode = 0;
    child.finish = (code, signal = null) => {
      if (closed) return;
      closed = true;
      child.stdout.end();
      child.stderr.end();
      child.emit('close', code, signal);
    };
    child.kill = () => {
      kills++;
      queueMicrotask(() => child.finish(null, 'SIGTERM'));
    };
    child.stdin = new Writable({
      write(data, _, done) {
        queueMicrotask(() => {
          const req = JSON.parse(data.toString());
          requests.push(req);
          const result =
            req.command === 'health'
              ? {
                  databasePath: expectedDatabasePath,
                  schemaVersion: 17,
                  integrity: 'ok',
                  foreignKeyViolations: 0,
                }
              : {
                  command: req.command,
                  syntheticOnly: req.args.input.syntheticOnly ?? null,
                };
          if (behavior) behavior(req, child, result);
          else
            child.stdout.write(`${JSON.stringify({ id: req.id, result })}\n`);
        });
        done();
      },
      final(done) {
        queueMicrotask(() => child.finish(child.exitCode));
        done();
      },
    });
    return child;
  };
  const sourcePath = join(evidenceDirectory, 'fictional.json');
  await writeFile(sourcePath, '{"synthetic":true}');
  return {
    config: {
      bridgePath: process.execPath,
      profileDirectory,
      evidenceDirectory,
      expectedDatabasePath,
      syntheticOptIn: '1',
      timeoutMs: 100,
      spawnProcess,
    },
    input: { sourcePath, destinationParent, syntheticOnly: true },
    requests,
    launches,
    kills: () => kills,
  };
}

test('health precedes fixture preview/import/replay; no shell and exact disposable database', async () => {
  const { config, input, requests, launches } = await fixture();
  const result = await withMigrationBridge(config, async (bridge) => {
    await bridge('preview_legacy_import', {
      input: { sourcePath: input.sourcePath },
    });
    const imported = await bridge('import_legacy', { input });
    assert.deepEqual(await bridge('import_legacy', { input }), imported);
    return imported;
  });
  assert.equal(result.syntheticOnly, true);
  assert.deepEqual(
    requests.map((row) => row.command),
    ['health', 'preview_legacy_import', 'import_legacy', 'import_legacy'],
  );
  assert.deepEqual(launches, [
    {
      executable: await realpath(process.execPath),
      args: [await realpath(config.expectedDatabasePath)],
      options: {
        shell: false,
        windowsHide: true,
        stdio: ['pipe', 'pipe', 'pipe'],
      },
    },
  ]);
});

test('missing opt-in, relative executable, outside profile and business marker fail before spawning', async () => {
  const { config, launches } = await fixture();
  const never = () =>
    assert.fail('Invalid profile must not reach the callback');
  await assert.rejects(
    withMigrationBridge({ ...config, syntheticOptIn: '0' }, never),
    /opt-in/,
  );
  await assert.rejects(
    withMigrationBridge({ ...config, bridgePath: 'billing-bridge.exe' }, never),
    /absolute/,
  );
  await assert.rejects(
    withMigrationBridge(
      { ...config, evidenceDirectory: config.profileDirectory },
      never,
    ),
    /inside/,
  );
  await writeFile(
    join(config.profileDirectory, 'xl-synthetic-profile.json'),
    JSON.stringify({ formatVersion: 1, syntheticOnly: false }),
  );
  await assert.rejects(withMigrationBridge(config, never), /owner\/business/);
  assert.equal(launches.length, 0);
});

test('unexpected database health blocks any import', async () => {
  const { config, requests } = await fixture((req, child, result) => {
    result.databasePath = process.execPath;
    child.stdout.write(`${JSON.stringify({ id: req.id, result })}\n`);
  });
  await assert.rejects(
    withMigrationBridge(config, () => assert.fail('Health mismatch')),
    /Same profile/,
  );
  assert.deepEqual(
    requests.map((row) => row.command),
    ['health'],
  );
});

test('schema-9 health fails closed before invoking the import action', async () => {
  const { config, input, requests } = await fixture((req, child, result) => {
    result.schemaVersion = 9;
    child.stdout.write(`${JSON.stringify({ id: req.id, result })}\n`);
  });
  let actionCalled = false;
  await assert.rejects(
    withMigrationBridge(config, (bridge) => {
      actionCalled = true;
      return bridge('import_legacy', { input });
    }),
    { code: 'ERR_ASSERTION', actual: 9, expected: 17 },
  );
  assert.equal(actionCalled, false);
  assert.deepEqual(
    requests.map((row) => row.command),
    ['health'],
  );
});

test('business import, unsupported command and unsafe source/destination are never dispatched', async () => {
  const { config, input, requests } = await fixture();
  for (const [command, changed, reason] of [
    ['import_legacy', { syntheticOnly: false }, /Synthetic import/],
    ['create_payment', {}, /Only historical fixture/],
    ['import_legacy', { destinationParent: tmpdir() }, /inside/],
    [
      'import_legacy',
      { destinationParent: config.profileDirectory },
      /separate destination/,
    ],
    ['preview_legacy_import', { sourcePath: process.execPath }, /inside/],
  ])
    await assert.rejects(
      withMigrationBridge(config, (bridge) =>
        bridge(command, { input: { ...input, ...changed } }),
      ),
      reason,
    );
  assert.ok(requests.every((row) => row.command === 'health'));
});

test('bridge error, malformed response and mismatched IDs fail without continuing', async () => {
  for (const response of [
    (id) => JSON.stringify({ id, error: 'fixture rejection' }),
    () => JSON.stringify({ id: 999, result: {} }),
    () => 'not JSON',
    (id) => JSON.stringify({ id }),
  ]) {
    const { config, kills } = await fixture((req, child) => {
      child.stdout.write(`${response(req.id)}\n`);
    });
    await assert.rejects(
      withMigrationBridge(config, () => assert.fail('Invalid protocol')),
      /fixture rejection|response ID|JSON|Missing bridge result/,
    );
    assert.ok(kills() > 0);
  }
});

test('stalled request times out; early exit and nonzero final exit fail', async () => {
  const stalled = await fixture(() => {});
  await assert.rejects(
    withMigrationBridge(stalled.config, () => {}),
    /timed out/,
  );
  assert.ok(stalled.kills() > 0);
  const early = await fixture((_, child) => child.finish(3));
  await assert.rejects(
    withMigrationBridge(early.config, () => {}),
    /closed/,
  );
  const failedExit = await fixture((req, child, result) => {
    child.exitCode = 7;
    child.stdout.write(`${JSON.stringify({ id: req.id, result })}\n`);
  });
  await assert.rejects(
    withMigrationBridge(failedExit.config, () => 'done'),
    /Migration bridge exit/,
  );
});

test('spawn error is surfaced and callback failure survives cleanup', async () => {
  const { config } = await fixture();
  const spawnError = new Error('spawn EPERM');
  await assert.rejects(
    withMigrationBridge(
      {
        ...config,
        spawnProcess: () => {
          throw spawnError;
        },
      },
      () => {},
    ),
    (error) => error === spawnError,
  );
  const original = new Error('original financial assertion');
  await assert.rejects(
    withMigrationBridge(config, () => {
      throw original;
    }),
    (error) => error === original,
  );
});
