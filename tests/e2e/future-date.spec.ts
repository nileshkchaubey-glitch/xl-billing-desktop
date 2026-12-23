import { expect, test } from '@playwright/test';
import type { Invoice, PaymentPage, Party } from '../../packages/contracts';
import {
  assertNoSeriousAccessibilityIssues,
  backendCommand,
  chooseParty,
  goToPage,
  seedMasters,
  syntheticInvoice,
} from './helpers';

const WARNING = 'This date is in the future. Check it.';
/** Today or a later day in India, as the forms show it. */
const inDays = (days: number) =>
  new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata' }).format(
    new Date(Date.now() + days * 86_400_000),
  );

test('a future date only warns, and a wrong receipt date can be put right (#202)', async ({
  page,
  request,
}, testInfo) => {
  expect((await request.post('/__test/reset')).ok()).toBe(true);
  const { party, items } = await seedMasters(request);
  const bill = await backendCommand<Invoice>(request, 'create_invoice', {
    input: {
      ...syntheticInvoice(party, items[0], 'future-date'),
      invoiceDate: inDays(0).split('/').reverse().join('-'),
    },
  });

  // New Sale: at the date and in the Save bar, which is always in view.
  await page.goto('/');
  await page.getByLabel('Due date (optional)', { exact: true }).fill(inDays(9));
  await expect(page.getByText(WARNING)).toHaveCount(0);
  await page.getByLabel('Bill date', { exact: true }).fill(inDays(1));
  for (const [width, height] of [
    [800, 600],
    [1024, 768],
    [1366, 768],
    [1920, 1080],
  ]) {
    await page.setViewportSize({ width, height });
    await expect(page.getByText(WARNING, { exact: true })).toBeVisible();
    await expect(page.getByText(`Bill date: ${WARNING}`)).toBeInViewport({
      ratio: 1,
    });
    await page.screenshot({
      path: testInfo.outputPath(`future-date-sale-${width}.png`),
    });
  }
  await assertNoSeriousAccessibilityIssues(page);
  await page.setViewportSize({ width: 1366, height: 768 });

  // Payment-In: the same warning, and the save goes through.
  await goToPage(page, 'Payment-In');
  await page.getByRole('button', { name: 'Discard', exact: true }).click();
  const amount = page.getByLabel('Receipt amount (₹)', { exact: true });
  const date = page.getByLabel('Payment date', { exact: true });
  const payNow = page.getByLabel(`Allocate to ${bill.invoiceNumber}`, {
    exact: true,
  });
  await chooseParty(page, party.name);
  await date.fill('01/01/2099');
  await expect(page.getByText(WARNING, { exact: true })).toBeVisible();
  await page.screenshot({
    path: testInfo.outputPath('future-date-payment-in.png'),
  });
  await amount.fill('105');
  await payNow.fill('105');
  await page.keyboard.press('F8');
  await expect(page.getByText('Receipt saved · ₹105.00')).toBeVisible();

  // Home counts it too, so it owes the same as Parties (#213).
  await goToPage(page, 'Home');
  await expect(page.getByTestId('dashboard-outstanding')).toHaveText('₹0.00');
  await expect(page.getByText('Nothing is due.')).toBeVisible();

  // The bill is paid, so the form does not offer it again.
  await goToPage(page, 'Payment-In');
  await chooseParty(page, party.name);
  await expect(page.getByText('No unpaid bills.')).toBeVisible();

  // After the wrong receipt is reversed, today's receipt can be saved.
  const receipts = await backendCommand<PaymentPage>(request, 'list_payments', {
    filter: {
      partyId: party.id,
      fromDate: null,
      toDate: null,
      offset: 0,
      limit: 25,
    },
  });
  await backendCommand(request, 'reverse_payment', {
    input: {
      paymentId: receipts.rows[0].id,
      idempotencyKey: 'reverse-wrong-year',
      reason: 'Synthetic wrong year',
    },
  });
  await page.reload();
  await goToPage(page, 'Payment-In');
  await chooseParty(page, party.name);
  await expect(date).toHaveValue(inDays(0));
  await expect(page.getByText(WARNING)).toHaveCount(0);
  await amount.fill('105');
  await payNow.fill('105');
  await page.keyboard.press('F8');
  await expect(page.getByText('Receipt saved · ₹105.00')).toBeVisible();
  const parties = await backendCommand<{ parties: Party[] }>(
    request,
    'bootstrap',
  );
  expect(parties.parties[0].outstandingPaise).toBe('0');
});
