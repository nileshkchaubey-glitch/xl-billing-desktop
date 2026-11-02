/** Cross-platform test server launcher; never imported by the installed app. */
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const server = spawn(
  process.execPath,
  [
    fileURLToPath(new URL('../node_modules/vite/bin/vite.js', import.meta.url)),
    '--config',
    'apps/desktop/vite.config.ts',
    '--mode',
    'test',
    ...process.argv.slice(2),
  ],
  { stdio: 'inherit', env: { ...process.env, VITE_TEST_ADAPTER: 'true' } },
);
server.on('error', (error) => {
  console.error(`Unable to start synthetic test server: ${error.message}`);
  process.exitCode = 1;
});
server.on('exit', (code) => {
  process.exitCode = code ?? 1;
});
for (const signal of ['SIGINT', 'SIGTERM'])
  process.on(signal, () => server.kill(signal));
