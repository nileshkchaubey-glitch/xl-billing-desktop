import {
  expect,
  test,
  type APIRequestContext,
  type Page,
} from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import type {
  Bootstrap,
  Invoice,
  OpeningReceivable,
  Party,
  Payment,
} from '../../packages/contracts';
import {
  assertNoSeriousAccessibilityIssues,
  backendCommand,
  seedMasters,
  syntheticInvoice,
} from './helpers';

const evidence = 'artifacts/windows-dpi-review/browser-supplement';
const viewports = [
  { width: 1024, height: 768 },
  { width: 1366, height: 768 },
];

async function seedPolish(request: APIRequestContext) {
  expect((await request.post('/__test/reset')).ok()).toBe(true);
  const masters = await seedMasters(request);
  const party = await backendCommand<Party>(request, 'create_party', {
    input: {
      name: 'Aster Retail — Synthetic',
      city: 'Sample City',
      address: 'Fictional Market',
      phone: '',
      creation: {
        idempotencyKey: 'polish-opening',
        openingBalancePaise: '7000',
        openingDate: '2026-10-01',
      },
    },
  });
  const invoices: Invoice[] = [];
  for (let index = 0; index < 8; index++) {
    const input = syntheticInvoice(
      party,
      masters.items[0],
      `polish-invoice-${index}`,
    );
    input.invoiceDate = `2026-10-${String(5 + index).padStart(2, '0')}`;
    input.receivedPaise = index === 0 ? '2000' : '0';
    input.lines[0].ratePaise = String(420 + index);
    invoices.push(
      await backendCommand<Invoice>(request, 'create_invoice', { input }),
    );
  }
  const openings = await backendCommand<OpeningReceivable[]>(
    request,
    'list_opening_receivables',
    { partyId: party.id },
  );
  const receipt = await backendCommand<Payment>(request, 'create_payment', {
    input: {
      idempotencyKey: 'polish-standalone-receipt',
      partyId: party.id,
      paymentDate: '2026-10-14',
      amountPaise: '1000',
      method: 'Bank',
      reference: 'Synthetic UTR 001',
      notes: '',
      allocations: [{ invoiceId: invoices[1].id, amountPaise: '1000' }],
    },
  });
  await backendCommand(request, 'save_preferences', {
    input: {
      density: 'COMPACT',
      salesColumns: 'DETAILED',
      entryColumns: 'STANDARD',
    },
  });
  return { ...masters, party, invoices, receipt, opening: openings[0] };
}

async function capture(page: Page, screen: string) {
  await mkdir(evidence, { recursive: true });
  for (const viewport of viewports) {
    await page.setViewportSize(viewport);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.locator('.register-scroll').evaluateAll((regions) => {
      for (const region of regions) region.scrollTop = 0;
    });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(viewport.width + 1);
    expect(
      await page
        .locator('.app-shell')
        .evaluate((shell) => getComputedStyle(shell).fontFamily),
    ).toContain('Segoe UI');
    await page.screenshot({
      path: `${evidence}/${screen}-${viewport.width}x${viewport.height}.png`,
    });
  }
  await assertNoSeriousAccessibilityIssues(page);
}

test('operator polish captures readable screens and saved statement references without changing report identity', async ({
  page,
  request,
}) => {
  const fixture = await seedPolish(request);
  await page.goto('/');
  await page.getByRole('button', { name: 'Parties', exact: true }).click();
  await page
    .getByRole('button', {
      name: `Select Party ${fixture.party.name}`,
      exact: true,
    })
    .click();
  await expect(
    page
      .locator('.statement-reference summary')
      .filter({ hasText: fixture.receipt.reference }),
  ).toBeVisible();
  await expect(
    page
      .locator('.statement-reference summary')
      .filter({ hasText: fixture.invoices[0].invoiceNumber }),
  ).toBeVisible();
  const reference = page
    .locator('.statement-reference summary')
    .filter({ hasText: fixture.receipt.reference });
  await reference.focus();
  await page.keyboard.press('Enter');
  await expect(
    page.getByText(fixture.receipt.id, { exact: true }),
  ).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(
    page.getByText(fixture.receipt.id, { exact: true }),
  ).toBeHidden();
  await capture(page, 'parties');

  await page.getByRole('button', { name: 'Reports', exact: true }).click();
  await page.getByRole('button', { name: 'Run report', exact: true }).click();
  await expect(page.locator('.report-table tbody tr')).toHaveCount(9);
  await expect(
    page.getByText('Outstanding · As of selected date', { exact: true }),
  ).toBeVisible();
  await capture(page, 'reports');
  await page
    .getByRole('button', { name: 'View current Party balances', exact: true })
    .click();
  await expect(
    page.getByRole('heading', { name: 'Parties', exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Reports', exact: true }).click();
  await page
    .getByRole('combobox', { name: 'Report', exact: true })
    .selectOption('STATEMENT');
  await page
    .getByRole('combobox', { name: 'Party', exact: true })
    .selectOption(fixture.party.id);
  await page.getByRole('button', { name: 'Run report', exact: true }).click();
  await expect(
    page
      .locator('.statement-reference summary')
      .filter({ hasText: fixture.receipt.reference }),
  ).toBeVisible();
  const pending = page.waitForEvent('download');
  await page
    .getByRole('button', { name: 'Export all rows (CSV)', exact: true })
    .click();
  const chunks: Buffer[] = [];
  for await (const chunk of await (await pending).createReadStream())
    chunks.push(Buffer.from(chunk));
  const csv = Buffer.concat(chunks).toString('utf8');
  expect(csv).toContain(fixture.receipt.idempotencyKey);
  expect(csv).toContain(`invoice:${fixture.invoices[0].id}`);
  await capture(page, 'statement');
});

test('shared typography preserves Sales, Items and Settings layouts', async ({
  page,
  request,
}) => {
  await seedPolish(request);
  await page.goto('/');
  for (const [route, screen] of [
    ['Sales', 'sales'],
    ['Items', 'items'],
    ['Settings', 'settings'],
  ] as const) {
    await page.getByRole('button', { name: route, exact: true }).click();
    await capture(page, screen);
  }
});

test('readable New Sale retains recent prices and continuous draft rows', async ({
  page,
  request,
}) => {
  const fixture = await seedPolish(request);
  const draft = syntheticInvoice(
    fixture.party,
    fixture.items[0],
    'polish-draft',
    6,
  );
  await backendCommand(request, 'save_draft', { input: draft });
  await page.goto('/');
  await page.getByRole('button', { name: 'Resume draft', exact: true }).click();
  await expect(page.locator('.line-table tbody tr')).toHaveCount(6);
  expect(
    await page
      .getByLabel('Rate 1', { exact: true })
      .evaluate((input) => getComputedStyle(input).fontSize),
  ).toBe('14px');
  expect(
    await page
      .locator('.history-table td')
      .first()
      .evaluate((cell) => getComputedStyle(cell).fontSize),
  ).toBe('13px');
  await page.getByLabel('Rate 1', { exact: true }).focus();
  await expect(
    page
      .getByRole('dialog', { name: 'Recent prices · row 1' })
      .getByRole('button', { name: /^Use / }),
  ).toHaveCount(5);
  await page.keyboard.press('Escape');
  await page.getByLabel('Bill date', { exact: true }).click();
  await capture(page, 'new-sale');
});

test('Payment-In save stays reachable in narrow and short windows with last-row clearance and exact manual allocations', async ({
  page,
  request,
}) => {
  const fixture = await seedPolish(request);
  const before = await backendCommand<Bootstrap>(request, 'bootstrap');
  await page.goto('/');
  await page.getByRole('button', { name: 'Payment-In', exact: true }).click();
  await page
    .getByRole('combobox', { name: 'Party', exact: true })
    .selectOption(fixture.party.id);
  const allocations = page.getByRole('region', {
    name: 'Outstanding receivables',
    exact: true,
  });
  await expect(allocations.locator('tbody tr')).toHaveCount(9);
  await expect(
    page.getByLabel('Receipt amount (₹)', { exact: true }),
  ).toHaveValue('');
  await expect(allocations.getByRole('textbox').first()).toHaveValue('');
  const save = page.getByRole('button', { name: 'Save receipt', exact: true });
  for (const viewport of [
    ...viewports,
    { width: 1024, height: 614 },
    { width: 1366, height: 614 },
  ]) {
    await page.setViewportSize(viewport);
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(save).toBeInViewport({ ratio: 1 });
    const last = allocations.getByRole('textbox').last();
    const fields = allocations.getByRole('textbox');
    await fields.nth((await fields.count()) - 2).focus();
    await page.keyboard.press('Tab');
    await expect(last).toBeFocused();
    await expect(last).toBeInViewport({ ratio: 1 });
    const inputBounds = await last.boundingBox();
    const bar = await page.locator('.payment-save-bar').boundingBox();
    const fixed = await page
      .locator('.payment-save-bar')
      .evaluate((element) => getComputedStyle(element).position === 'fixed');
    if (fixed)
      expect(inputBounds!.y + inputBounds!.height).toBeLessThanOrEqual(bar!.y);
    await page.evaluate(() =>
      window.scrollTo(0, document.documentElement.scrollHeight),
    );
    await expect(
      page.getByRole('button', { name: 'Next', exact: true }),
    ).toBeInViewport({ ratio: 1 });
    const next = await page
      .getByRole('button', { name: 'Next', exact: true })
      .boundingBox();
    if (fixed) expect(next!.y + next!.height).toBeLessThanOrEqual(bar!.y);
  }
  await capture(page, 'payment-in');
  await page.setViewportSize({ width: 1366, height: 614 });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: `${evidence}/payment-in-1366x614.png` });
  await page.getByLabel('Receipt amount (₹)', { exact: true }).fill('15.00');
  await page
    .getByLabel(`Allocate to ${fixture.invoices[2].invoiceNumber}`, {
      exact: true,
    })
    .fill('10.00');
  await page
    .getByRole('textbox', { name: /^Allocate to Opening/ })
    .fill('5.00');
  await save.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByText(/Receipt .* saved: ₹15\.00\./)).toBeVisible();
  const after = await backendCommand<Bootstrap>(request, 'bootstrap');
  expect(
    BigInt(
      after.parties.find((party) => party.id === fixture.party.id)!
        .outstandingPaise,
    ),
  ).toBe(
    BigInt(
      before.parties.find((party) => party.id === fixture.party.id)!
        .outstandingPaise,
    ) - 1500n,
  );
});
