import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { test } from 'node:test';
import {
  FIRST_START_TIMEOUT_MS,
  LATER_START_TIMEOUT_MS,
  waitForOwnedWebView,
} from './native-webview-startup.mjs';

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
  const elapsed = await waitForOwnedWebView(child, {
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
  assert.equal(elapsed, 100);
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
    /pid=123; waited 0s; last probe: fetch failed \[ECONNREFUSED\]/,
  );
});

// A clock that opens the endpoint at the given time and counts the seconds.
function slowStart(readyAtMs) {
  let clock = 0;
  return {
    now: () => clock,
    pause: async () => {
      clock += 1000;
    },
    probe: async () => {
      if (clock < readyAtMs)
        throw new Error('fetch failed', { cause: { code: 'ECONNREFUSED' } });
      return { ok: true, status: 200 };
    },
  };
}

test('the first start of a run may be slow', async () => {
  const elapsed = await waitForOwnedWebView(application(), {
    timeoutMs: FIRST_START_TIMEOUT_MS,
    ...slowStart(45_000),
  });
  assert.equal(elapsed, 45_000);
});

test('a later start keeps the short limit', async () => {
  assert.equal(LATER_START_TIMEOUT_MS, 30_000);
  await assert.rejects(
    waitForOwnedWebView(application(), slowStart(45_000)),
    /did not expose its loopback-only debug endpoint .*waited 30s/,
  );
});

test('a first start that never opens still fails', async () => {
  await assert.rejects(
    waitForOwnedWebView(application(), {
      timeoutMs: FIRST_START_TIMEOUT_MS,
      ...slowStart(Infinity),
    }),
    /did not expose its loopback-only debug endpoint .*waited 120s/,
  );
});
