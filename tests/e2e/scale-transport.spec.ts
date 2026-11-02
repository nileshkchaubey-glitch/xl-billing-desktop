import { expect, test, type APIRequestContext } from '@playwright/test';
import { createServer } from 'node:http';
import type { Bootstrap, Invoice } from '../../packages/contracts';
import { backendCommand, seedMasters, syntheticInvoice } from './helpers';
import { scaleCommand } from './scaleTransport';

// Drop real successful Rust responses, after commit, rather than mocking the
// financial service. A reset can leave the caller unsure whether a write ran.
async function droppingProxy(request: APIRequestContext, drops: number) {
  const bodies: string[] = [];
  const replies: Buffer[] = [];
  let proxyError: unknown;
  const server = createServer((incoming, outgoing) => {
    void (async () => {
      try {
        let body = '';
        for await (const chunk of incoming) body += String(chunk);
        bodies.push(body);
        const upstream = await request.post('/__test/command', {
          data: body,
          headers: { 'Content-Type': 'application/json' },
          maxRetries: 0,
        });
        const status = upstream.status();
        const reply = await upstream.body();
        await upstream.dispose();
        replies.push(reply);
        if (replies.length <= drops && status === 200) {
          outgoing.socket?.destroy();
        } else {
          outgoing.writeHead(status, { 'Content-Type': 'application/json' });
          outgoing.end(reply);
        }
      } catch (error) {
        proxyError = error;
        outgoing.destroy(
          error instanceof Error ? error : new Error(String(error)),
        );
      }
    })();
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  if (!address || typeof address === 'string')
    throw new Error('Missing proxy port');
  return {
    endpoint: `http://127.0.0.1:${address.port}/command`,
    bodies,
    replies,
    async close() {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
        server.closeAllConnections();
      });
      if (proxyError) throw proxyError;
    },
  };
}

test.beforeEach(async ({ request }) => {
  expect((await request.post('/__test/reset')).ok()).toBe(true);
});

for (const drops of [1, 2]) {
  test(`scale invoice committed response loss: ${drops === 1 ? 'retry returns original invoice' : 'second reset fails closed'}`, async ({
    request,
  }) => {
    const { party, items } = await seedMasters(request);
    const input = syntheticInvoice(party, items[0], `synthetic-reset-${drops}`);
    const proxy = await droppingProxy(request, drops);
    try {
      const pending = scaleCommand<Invoice>(
        request,
        'create_invoice',
        { input },
        proxy.endpoint,
      );
      if (drops === 1) {
        const invoice = await pending;
        const firstReply = JSON.parse(proxy.replies[0].toString()) as {
          result: Invoice;
        };
        expect(invoice).toEqual(firstReply.result);
      } else {
        await expect(pending).rejects.toThrow(/ECONNRESET/);
      }
      expect(proxy.bodies).toHaveLength(2);
      expect(proxy.bodies[1]).toBe(proxy.bodies[0]);
      const state = await backendCommand<Bootstrap>(request, 'bootstrap');
      expect(state.invoices).toHaveLength(1);
      const stored = await backendCommand<Invoice>(request, 'get_invoice', {
        id: state.invoices[0].id,
      });
      expect(stored.totalPaise).toBe('10500');
      expect(stored.invoiceNumber).toMatch(/000001$/);
      const next = await backendCommand<Invoice>(request, 'create_invoice', {
        input: { ...input, idempotencyKey: `after-reset-${drops}` },
      });
      expect(next.invoiceNumber).toMatch(/000002$/);
    } finally {
      await proxy.close();
    }
  });
}

test('scale master creation is not retried after a committed response loss', async ({
  request,
}) => {
  await seedMasters(request);
  const before = await backendCommand<Bootstrap>(request, 'bootstrap');
  const proxy = await droppingProxy(request, 1);
  try {
    await expect(
      scaleCommand(
        request,
        'create_item',
        {
          input: {
            name: 'Synthetic dropped master',
            unit: 'pcs',
            saleRatePaise: '100',
            qtyPrecision: 0,
            brand: '',
            packing: '',
          },
        },
        proxy.endpoint,
      ),
    ).rejects.toThrow(/ECONNRESET/);
    expect(proxy.bodies).toHaveLength(1);
    const after = await backendCommand<Bootstrap>(request, 'bootstrap');
    expect(after.items).toHaveLength(before.items.length + 1);
  } finally {
    await proxy.close();
  }
});
