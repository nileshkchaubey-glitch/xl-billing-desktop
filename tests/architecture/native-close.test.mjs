import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { getCurrentWindow } from '@tauri-apps/api/window';

const capability = JSON.parse(
  readFileSync(
    new URL(
      '../../apps/desktop/src-tauri/capabilities/default.json',
      import.meta.url,
    ),
    'utf8',
  ),
);

// Exercise the installed SDK, rather than mocking its close/listener methods.
// Only the native IPC boundary is simulated; Windows acceptance checks real ACLs.
async function closeThroughSdk(permissions, preventClose) {
  const previous = globalThis.window;
  const calls = [];
  let listener;
  globalThis.window = {
    __TAURI_INTERNALS__: {
      metadata: { currentWindow: { label: 'main' } },
      transformCallback(callback) {
        listener = callback;
        return 1;
      },
      async invoke(command, args) {
        calls.push(command);
        if (command === 'plugin:event|listen') return 1;
        assert.equal(args.label, 'main');
        const permission = `core:window:allow-${command.split('|')[1]}`;
        assert.ok(
          permissions.includes(permission),
          `Missing native permission: ${permission}`,
        );
        if (command === 'plugin:window|close')
          await listener({
            event: 'tauri://close-requested',
            id: 1,
            payload: null,
          });
      },
    },
  };
  try {
    const window = getCurrentWindow();
    await window.onCloseRequested((event) => {
      if (preventClose) event.preventDefault();
    });
    await window.close();
    return calls;
  } finally {
    if (previous === undefined) delete globalThis.window;
    else globalThis.window = previous;
  }
}

test('approved native close has the permissions used by the actual Tauri SDK', async () => {
  assert.deepEqual(capability.windows, ['main']);
  const calls = await closeThroughSdk(capability.permissions, false);
  assert.deepEqual(calls, [
    'plugin:event|listen',
    'plugin:window|close',
    'plugin:window|destroy',
  ]);
  // This is the historical failure: close emits an event, then SDK destroy is denied.
  await assert.rejects(
    closeThroughSdk(
      capability.permissions.filter(
        (permission) => permission !== 'core:window:allow-destroy',
      ),
      false,
    ),
    /Missing native permission: core:window:allow-destroy/,
  );
});

test('preventing native close never reaches SDK window destruction', async () => {
  const calls = await closeThroughSdk(capability.permissions, true);
  assert.deepEqual(calls, ['plugin:event|listen', 'plugin:window|close']);
});
