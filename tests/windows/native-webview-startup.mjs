/**
 * The first start of a run fills an empty WebView2 folder. On GitHub's Windows
 * PC that took 23 to 37 seconds in 5 of 30 green runs, instead of about 8, so
 * it gets a longer limit. Every later start keeps the short one.
 */
export const FIRST_START_TIMEOUT_MS = 120_000;
export const LATER_START_TIMEOUT_MS = 30_000;

/**
 * Poll only the harness-owned, loopback WebView2 endpoint.
 * Returns how many milliseconds it took.
 */
export async function waitForOwnedWebView(
  application,
  {
    timeoutMs = LATER_START_TIMEOUT_MS,
    probe = () =>
      fetch('http://127.0.0.1:9222/json/version', {
        signal: AbortSignal.timeout(2000),
      }),
    pause = () => new Promise((resolve) => setTimeout(resolve, 100)),
    now = Date.now,
  } = {},
) {
  let spawnError;
  const onError = (error) => {
    spawnError = error;
  };
  application.on('error', onError);
  const assertRunning = () => {
    if (spawnError)
      throw new Error(
        'Native application could not start: ' + spawnError.message,
      );
    if (application.exitCode !== null || application.signalCode !== null)
      throw new Error(
        'Native application stopped before WebView2 was ready ' +
          '(exitCode=' +
          application.exitCode +
          ', signal=' +
          application.signalCode +
          ')',
      );
  };
  try {
    const started = now();
    const deadline = started + timeoutMs;
    let last = 'no successful response';
    do {
      assertRunning();
      let response;
      try {
        response = await probe();
        last = 'HTTP ' + response.status;
      } catch (error) {
        last =
          error.message +
          (error.cause?.code ? ' [' + error.cause.code + ']' : '');
      }
      assertRunning();
      if (response?.ok) return now() - started;
      if (now() >= deadline) break;
      await pause();
    } while (now() < deadline);
    throw new Error(
      'Acceptance WebView2 did not expose its loopback-only debug endpoint ' +
        '(pid=' +
        application.pid +
        '; waited ' +
        Math.round((now() - started) / 1000) +
        's; last probe: ' +
        last +
        ')',
    );
  } finally {
    application.off('error', onError);
  }
}
