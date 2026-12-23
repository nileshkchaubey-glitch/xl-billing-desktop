import { expect, test } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { applicationIdentity } from '../fixtures/sourceIdentity';
import type { Invoice, Party } from '../../packages/contracts';
import {
  assertNoSeriousAccessibilityIssues,
  backendCommand,
  goToPage,
  seedMasters,
  syntheticInvoice,
} from './helpers';

test('Dashboard weekly benchmark reconciles both scopes, gaps, custom, Off and desktop layout', async ({
  page,
  request,
}) => {
  const rendererErrors: string[] = [];
  page.on('pageerror', (error) => rendererErrors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') rendererErrors.push(message.text());
  });
  expect((await request.post('/__test/reset')).ok()).toBe(true);
  await page.clock.setFixedTime(new Date('2026-10-21T03:00:00Z'));
  const { items } = await seedMasters(request);
  const party = await backendCommand<Party>(request, 'create_party', {
    input: {
      name: 'Aster Retail — Synthetic',
      city: 'Sample City',
      phone: '',
      address: '',
      creation: {
        idempotencyKey: 'dashboard-opening',
        openingDate: '2000-01-01',
        openingBalancePaise: '7000',
      },
    },
  });
  const invoices: Invoice[] = [];
  for (const [index, amount] of [
    '5000',
    '10000',
    '20000',
    '5000',
    '10000',
    '25000',
    '25000',
    '5000',
    '9000',
    '10000',
  ].entries()) {
    const date = index < 7 ? `2026-10-${index + 12}` : `2026-10-${index + 12}`;
    invoices.push(
      await backendCommand<Invoice>(request, 'create_invoice', {
        input: {
          ...syntheticInvoice(party, items[0], `dashboard-${index}`),
          invoiceDate: date,
          lines: [
            { itemId: items[0].id, packs: '', qty: '1', ratePaise: amount },
          ],
        },
      }),
    );
  }
  await backendCommand(request, 'create_invoice', {
    input: {
      ...syntheticInvoice(party, items[0], 'future-current'),
      invoiceDate: '2026-10-25',
      lines: [
        { itemId: items[0].id, packs: '', qty: '1', ratePaise: '999999' },
      ],
    },
  });
  await backendCommand(request, 'create_payment', {
    input: {
      idempotencyKey: 'dashboard-receipt',
      partyId: party.id,
      paymentDate: '2026-10-19',
      amountPaise: '3000',
      method: 'Bank',
      reference: '',
      notes: '',
      allocations: [{ invoiceId: invoices[7].id, amountPaise: '3000' }],
      openingAllocations: [],
    },
  });
  const output = resolve(
    'artifacts/dashboard',
    `benchmark-browser-${Date.now()}`,
  );
  await mkdir(output, { recursive: true });
  const identity = applicationIdentity();
  await page.goto('/');
  await goToPage(page, 'Home');
  await expect(
    page.getByRole('combobox', { name: 'Period', exact: true }),
  ).toHaveValue('This week');
  await expect(
    page.getByRole('combobox', { name: 'Compare with', exact: true }),
  ).toHaveValue('Previous period');
  await expect(page.getByTestId('dashboard-sales')).toHaveText('₹240.00');
  await expect(page.getByTestId('dashboard-payments')).toHaveText('₹30.00');
  // The bill dated later is due too, so Home owes the same as Parties (#213).
  await expect(page.getByTestId('dashboard-outstanding')).toHaveText(
    '₹11,279.99',
  );
  const { parties } = await backendCommand<{ parties: Party[] }>(
    request,
    'bootstrap',
  );
  expect(parties.find(({ id }) => id === party.id)?.outstandingPaise).toBe(
    '1127999',
  );
  await expect(page.getByTestId('home-sale-today')).toHaveText('₹100.00');
  await expect(page.getByTestId('home-received-today')).toHaveText('₹0.00');
  await expect(page.locator('.home-bills tbody tr')).toHaveCount(3);
  await expect(page.getByRole('progressbar')).toHaveAttribute(
    'aria-valuetext',
    /24%.*76%.*₹760.00 remaining/,
  );
  await expect(
    page.getByText(/This week so far vs full last week/),
  ).toContainText('3 days vs 7 days');
  const chart = page.getByRole('group', { name: /^Sales trend/ });
  await expect(chart.getByRole('button')).toHaveCount(7);
  await expect(chart.getByRole('button', { name: /^Not yet/ })).toHaveCount(4);
  await expect(chart.getByRole('button', { name: /^Today, / })).toHaveCount(1);
  await expect(page.locator('.home-fill--before')).toHaveCount(7);
  await page.getByRole('button', { name: 'Line', exact: true }).click();
  for (const [line, days] of [
    ['.home-lines polyline:not(.home-line-before)', 3],
    ['.home-line-before', 7],
  ] as const)
    expect(
      (await page.locator(line).getAttribute('points'))!.trim().split(' '),
    ).toHaveLength(days);
  await page.getByRole('button', { name: 'Bar', exact: true }).click();
  // One Tab stop: the keys move between the days, the line above says the rest.
  await chart.getByRole('button').first().focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('home-chart-readout')).toContainText(
    '20/10/2026: ₹90.00 · 1 bill · Last week ₹100.00',
  );
  const geometry = [];
  for (const width of [1366, 1024]) {
    await page.setViewportSize({ width, height: 768 });
    await expect
      .poll(() =>
        page
          .locator('.home-day')
          .first()
          .evaluate((label) => parseFloat(getComputedStyle(label).fontSize)),
      )
      .toBeGreaterThanOrEqual(12);
    await page.screenshot({
      path: resolve(output, `dashboard-weekly-${width}x768.png`),
    });
    await page.locator('.home-trend').screenshot({
      path: resolve(output, `chart-weekly-${width}x768.png`),
    });
    await page.locator('.home-period').screenshot({
      path: resolve(output, `period-weekly-${width}x768.png`),
    });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    // Locator screenshots can scroll the page; inspect the header in its normal top-of-page position.
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
    for (const control of await page
      .locator('.page-heading button, .home-period select')
      .all())
      await expect(control).toBeInViewport({ ratio: 1 });
    geometry.push({
      width,
      rows: await page.locator('.home-bills tbody tr').evaluateAll((rows) =>
        rows.map((row) => ({
          top: row.getBoundingClientRect().top,
          bottom: row.getBoundingClientRect().bottom,
        })),
      ),
    });
    if (width === 1366) {
      // Last bills follow the chart and the dues in the scrolling layout.
      const recent = page.getByRole('region', {
        name: 'Last bills in this period',
        exact: true,
      });
      await recent.focus();
      await expect(recent).toBeFocused();
      await expect(page.locator('.home-bills tbody tr').last()).toBeInViewport({
        ratio: 1,
      });
      await page.locator('.home-period').scrollIntoViewIfNeeded();
    }
    await page
      .getByRole('combobox', { name: 'Compare with', exact: true })
      .selectOption('Custom range');
    await page
      .getByLabel('Comparison From', { exact: true })
      .fill('2026-10-20');
    await page.getByLabel('Comparison To', { exact: true }).fill('2026-10-12');
    await page
      .getByRole('button', { name: 'Apply comparison', exact: true })
      .click();
    await expect(page.locator('.field-problem')).toContainText(
      'From date must be',
    );
    await expect(page.getByTestId('dashboard-sales')).toHaveText('₹240.00');
    for (const control of await page
      .locator('.home-range input, .home-range button')
      .all())
      await expect(control).toBeInViewport({ ratio: 1 });
    await page.screenshot({
      path: resolve(output, `custom-controls-${width}x768.png`),
    });
    await page
      .getByRole('button', { name: 'Cancel comparison', exact: true })
      .click();
  }
  await page.getByRole('button', { name: 'Table', exact: true }).click();
  await expect(
    page
      .getByRole('region', { name: 'Exact sales chart values' })
      .getByText('Not yet, or not in this period'),
  ).toHaveCount(4);
  await page.getByRole('button', { name: 'Bar', exact: true }).click();
  await page.getByRole('button', { name: 'Compare periods' }).click();
  await page
    .getByRole('button', { name: 'See bills of the time before' })
    .click();
  await expect(page.getByLabel('From date', { exact: true })).toHaveValue(
    '2026-10-12',
  );
  await expect(page.getByLabel('To date', { exact: true })).toHaveValue(
    '2026-10-18',
  );
  await expect(page.getByLabel('As of date', { exact: true })).toHaveValue(
    '2026-10-18',
  );
  await expect(
    page.getByRole('cell', { name: invoices[0].invoiceNumber, exact: true }),
  ).toBeVisible();
  await goToPage(page, 'Home');
  await page.getByRole('button', { name: 'See all bills' }).click();
  await expect(page.getByLabel('From date', { exact: true })).toHaveValue(
    '2026-10-19',
  );
  await expect(page.getByLabel('To date', { exact: true })).toHaveValue(
    '2026-10-21',
  );
  await goToPage(page, 'Home');
  await page
    .getByRole('combobox', { name: 'Compare with', exact: true })
    .selectOption('Custom range');
  await page.getByLabel('Comparison From', { exact: true }).fill('2026-10-12');
  await page.getByLabel('Comparison To', { exact: true }).fill('2026-10-13');
  await page
    .getByRole('button', { name: 'Apply comparison', exact: true })
    .click();
  await expect(
    page.getByText(/Selected period vs comparison period/),
  ).toContainText('3 days vs 2 days');
  await expect(page.getByRole('progressbar')).toHaveAttribute(
    'aria-valuetext',
    /160%.*exceeded by 60%/,
  );
  await page.screenshot({
    path: resolve(output, 'custom-comparison-1024x768.png'),
  });
  await page
    .getByRole('combobox', { name: 'Compare with', exact: true })
    .selectOption('Off');
  await expect(page.getByRole('progressbar')).toHaveCount(0);
  await expect(page.locator('.home-fill--before')).toHaveCount(0);
  await page.screenshot({
    path: resolve(output, 'comparison-off-1024x768.png'),
  });
  await page
    .getByRole('combobox', { name: 'Period', exact: true })
    .selectOption('Custom range');
  await page.getByLabel('From', { exact: true }).fill('1999-01-01');
  await page.getByLabel('To', { exact: true }).fill('1999-01-31');
  await page.getByRole('button', { name: 'Apply', exact: true }).click();
  await expect(page.getByText(/No bills in this period/)).toBeVisible();
  // The card of now stays; the old period shows the due of its last day.
  await expect(page.getByTestId('home-receive-then')).toHaveText('₹0.00');
  await expect(page.getByTestId('dashboard-outstanding')).toHaveText(
    '₹11,279.99',
  );
  await page.screenshot({ path: resolve(output, 'empty-1024x768.png') });
  await assertNoSeriousAccessibilityIssues(page);
  expect(rendererErrors).toEqual([]);
  expect(applicationIdentity().applicationSourceSha256).toBe(
    identity.applicationSourceSha256,
  );
  await writeFile(
    resolve(output, 'identity.json'),
    JSON.stringify(
      {
        ...identity,
        platform: 'Browser Chrome + Rust/SQLite test bridge; not native Tauri',
        geometry,
        rendererErrors,
      },
      null,
      2,
    ),
  );
});
