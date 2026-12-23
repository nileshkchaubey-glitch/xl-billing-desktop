import { expect, test } from '@playwright/test';
import {
  backendCommand,
  chooseReport,
  goToPage,
  seedMasters,
  syntheticInvoice,
} from './helpers';
import type { Invoice, Party } from '../../packages/contracts';

test('a bill without a Due date is late from the next day on Home, Pending Payments and the Ageing report', async ({
  page,
  request,
}) => {
  expect((await request.post('/__test/reset')).ok()).toBe(true);
  await page.clock.setFixedTime(new Date('2026-10-16T06:00:00Z'));
  const { items } = await seedMasters(request);
  const party = await backendCommand<Party>(request, 'create_party', {
    input: {
      name: 'Late Rule — Synthetic',
      city: 'Sample City',
      phone: '',
      address: '',
      creation: {
        idempotencyKey: 'late-opening',
        openingDate: '2026-09-01',
        openingBalancePaise: '7000',
      },
    },
  });
  const bill = (
    key: string,
    invoiceDate: string,
    dueDate: string | null = null,
    receivedPaise = '0',
  ) =>
    backendCommand<Invoice>(request, 'create_invoice', {
      input: {
        ...syntheticInvoice(party, items[0], `late-${key}`),
        invoiceDate,
        dueDate,
        receivedPaise,
      },
    });
  const paid = await bill('paid', '2026-10-10', null, '10500');
  const later = await bill('later', '2026-10-11', '2026-10-31');
  const yesterday = await bill('yesterday', '2026-10-15');
  const today = await bill('today', '2026-10-16');

  await page.goto('/');
  await goToPage(page, 'Home');
  const ask = page.getByRole('region', { name: 'Ask for payment' });
  await expect(page.getByText('1 party late', { exact: true })).toBeVisible();
  await expect(ask.getByText('Late 1 day', { exact: true })).toBeVisible();
  await expect(ask.getByText('1 late bill', { exact: true })).toBeVisible();
  await expect(ask.locator('.home-late')).toHaveText('₹105.00');
  await ask.getByRole('button', { name: /^Payment reminder for / }).click();
  const message = page.getByLabel('Message', { exact: true });
  await expect(message).toHaveValue(/\nLate: ₹105\.00\n/);
  await expect(message).toHaveValue(
    new RegExp(`${yesterday.invoiceNumber} · bill date 15/10/2026 · ₹105\\.00`),
  );
  await expect(message).not.toHaveValue(/due date/i);
  await page.keyboard.press('Escape');

  await goToPage(page, 'Pending Payments');
  const bills = page.locator('tr[data-invoice-id]');
  await expect(bills).toHaveCount(3);
  const dueDate = page.getByRole('combobox', { name: 'Due date', exact: true });
  for (const [filter, invoice] of [
    ['Overdue', yesterday],
    ['Due today', today],
    ['Upcoming', later],
  ] as const) {
    await dueDate.selectOption(filter);
    await expect(bills).toHaveCount(1);
    await expect(bills).toContainText(invoice.invoiceNumber);
  }

  await goToPage(page, 'Reports');
  await chooseReport(page, 'Overdue by days (Ageing)');
  await page.getByRole('button', { name: 'Run report' }).click();
  const records = page.getByRole('region', { name: 'Report records' });
  const row = (text: string) => records.locator('tbody tr', { hasText: text });
  await expect(records.locator('tbody tr')).toHaveCount(4);
  await expect(row(yesterday.invoiceNumber)).toContainText('1–30 days');
  await expect(row(today.invoiceNumber)).toContainText('Not due');
  await expect(row(later.invoiceNumber)).toContainText('Not due');
  await expect(row('Opening receivable')).toContainText('No due date');
  await expect(row(paid.invoiceNumber)).toHaveCount(0);
});
