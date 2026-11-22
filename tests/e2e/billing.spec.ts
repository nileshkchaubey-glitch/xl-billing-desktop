import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { Bootstrap, Invoice, Item, Party } from '../../packages/contracts';
import {
  FIVE_LINE_ENTRY,
  FIVE_LINE_SUBTOTAL_PAISE,
  HOSTILE_ITEM_NAME,
  HOSTILE_PARTY_NAME,
  SYNTHETIC_BUSINESS,
  SYNTHETIC_ITEMS,
  SYNTHETIC_PARTY,
} from '../fixtures/synthetic';
import {
  assertNoSeriousAccessibilityIssues,
  backendCommand,
  seedMasters,
  syntheticInvoice,
} from './helpers';

const evidence = resolve(
  process.env.XL_E2E_EVIDENCE ?? 'artifacts/rapid-mvp/e2e',
);

test.beforeEach(async ({ request, page }) => {
  const reset = await request.post('/__test/reset');
  expect(reset.ok()).toBe(true);
  await page.clock.setFixedTime(new Date('2026-10-15T03:00:00Z'));
  await mkdir(evidence, { recursive: true });
});

test('Save & Print text contrast survives keyboard focus and hover', async ({
  page,
  request,
}) => {
  await seedMasters(request);
  await page.goto('/');
  const savePrint = page.getByRole('button', { name: 'Save & Print F9' });
  await expect(savePrint).toBeVisible();

  for (const state of ['rest', 'keyboard', 'hover']) {
    if (state === 'keyboard') {
      await page.getByRole('button', { name: 'Cancel / Back' }).focus();
      await page.keyboard.press('Tab');
      await expect(savePrint).toBeFocused();
      await expect(savePrint).toHaveCSS('outline-style', 'solid');
      await expect(savePrint).toHaveCSS('outline-width', '2px');
    }
    if (state === 'hover') await savePrint.hover();

    // Axe checks both the label and its inherited F9 hint against the real cascade.
    const result = await new AxeBuilder({ page })
      .include('.invoice-save-print')
      .withRules(['color-contrast'])
      .analyze();
    expect(result.violations, `Save & Print contrast at ${state}`).toEqual([]);
  }
});

test('business setup and quick-create masters keep the working invoice', async ({
  page,
  request,
}) => {
  await page.goto('/');
  await page
    .getByLabel('Business name', { exact: true })
    .fill(SYNTHETIC_BUSINESS.name);
  await page
    .getByLabel('Business address', { exact: true })
    .fill(SYNTHETIC_BUSINESS.address);
  await page
    .getByLabel('Business phone', { exact: true })
    .fill(SYNTHETIC_BUSINESS.phone);
  await page.getByRole('button', { name: 'Save business & start' }).click();
  await expect(
    page.getByRole('heading', { name: 'New Sale', exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: '+ Add Party', exact: true }).click();
  const partyDialog = page.getByRole('dialog', { name: 'Add Party' });
  await partyDialog
    .getByLabel('Party name', { exact: true })
    .fill(SYNTHETIC_PARTY.name);
  await partyDialog
    .getByRole('button', { name: 'Create Party', exact: true })
    .click();
  await expect(
    page.getByRole('combobox', { name: 'Party', exact: true }),
  ).toHaveValue(SYNTHETIC_PARTY.name);
  await page.getByRole('combobox', { name: 'Item 1', exact: true }).focus();
  await page.keyboard.press('Enter');
  const itemDialog = page.getByRole('dialog', { name: 'Add Item' });
  await itemDialog
    .getByLabel('Item name', { exact: true })
    .fill(SYNTHETIC_ITEMS[0].name);
  await itemDialog.getByLabel('Sale rate (₹)', { exact: true }).fill('4.20');
  await itemDialog
    .getByRole('button', { name: 'Create Item', exact: true })
    .click();
  await expect(
    page.getByRole('combobox', { name: 'Party', exact: true }),
  ).toHaveValue(SYNTHETIC_PARTY.name);
  await expect(
    page.getByRole('combobox', { name: 'Item 1', exact: true }),
  ).toHaveValue(SYNTHETIC_ITEMS[0].name);
  await page.getByLabel('Qty 1', { exact: true }).fill('25');
  await expect(page.getByTestId('grand-total')).toHaveText('₹105.00');
  await assertNoSeriousAccessibilityIssues(page);
  const state = await backendCommand<Bootstrap>(request, 'bootstrap');
  expect(state.business?.name).toBe(SYNTHETIC_BUSINESS.name);
  expect(state.parties).toHaveLength(1);
  expect(state.items).toHaveLength(1);
});

test('five-line keyboard sale persists through Rust restart and matches print totals', async ({
  page,
  request,
}) => {
  const { party } = await seedMasters(request);
  // Record the app's print request without starting a second browser print job.
  await page.addInitScript(() => {
    window.print = () => {
      const root = document.documentElement;
      const requests = Number(root.dataset.printRequests ?? 0);
      root.dataset.printRequests = String(requests + 1);
    };
  });
  const errors: string[] = [];
  const externalRequests: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('request', (requestEvent) => {
    if (
      !requestEvent.url().startsWith('http://127.0.0.1:1420') &&
      !requestEvent.url().startsWith('data:')
    )
      externalRequests.push(requestEvent.url());
  });
  await page.goto('/');
  const started = Date.now();
  await expect(page.getByLabel('Bill date', { exact: true })).toHaveValue(
    '15/10/2026',
  );
  await expect(
    page.getByRole('combobox', { name: 'Party', exact: true }),
  ).toBeFocused();
  await page.keyboard.type(party.name, { delay: 10 });
  await page.keyboard.press('Enter');
  for (const [index, line] of FIVE_LINE_ENTRY.entries()) {
    await expect(
      page.getByRole('combobox', { name: `Item ${index + 1}`, exact: true }),
    ).toBeFocused();
    await page.keyboard.type(SYNTHETIC_ITEMS[index].name, { delay: 10 });
    await page.keyboard.press('Enter');
    await expect(
      page.getByLabel(`Packs ${index + 1}`, { exact: true }),
    ).toBeFocused();
    await page.keyboard.type(line.packs, { delay: 10 });
    await page.keyboard.press('Tab');
    await page.keyboard.press('ControlOrMeta+A');
    await page.keyboard.type(line.qty, { delay: 10 });
    await page.keyboard.press('Tab');
    await page.keyboard.press('ControlOrMeta+A');
    await page.keyboard.type(line.rate, { delay: 10 });
    await expect(
      page.getByLabel(`Final Qty ${index + 1}`, { exact: true }),
    ).toHaveText(line.finalQty);
    if (index < FIVE_LINE_ENTRY.length - 1) await page.keyboard.press('Enter');
  }
  // Rate -> remove-row action -> Add row -> Notes -> discount type -> discount -> Received.
  for (let tab = 0; tab < 6; tab += 1) await page.keyboard.press('Tab');
  await expect(
    page.getByLabel('Received now (₹)', { exact: true }),
  ).toBeFocused();
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.type('50.00', { delay: 10 });
  const entryMilliseconds = Date.now() - started;
  expect(entryMilliseconds).toBeLessThan(45_000);
  await expect(page.getByTestId('grand-total')).toHaveText('₹1,000.00');
  for (const viewport of [
    { width: 1366, height: 768 },
    { width: 1920, height: 1080 },
  ]) {
    await page.setViewportSize(viewport);
    const save = page.getByRole('button', { name: /^Save invoice/ });
    const box = await save.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.y + box!.height).toBeLessThanOrEqual(viewport.height);
    // Summary follows the content-driven table; use the main page scrollbar.
    await page.evaluate(() =>
      window.scrollTo(0, document.documentElement.scrollHeight),
    );
    const total = await page.getByTestId('grand-total').boundingBox();
    expect(total).not.toBeNull();
    expect(total!.y + total!.height).toBeLessThanOrEqual(viewport.height);
    const footer = await page.locator('footer.invoice-actions').boundingBox();
    const summary = await page.locator('.summary').boundingBox();
    expect(footer).not.toBeNull();
    expect(summary).not.toBeNull();
    expect(summary!.y + summary!.height).toBeLessThanOrEqual(footer!.y);
    await page.screenshot({
      path: resolve(
        evidence,
        `new-sale-${viewport.width}x${viewport.height}.png`,
      ),
    });
  }
  await page.setViewportSize({ width: 1366, height: 768 });
  await assertNoSeriousAccessibilityIssues(page);
  const saveStarted = Date.now();
  await page.keyboard.press('F8');
  await expect(
    page.getByRole('button', { name: 'Print invoice', exact: true }),
  ).toBeVisible();
  await expect(page.locator('html')).not.toHaveAttribute('data-print-requests');
  const saveMilliseconds = Date.now() - saveStarted;
  const before = await backendCommand<Bootstrap>(request, 'bootstrap');
  expect(before.invoices).toHaveLength(1);
  expect(before.draft).toBeNull();
  const stored = await backendCommand<Invoice>(request, 'get_invoice', {
    id: before.invoices[0].id,
  });
  expect(stored.totalPaise).toBe(FIVE_LINE_SUBTOTAL_PAISE);
  expect(stored.receivedPaise).toBe('5000');
  expect(stored.balancePaise).toBe('95000');
  expect(stored.lines.map((line) => line.finalQty)).toEqual(
    FIVE_LINE_ENTRY.map((line) => line.finalQty),
  );
  expect(stored.lines.map((line) => line.amountPaise)).toEqual(
    FIVE_LINE_ENTRY.map((line) => line.amountPaise),
  );
  await request.post('/__test/restart');
  await page.reload();
  const after = await backendCommand<Invoice>(request, 'get_invoice', {
    id: stored.id,
  });
  expect(after).toEqual(stored);
  await page.getByRole('button', { name: 'Sales', exact: true }).click();
  await page
    .getByRole('button', {
      name: `Open invoice ${stored.invoiceNumber}`,
      exact: true,
    })
    .click();
  await page
    .getByRole('button', { name: 'Print invoice', exact: true })
    .click();
  await expect(page.locator('html')).toHaveAttribute(
    'data-print-requests',
    '1',
  );
  const print = page.getByTestId('invoice-print');
  await expect(print).toContainText(stored.invoiceNumber);
  await expect(print).toContainText('₹1,000.00');
  await expect(print).toContainText('₹50.00');
  await expect(print).toContainText('₹950.00');
  for (const item of SYNTHETIC_ITEMS)
    await expect(print).toContainText(item.name);
  await page.screenshot({
    path: resolve(evidence, 'five-line-print-preview.png'),
    fullPage: true,
  });
  await page.pdf({
    path: resolve(evidence, 'keyboard-invoice-5-lines-A5.pdf'),
    preferCSSPageSize: true,
    printBackground: true,
  });
  await writeFile(
    resolve(evidence, 'keyboard-timing.json'),
    JSON.stringify(
      {
        entryMilliseconds,
        saveMilliseconds,
        keyDelayMilliseconds: 10,
        lineCount: 5,
        environment:
          'Linux Chromium; real Rust SQLite backend via test-only adapter',
        windowsVerified: false,
      },
      null,
      2,
    ) + '\n',
  );
  expect(errors).toEqual([]);
  expect(externalRequests).toEqual([]);
});

test('working draft resumes after backend restart and overpayment cannot save', async ({
  page,
  request,
}) => {
  const { party, items } = await seedMasters(request);
  const draft = syntheticInvoice(party, items[0], 'resume-draft');
  await backendCommand(request, 'save_draft', { input: draft });
  await request.post('/__test/restart');
  await page.goto('/');
  await page.getByRole('button', { name: /Resume draft/i }).click();
  await expect(
    page.getByRole('combobox', { name: 'Party', exact: true }),
  ).toHaveValue(party.name);
  await expect(page.getByLabel('Qty 1', { exact: true })).toHaveValue('25');
  await page.getByLabel('Received now (₹)', { exact: true }).fill('106.00');
  await page.keyboard.press('F8');
  await expect(page.getByText(/Received cannot exceed/i).first()).toBeVisible();
  expect(
    (await backendCommand<Bootstrap>(request, 'bootstrap')).invoices,
  ).toHaveLength(0);
  await page.getByLabel('Received now (₹)', { exact: true }).fill('50.00');
  await page.evaluate(() =>
    window.scrollTo(0, document.documentElement.scrollHeight),
  );
  const footer = await page.locator('footer.invoice-actions').boundingBox();
  const balance = await page.getByTestId('balance-due').boundingBox();
  expect(balance!.y + balance!.height).toBeLessThanOrEqual(footer!.y);
  await page.keyboard.press('F8');
  await expect(
    page.getByRole('button', { name: 'Print invoice', exact: true }),
  ).toBeVisible();
  const state = await backendCommand<Bootstrap>(request, 'bootstrap');
  expect(state.draft).toBeNull();
  expect(state.invoices[0].receivedPaise).toBe('5000');
  expect(state.invoices[0].balancePaise).toBe('5500');
});

test('customer and item markup stays plain text in saved and printed invoices', async ({
  page,
  request,
}) => {
  await backendCommand(request, 'save_business', { input: SYNTHETIC_BUSINESS });
  const party = await backendCommand<Party>(request, 'create_party', {
    input: { ...SYNTHETIC_PARTY, name: HOSTILE_PARTY_NAME },
  });
  const item = await backendCommand<Item>(request, 'create_item', {
    input: { ...SYNTHETIC_ITEMS[0], name: HOSTILE_ITEM_NAME },
  });
  const invoice = await backendCommand<Invoice>(request, 'create_invoice', {
    input: syntheticInvoice(party, item, 'xss-invoice'),
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Sales', exact: true }).click();
  await page
    .getByRole('button', {
      name: `Open invoice ${invoice.invoiceNumber}`,
      exact: true,
    })
    .click();
  await page
    .getByRole('button', { name: 'Print invoice', exact: true })
    .click();
  await expect(page.getByTestId('invoice-print')).toContainText(
    HOSTILE_PARTY_NAME,
  );
  await expect(page.getByTestId('invoice-print')).toContainText(
    HOSTILE_ITEM_NAME,
  );
  expect(await page.evaluate(() => '__xssExecuted' in window)).toBe(false);
  await expect(
    page.getByTestId('invoice-print').locator('script, img'),
  ).toHaveCount(0);
});

test('synthetic one, five and forty-line invoices produce both A5 template PDF samples', async ({
  page,
  request,
}) => {
  const { party, items } = await seedMasters(request);
  const invoices: Invoice[] = [];
  for (const count of [1, 5, 40]) {
    invoices.push(
      await backendCommand<Invoice>(request, 'create_invoice', {
        input: syntheticInvoice(party, items[0], `pdf-${count}`, count),
      }),
    );
  }
  await page.goto('/');
  for (const invoice of invoices) {
    await page.getByRole('button', { name: 'Sales', exact: true }).click();
    await page
      .getByRole('button', {
        name: `Open invoice ${invoice.invoiceNumber}`,
        exact: true,
      })
      .click();
    await expect(page.getByLabel('Paper size')).toHaveCount(0);
    for (const template of ['classic', 'compact-wholesale-a5']) {
      await page
        .getByRole('combobox', { name: 'Print template', exact: true })
        .selectOption(template);
      await expect(page.getByTestId('invoice-print')).toHaveClass(
        `print-document paper-a5${template === 'classic' ? '' : ' print-compact-wholesale'}`,
      );
      await expect(
        page.getByTestId('invoice-print').locator('tbody tr'),
      ).toHaveCount(invoice.lines.length);
      const pdf = await page.pdf({
        path: resolve(
          evidence,
          `invoice-${invoice.lines.length}-lines-${template}-A5.pdf`,
        ),
        preferCSSPageSize: true,
        printBackground: true,
      });
      expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
      expect(pdf.byteLength).toBeGreaterThan(1000);
    }
  }
});
