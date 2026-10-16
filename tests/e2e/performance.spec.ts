import {
  expect,
  test,
  type APIRequestContext,
  type Page,
} from '@playwright/test';
import type { Bootstrap, Invoice, Item, Party } from '../../packages/contracts';

async function command<T>(
  request: APIRequestContext,
  name: string,
  args: Record<string, unknown> = {},
): Promise<T> {
  const response = await request.post('/__test/command', {
    data: { command: name, args },
  });
  const payload = (await response.json()) as { result: T; error?: string };
  expect(response.ok(), payload.error).toBe(true);
  await response.dispose();
  return payload.result;
}

async function painted(page: Page) {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
}

test('synthetic 10k item and 5k invoice browser search and save timings', async ({
  page,
  request,
}, testInfo) => {
  test.skip(
    process.env.XL_SCALE_ACCEPTANCE !== '1',
    'Opt in with XL_SCALE_ACCEPTANCE=1; seeds synthetic records through real Rust APIs',
  );
  test.setTimeout(300_000);
  expect((await request.post('/__test/reset')).ok()).toBe(true);
  await command(request, 'save_business', {
    input: { name: 'Synthetic Scale Business', phone: '', address: '' },
  });
  const parties: Party[] = [];
  for (let index = 0; index < 100; index++) {
    parties.push(
      await command<Party>(request, 'create_party', {
        input: {
          name: `Synthetic Party ${index.toString().padStart(3, '0')}`,
          phone: '',
          address: '',
        },
      }),
    );
  }
  const items: Item[] = [];
  for (let start = 0; start < 10_000; start += 25) {
    const batch = await Promise.all(
      Array.from({ length: 25 }, (_, offset) => {
        const index = start + offset;
        return command<Item>(request, 'create_item', {
          input: {
            name: `Synthetic Item ${index.toString().padStart(5, '0')}`,
            unit: 'pcs',
            saleRatePaise: '100',
            qtyPrecision: 0,
            brand: 'Synthetic',
            packing: '',
          },
        });
      }),
    );
    items.push(...batch);
  }
  for (let start = 0; start < 5_000; start += 25) {
    await Promise.all(
      Array.from({ length: 25 }, (_, offset) => {
        const index = start + offset;
        return command(request, 'create_invoice', {
          input: {
            idempotencyKey: `browser-scale-${index}`,
            partyId: parties[index % 100].id,
            invoiceDate: '2026-10-16',
            dueDate: null,
            notes: '',
            lines: [
              {
                itemId: items[index].id,
                packs: '',
                qty: '1',
                ratePaise: '100',
              },
            ],
            discount: { kind: 'AMOUNT', value: '0' },
            receivedPaise: '0',
            paymentMethod: 'Cash',
          },
        });
      }),
    );
  }
  const bootstrap = await command<Bootstrap>(request, 'bootstrap');
  expect(bootstrap.items).toHaveLength(10_000);
  expect(bootstrap.invoices).toHaveLength(5_000);
  const originalIds = new Set(bootstrap.invoices.map((invoice) => invoice.id));
  const bootStart = performance.now();
  await page.goto('/');
  await expect(
    page.getByRole('heading', { name: 'New Sale', exact: true }),
  ).toBeVisible();
  await painted(page);
  const bootMs = performance.now() - bootStart;
  const item = page.getByRole('combobox', { name: 'Item 1', exact: true });
  const searchStart = performance.now();
  await item.fill('Synthetic Item 09999');
  await expect(
    page.getByRole('option', { name: 'Synthetic Item 09999', exact: false }),
  ).toBeVisible();
  await painted(page);
  const autocompleteSearchMs = performance.now() - searchStart;
  await page.keyboard.press('Enter');
  await expect(item).toHaveValue('Synthetic Item 09999');
  const party = page.getByRole('combobox', { name: 'Party', exact: true });
  await party.fill('Synthetic Party 099');
  await page.keyboard.press('Enter');
  await page.getByLabel('Qty 1', { exact: true }).fill('1');
  const saveStart = performance.now();
  await page.getByRole('button', { name: /Save invoice/ }).click();
  await expect(
    page.getByRole('button', { name: '+ New Sale', exact: true }),
  ).toBeVisible();
  await painted(page);
  const postSaveMs = performance.now() - saveStart;
  const saved = await command<Bootstrap>(request, 'bootstrap');
  expect(saved.invoices).toHaveLength(5_001);
  const added = saved.invoices.find((invoice) => !originalIds.has(invoice.id));
  if (!added)
    throw new Error('The new synthetic invoice is missing after save');
  const invoice = await command<Invoice>(request, 'get_invoice', {
    id: added.id,
  });
  expect(invoice.totalPaise).toBe('100');
  const registerStart = performance.now();
  await page.getByRole('button', { name: 'Items', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Items', exact: true }),
  ).toBeVisible();
  await painted(page);
  const itemRegisterOpenMs = performance.now() - registerStart;
  await expect(page.locator('tbody tr')).toHaveCount(100);
  await expect(page.getByRole('status')).toHaveText(
    'Showing 1–100 of 10000 matching Items',
  );
  await testInfo.attach('synthetic-scale-items.png', {
    body: await page.screenshot(),
    contentType: 'image/png',
  });

  const filterStart = performance.now();
  await page
    .getByRole('textbox', { name: 'Search Items', exact: true })
    .fill('Synthetic Item 09999');
  await expect(
    page.getByRole('cell', { name: 'Synthetic Item 09999', exact: true }),
  ).toBeVisible();
  await expect(page.locator('tbody tr')).toHaveCount(1);
  await painted(page);
  const itemRegisterSearchMs = performance.now() - filterStart;
  await testInfo.attach('synthetic-scale-timings.json', {
    body: JSON.stringify(
      {
        syntheticOnly: true,
        fixture: { items: 10_000, invoices: 5_000, parties: 100 },
        browser: await page.evaluate(() => navigator.userAgent),
        build:
          'Vite development frontend / debug Rust SQLite bridge; one sample per UI metric',

        viewport: page.viewportSize(),
        bootMs,
        autocompleteSearchMs,
        postSaveMs,
        itemRegisterOpenMs,
        itemRegisterSearchMs,
        limits:
          'Chromium + Rust/SQLite bridge; does not establish native IPC or Windows behavior',
      },
      null,
      2,
    ),
    contentType: 'application/json',
  });
});
