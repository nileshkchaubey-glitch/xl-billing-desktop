/** Fixture seeding only. Never a production transport or profile activator. */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { lstat, readFile, realpath } from 'node:fs/promises';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import { createInterface } from 'node:readline';

async function regular(path, directory = false) {
  assert.ok(isAbsolute(path), 'Migration fixture paths must be absolute');
  const metadata = await lstat(path);
  assert.ok(
    !metadata.isSymbolicLink() &&
      (directory ? metadata.isDirectory() : metadata.isFile()),
    'Migration fixture paths must be regular files/directories, never links',
  );
  return realpath(path);
}

function inside(parent, child) {
  const path = relative(parent, child);
  assert.ok(
    path && !isAbsolute(path) && path !== '..' && !path.startsWith(`..${sep}`),
    'Migration fixture paths must stay inside the current evidence directory',
  );
}

export async function withMigrationBridge(
  {
    bridgePath,
    profileDirectory,
    evidenceDirectory,
    expectedDatabasePath,
    syntheticOptIn,
    timeoutMs = 30_000,
    spawnProcess = spawn,
  },
  action,
) {
  assert.equal(syntheticOptIn, '1', 'Explicit synthetic-only opt-in required');
  assert.ok(bridgePath, 'Supply XL_WINDOWS_ACCEPTANCE_BRIDGE');
  const executable = await regular(bridgePath);
  const evidence = await regular(evidenceDirectory, true);
  const profile = await regular(profileDirectory, true);
  inside(evidence, profile);
  assert.equal(profile, await realpath(resolve(evidence, 'synthetic-profile')));
  const markerPath = resolve(profile, 'xl-synthetic-profile.json');
  await regular(markerPath);
  assert.ok((await lstat(markerPath)).size <= 4096, 'Bounded marker required');
  const marker = JSON.parse(await readFile(markerPath, 'utf8'));
  assert.equal(marker.formatVersion, 1);
  assert.equal(
    marker.syntheticOnly,
    true,
    'Never seed an owner/business profile',
  );
  const database = await regular(
    resolve(profile, 'xl-billing-test-profile.sqlite3'),
  );
  assert.equal(database, await regular(expectedDatabasePath));
  inside(profile, database);

  const child = spawnProcess(executable, [database], {
    shell: false,
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  let pending;
  let failure;
  let sequence = 0;
  let ending = false;
  let outputBytes = 0;
  let stderr = '';
  const fail = (error) => {
    failure ??= error;
    pending?.reject(error);
    pending = undefined;
  };
  child.on('error', fail);
  child.stdin.on('error', fail);
  for (const stream of [child.stdout, child.stderr])
    stream.on('data', (data) => {
      outputBytes += data.length;
      if (outputBytes > 4 * 1024 * 1024) {
        fail(new Error('Migration bridge output exceeded 4 MiB'));
        child.kill();
      }
    });
  child.stderr.on('data', (data) => {
    stderr = (stderr + data).slice(-4096);
  });
  const lines = createInterface({ input: child.stdout });
  lines.on('line', (line) => {
    try {
      const response = JSON.parse(line);
      assert.ok(pending, 'Unexpected migration bridge response');
      assert.equal(response.id, pending.id, 'Migration bridge response ID');
      assert.ok(!Object.hasOwn(response, 'error'), String(response.error));
      assert.ok(Object.hasOwn(response, 'result'), 'Missing bridge result');
      pending.resolve(response.result);
      pending = undefined;
    } catch (error) {
      fail(error);
      child.kill();
    }
  });
  const closed = new Promise((done) => {
    child.once('close', (code, signal) => {
      if (!ending || pending || code !== 0 || signal !== null)
        fail(
          new Error(`Migration bridge closed (${code}, ${signal}): ${stderr}`),
        );
      done({ code, signal });
    });
  });
  const request = async (command, args = {}) => {
    if (failure) throw failure;
    assert.equal(pending, undefined, 'Bridge requests must be sequential');
    let timer;
    try {
      return await new Promise((done, reject) => {
        pending = { id: ++sequence, resolve: done, reject };
        timer = setTimeout(() => {
          fail(new Error(`Migration bridge ${command} timed out`));
          child.kill();
        }, timeoutMs);
        child.stdin.write(
          `${JSON.stringify({ id: sequence, command, args })}\n`,
        );
      });
    } finally {
      clearTimeout(timer);
    }
  };
  const waitForClose = async () => {
    let timer;
    try {
      return await Promise.race([
        closed,
        new Promise((_, reject) => {
          timer = setTimeout(() => {
            child.kill();
            reject(new Error('Migration bridge exit timed out'));
          }, timeoutMs);
        }),
      ]);
    } finally {
      clearTimeout(timer);
      lines.close();
    }
  };
  try {
    const health = await request('health');
    assert.equal(
      await regular(health.databasePath),
      database,
      'Same profile required',
    );
    assert.equal(health.schemaVersion, 16);
    assert.equal(health.integrity, 'ok');
    assert.equal(health.foreignKeyViolations, 0);
    const result = await action(async (command, { input }) => {
      assert.ok(
        ['preview_legacy_import', 'import_legacy'].includes(command),
        'Only historical fixture preview/import is allowed through this bridge',
      );
      const source = await regular(input.sourcePath);
      inside(evidence, source);
      if (command === 'import_legacy') {
        assert.equal(input.syntheticOnly, true, 'Synthetic import required');
        const parent = await regular(input.destinationParent, true);
        inside(evidence, parent);
        assert.equal(
          parent,
          await realpath(resolve(evidence, 'native-synthetic-imports')),
          'Import must use the harness-owned separate destination folder',
        );
      }
      return request(command, { input });
    });
    if (failure) throw failure;
    ending = true;
    child.stdin.end();
    const exit = await waitForClose();
    assert.equal(exit.code, 0, `Migration bridge exit: ${stderr}`);
    assert.equal(exit.signal, null);
    if (failure) throw failure;
    return result;
  } catch (error) {
    child.kill();
    await waitForClose().catch(() => {}); // Preserve the original failure.
    throw error;
  }
}
