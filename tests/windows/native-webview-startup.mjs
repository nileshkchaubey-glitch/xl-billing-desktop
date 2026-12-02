/** Poll only the harness-owned, loopback WebView2 endpoint. */
export async function waitForOwnedWebView(
  application,
  {
    timeoutMs = 30_000,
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
    const deadline = now() + timeoutMs;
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
      if (response?.ok) return;
      if (now() >= deadline) break;
      await pause();
    } while (now() < deadline);
    throw new Error(
      'Acceptance WebView2 did not expose its loopback-only debug endpoint ' +
        '(pid=' +
        application.pid +
        '; last probe: ' +
        last +
        ')',
    );
  } finally {
    application.off('error', onError);
  }
}
