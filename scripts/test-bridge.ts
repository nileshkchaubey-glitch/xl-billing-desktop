/** Vite test mode only. Production builds never import or install this middleware. */
import type { Plugin } from 'vite';
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { createInterface } from 'node:readline';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { once } from 'node:events';
const repo = fileURLToPath(new URL('..', import.meta.url));
export function testBridge(): Plugin {
  let folder = mkdtempSync(join(tmpdir(), 'xl-synthetic-e2e-'));
  let child: ChildProcessWithoutNullStreams | undefined;
  let sequence = 0;
  const pending = new Map<
    number,
    {
      resolve: (v: unknown) => void;
      reject: (e: Error) => void;
      timer: NodeJS.Timeout;
    }
  >();
  function start() {
    const target =
      process.env.CARGO_TARGET_DIR ||
      join(repo, 'apps/desktop/src-tauri/target');
    child = spawn(
      join(target, 'debug/billing-bridge'),
      [join(folder, 'synthetic.sqlite3')],
      { cwd: repo },
    );
    child.stderr.on('data', (s: Buffer) => process.stderr.write(s));
    const lines = createInterface({ input: child.stdout });
    lines.on('line', (line) => {
      const data = JSON.parse(line) as {
        id: number;
        result?: unknown;
        error?: string;
      };
      const handler = pending.get(data.id);
      if (!handler) return;
      clearTimeout(handler.timer);
      pending.delete(data.id);
      if (data.error) handler.reject(new Error(data.error));
      else handler.resolve(data.result);
    });
    const fail = (error: Error) => {
      for (const h of pending.values()) {
        clearTimeout(h.timer);
        h.reject(error);
      }
      pending.clear();
    };
    child.on('error', fail);
    child.on('exit', (code) => {
      fail(
        new Error(
          `Test bridge exited (${code}); build it with npm run build:bridge`,
        ),
      );
    });
  }
  async function stop() {
    if (child && child.exitCode === null && child.signalCode === null) {
      const ended = once(child, 'exit');
      child.stdin.end();
      await ended;
    }
    child = undefined;
  }
  function command(name: string, args: unknown) {
    if (!child) start();
    const id = ++sequence;
    return new Promise((res, rej) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        rej(new Error('Test bridge timed out'));
      }, 15000);
      pending.set(id, { resolve: res, reject: rej, timer });
      child!.stdin.write(JSON.stringify({ id, command: name, args }) + '\n');
    });
  }
  return {
    name: 'synthetic-rust-test-bridge',
    transformIndexHtml(html) {
      return (
        html
          .replace(
            '/src/main.tsx',
            `/@fs/${resolve(repo, 'tests/e2e/harness.tsx')}`,
          )
          // The browser-only fixture has no native app favicon resource.
          .replace('</head>', '<link rel="icon" href="data:," /></head>')
      );
    },
    configureServer(server) {
      server.middlewares.use('/__test', async (req, res, next) => {
        if (req.method !== 'POST') {
          next();
          return;
        }
        res.setHeader('Content-Type', 'application/json');
        try {
          if (req.url === '/restart' || req.url === '/reset') {
            await stop();
            if (req.url === '/reset') {
              rmSync(folder, { recursive: true, force: true });
              folder = mkdtempSync(join(tmpdir(), 'xl-synthetic-e2e-'));
            }
            start();
            res.end(JSON.stringify({ ok: true }));
            return;
          }
          if (req.url !== '/command') {
            res.statusCode = 404;
            res.end('{}');
            return;
          }
          let body = '';
          for await (const chunk of req) {
            body += String(chunk);
            if (body.length > 1_000_000)
              throw new Error('Test payload too large');
          }
          const data = JSON.parse(body) as { command: string; args?: unknown };
          res.end(
            JSON.stringify({
              result: await command(data.command, data.args ?? {}),
            }),
          );
        } catch (e) {
          res.statusCode = 400;
          res.end(
            JSON.stringify({
              error: e instanceof Error ? e.message : String(e),
            }),
          );
        }
      });
      server.httpServer?.on('close', () => {
        void stop().then(() =>
          rmSync(folder, { recursive: true, force: true }),
        );
      });
    },
  };
}
