import { expect, test } from '@playwright/test';
import type { Invoice } from '../../packages/contracts';
import {
  backendCommand,
  goToPage,
  seedMasters,
  syntheticInvoice,
} from './helpers';

// Bills of one day in saved order, F2 after a save and the kept draft (#228).

function todayIso() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

test('bills of one day show in saved order; F2 opens the next New Sale; Esc keeps the draft', async ({
  page,
  request,
}) => {
  expect((await request.post('/__test/reset')).ok()).toBe(true);
  const { party, items } = await seedMasters(request);
  const saved: string[] = [];
  for (let index = 0; index < 7; index++) {
    const input = syntheticInvoice(party, items[0], `day-order-${index}`);
    input.invoiceDate = todayIso();
    const bill = await backendCommand<Invoice>(request, 'create_invoice', {
      input,
    });
    saved.push(bill.invoiceNumber);
  }
  const newest = [...saved].reverse();

  await page.goto('/');
  await goToPage(page, 'Sale');
  const numbers = page.getByRole('button', { name: /^Open invoice / });
  await expect(numbers).toHaveText(newest);
  await goToPage(page, 'Home');
  await expect(page.locator('.home-bills tbody tr')).toHaveCount(5);
  // The first cell: the last one holds the Receive button.
  await expect(
    page.locator('.home-bills tbody td:first-child .invoice-link'),
  ).toHaveText(newest.slice(0, 5));

  // A new bill saved with F8, then F2 for the next one.
  await page.keyboard.press('F2');
  const partyBox = page.getByRole('combobox', { name: 'Party', exact: true });
  await expect(partyBox).toBeFocused();
  await partyBox.fill(party.name);
  await page.keyboard.press('Enter');
  const item = page.getByRole('combobox', { name: 'Item 1', exact: true });
  await item.fill(items[0].name);
  await page.keyboard.press('Enter');
  const qty = page.getByLabel('Qty 1', { exact: true });
  await qty.fill('5');
  await page.keyboard.press('F8');
  await expect(page.locator('.app-shell')).toHaveAttribute(
    'data-screen',
    'detail',
  );
  await page.keyboard.press('F2');
  await expect(partyBox).toBeFocused();
  await expect(partyBox).toHaveValue('');

  // A bill that is not finished: Esc closes the question and keeps the draft.
  await partyBox.fill(party.name);
  await page.keyboard.press('Enter');
  await item.fill(items[1].name);
  await page.keyboard.press('Enter');
  await qty.fill('3');
  await expect(page.locator('.draft-chip')).toHaveText(
    'Draft saved on this device',
  );
  await page.reload();
  const question = page.getByRole('dialog', {
    name: 'Resume your saved draft?',
  });
  await expect(question).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(question).toHaveCount(0);
  await expect(page.locator('.app-shell')).toHaveAttribute(
    'data-screen',
    'sales',
  );
  await page.keyboard.press('F2');
  await expect(question).toBeVisible();
  await question
    .getByRole('button', { name: 'Resume draft', exact: true })
    .click();
  await expect(partyBox).toHaveValue(party.name);
  await expect(item).toHaveValue(items[1].name);
});
