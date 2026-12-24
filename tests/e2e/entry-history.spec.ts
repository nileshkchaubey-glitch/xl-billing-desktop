import { expect, test } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
const evidenceDirectory =
  process.env.XL_UI_EVIDENCE_DIR ?? 'artifacts/entry-history';
import type {
  Invoice,
  ItemRateHistory,
  PartyInvoiceHistory,
} from '../../packages/contracts';
import {
  assertNoSeriousAccessibilityIssues,
  backendCommand,
  seedMasters,
  syntheticInvoice,
} from './helpers';

for (const viewport of [
  { width: 1024, height: 768 },
  { width: 1366, height: 768 },
  { width: 1920, height: 1080 },
]) {
  test(`entry history at ${viewport.width}x${viewport.height}`, async ({
    page,
    request,
  }) => {
    expect((await request.post('/__test/reset')).ok()).toBe(true);
    const { party, items } = await seedMasters(request);
    for (let index = 1; index <= 8; index++) {
      const input = syntheticInvoice(party, items[0], `history-${index}`);
      input.invoiceDate = `2026-10-${String(index).padStart(2, '0')}`;
      input.lines[0].ratePaise = index < 7 ? '12345' : '99900';
      const saved = await backendCommand<Invoice>(request, 'create_invoice', {
        input,
      });
      if (index >= 7)
        await backendCommand(request, 'cancel_invoice', {
          input: {
            invoiceId: saved.id,
            expectedRevision: 1,
            idempotencyKey: `cancel-history-${index}`,
            reason: 'Synthetic cancelled history',
          },
        });
    }
    const history = await backendCommand<PartyInvoiceHistory>(
      request,
      'party_invoice_history',
      { partyId: party.id },
    );
    expect(history.invoices).toHaveLength(5);
    expect(history.invoices[0].status).toBe('CANCELLED');
    expect(history.invoices[0].balancePaise).toBe('0');
    const rates = await backendCommand<ItemRateHistory[]>(
      request,
      'item_rate_history',
      { partyId: party.id, itemId: items[0].id },
    );
    expect(rates).toHaveLength(5);
    expect(rates.every((row) => row.ratePaise === '12345')).toBe(true);
    await backendCommand(request, 'save_draft', {
      input: syntheticInvoice(party, items[0], 'history-draft', 6),
    });
    await page.setViewportSize(viewport);
    let releaseHistory: () => void = () => undefined;
    const historyGate = new Promise<void>((resolve) => {
      releaseHistory = resolve;
    });
    await page.route('**/__test/command', async (route) => {
      if (route.request().postDataJSON().command === 'party_invoice_history')
        await historyGate;
      await route.continue();
    });
    await page.goto('/');
    await page.getByRole('button', { name: 'Resume draft' }).click();
    const firstItem = page.getByRole('combobox', {
      name: 'Item 1',
      exact: true,
    });
    const region = page.getByRole('region', { name: 'Party recent invoices' });
    const disclosure = region.locator('details');
    await expect(disclosure).toHaveJSProperty('open', false);
    await region.getByText('Recent Party invoices', { exact: true }).click();
    await expect(disclosure).toHaveJSProperty('open', true);
    await firstItem.focus();
    releaseHistory();
    await expect(region.getByText('Cancelled', { exact: true })).toHaveCount(2);
    await expect(region.getByRole('row')).toHaveCount(6);
    await expect(firstItem).toBeInViewport({ ratio: 1 });
    const focusBounds = await firstItem.evaluate((node) => ({
      bottom: node.closest('tr')!.getBoundingClientRect().bottom,
      actions: document
        .querySelector('.invoice-actions')!
        .getBoundingClientRect().top,
    }));
    expect(focusBounds.bottom).toBeLessThanOrEqual(focusBounds.actions);
    await expect(
      region.getByText('Latest active invoice · saved Items / Rates'),
    ).toBeVisible();
    await expect(region.getByText('₹123.45')).toBeVisible();
    await region
      .getByRole('button', {
        name: history.invoices[0].invoiceNumber,
        exact: true,
      })
      .click();
    await expect(
      page.getByRole('dialog').getByTestId('invoice-print'),
    ).toContainText(history.invoices[0].invoiceNumber);
    await page.keyboard.press('Escape');
    await expect(
      region.getByRole('button', {
        name: history.invoices[0].invoiceNumber,
        exact: true,
      }),
    ).toBeFocused();
    // Hold the first rate response so Alt+Down also exercises a popup that
    // is mounted after the shortcut, before its measured placement is visible.
    let releaseRates: () => void = () => undefined;
    const rateGate = new Promise<void>((resolve) => {
      releaseRates = resolve;
    });
    await page.route('**/__test/command', async (route) => {
      if (route.request().postDataJSON().command === 'item_rate_history')
        await rateGate;
      await route.fallback();
    });
    await page.getByLabel('Rate 2', { exact: true }).fill('88.88');
    await page.keyboard.press('Alt+ArrowDown');
    releaseRates();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('button', { name: /^Use / })).toHaveCount(5);
    // The prices never cover the totals: beside the card or above the strip.
    const prices = (await dialog.boundingBox())!;
    const totals = (await page.locator('.invoice-side').boundingBox())!;
    expect(
      prices.x + prices.width <= totals.x ||
        prices.y + prices.height <= totals.y,
    ).toBe(true);
    await mkdir(evidenceDirectory, { recursive: true });
    await page.screenshot({
      path: `${evidenceDirectory}/rates-${viewport.width}.png`,
    });
    await expect(dialog).toBeFocused();
    await assertNoSeriousAccessibilityIssues(page);
    await expect(dialog).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(
      dialog.getByRole('button', { name: /^Use / }).first(),
    ).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByLabel('Rate 2', { exact: true })).toHaveValue(
      '123.45',
    );
    await expect(page.getByLabel('Rate 2', { exact: true })).toBeFocused();
    await expect(page.getByLabel('Rate 1', { exact: true })).toHaveValue(
      '4.20',
    );
    await page.keyboard.press('Enter');
    await expect(
      page.getByRole('combobox', { name: 'Item 3', exact: true }),
    ).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(
      page.getByRole('button', { name: 'Save invoice F8', exact: true }),
    ).toBeInViewport();
    expect(
      await page
        .locator('.line-table-wrap')
        .evaluate((node) => node.scrollHeight - node.clientHeight),
    ).toBeLessThanOrEqual(1);
    // Include the Party panel in the visual record; row entry still scrolls on the main page.
    await region.scrollIntoViewIfNeeded();
    await mkdir(evidenceDirectory, { recursive: true });
    await page.screenshot({
      path: `${evidenceDirectory}/history-${viewport.width}.png`,
      fullPage: true,
    });
    await assertNoSeriousAccessibilityIssues(page);
    await page.reload();
    await page.getByRole('button', { name: 'Resume draft' }).click();
    await expect(page.getByLabel('Rate 2', { exact: true })).toHaveValue(
      '123.45',
    );
    await expect(disclosure).toHaveJSProperty('open', false);
    await region.getByText('Recent Party invoices', { exact: true }).click();
    await expect(region.getByRole('row')).toHaveCount(6);
  });
}
