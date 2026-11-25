import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { test } from 'node:test';
import { waitForOwnedWebView } from './native-webview-startup.mjs';

function application() {
  return Object.assign(new EventEmitter(), {
    pid: 123,
    exitCode: null,
    signalCode: null,
  });
}

test('waits for the owned endpoint without extending the startup deadline', async () => {
  const child = application();
  let clock = 0;
  let calls = 0;
  await waitForOwnedWebView(child, {
    timeoutMs: 300,
    now: () => clock,
    pause: async () => {
      clock += 100;
    },
    probe: async () => {
      calls += 1;
      if (calls === 1) throw new Error('not ready');
      return { ok: true, status: 200 };
    },
  });
  assert.equal(calls, 2);
  assert.equal(child.listenerCount('error'), 0);
});

test('reports native exit immediately instead of masking it as a timeout', async () => {
  const child = application();
  let probes = 0;
  await assert.rejects(
    waitForOwnedWebView(child, {
      probe: async () => {
        probes += 1;
        child.exitCode = 7;
        return { ok: false, status: 503 };
      },
    }),
    /exitCode=7/,
  );
  assert.equal(probes, 1);
});

test('reports process spawn failure instead of waiting for WebView2', async () => {
  const child = application();
  await assert.rejects(
    waitForOwnedWebView(child, {
      probe: async () => {
        child.emit('error', new Error('ENOENT'));
        return { ok: false, status: 503 };
      },
    }),
    /could not start: ENOENT/,
  );
});

test('reports the underlying connection error on timeout', async () => {
  const child = application();
  let clock = 0;
  await assert.rejects(
    waitForOwnedWebView(child, {
      timeoutMs: 200,
      now: () => clock,
      pause: async () => {
        clock += 100;
      },
      probe: async () => {
        throw new Error('fetch failed', { cause: { code: 'ECONNREFUSED' } });
      },
    }),
    /pid=123; last probe: fetch failed \[ECONNREFUSED\]/,
  );
});
