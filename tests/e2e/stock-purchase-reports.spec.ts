import { expect, test } from '@playwright/test';
import type { Party, PurchaseBill } from '../../packages/contracts';
import {
  assertNoSeriousAccessibilityIssues,
  backendCommand,
  goToPage,
  seedMasters,
} from './helpers';

// Stock and purchase reports (#102) through the real Rust bridge: opening
// stock → purchase → sale, then Stock Summary, Purchase Report, Who I have to
// pay and the Dashboard cards show the Rust numbers. Synthetic data only.

function todayIso() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

test('opening stock, a purchase and a sale show in the stock and purchase reports', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  expect((await request.post('/__test/reset')).ok()).toBe(true);
  const { items, party } = await seedMasters(request);
  const supplier = await backendCommand<Party>(request, 'create_party', {
    input: {
      name: 'Report Supplier — Synthetic',
      city: 'Sample City',
      phone: '0000000004',
      address: '',
      partyType: 'SUPPLIER',
    },
  });
  const today = todayIso();
  // Opening 5 @ ₹1.00, purchase 10 @ ₹2.00 = ₹20.00: 15 worth ₹25.00.
  await backendCommand(request, 'save_opening_stock', {
    input: {
      idempotencyKey: 'reports-e2e-opening',
      startDate: today,
      lines: [{ itemId: items[0].id, qty: '5', costRatePaise: '100' }],
    },
  });
  const bill = await backendCommand<PurchaseBill>(request, 'create_purchase', {
    input: {
      idempotencyKey: 'reports-e2e-purchase',
      supplierId: supplier.id,
      supplierBillNo: 'RPT-1',
      billDate: today,
      dueDate: null,
      notes: '',
      lines: [
        {
          itemId: items[0].id,
          packs: '',
          qty: '10',
          rateKind: 'UNIT',
          ratePaise: '200',
        },
      ],
      discount: { kind: 'AMOUNT', value: '0' },
      otherChargesLabel: '',
      otherChargesPaise: '0',
      roundOffPaise: null,
    },
  });
  expect(bill.totalPaise).toBe('2000');
  // Sale of 3 at the average: 3 × ₹25.00 / 15 = ₹5.00 cost; 12 left worth ₹20.00.
  await backendCommand(request, 'create_invoice', {
    input: {
      idempotencyKey: 'reports-e2e-sale',
      partyId: party.id,
      invoiceDate: today,
      dueDate: null,
      notes: 'Synthetic QA invoice. Not business data.',
      lines: [{ itemId: items[0].id, packs: '', qty: '3', ratePaise: '400' }],
      discount: { kind: 'AMOUNT', value: '0' },
      receivedPaise: '0',
      paymentMethod: 'Cash',
    },
  });

  await page.goto('/');
  await goToPage(page, 'Reports');
  const picker = page.getByRole('group', { name: 'Choose a report' });
  await picker
    .getByRole('region', { name: 'Stock', exact: true })
    .getByRole('button', { name: 'Stock Summary', exact: true })
    .click();
  await expect(page.getByTestId('stock-total-value')).toHaveText('₹20.00');
  const stockRows = page.getByRole('region', {
    name: 'Stock Summary rows',
    exact: true,
  });
  const row = stockRows.locator('tbody tr', { hasText: items[0].name });
  await expect(row).toContainText('12');
  await expect(row).toContainText('₹20.00');
  await expect(row).toContainText('₹1.667');
  await expect(stockRows.locator('.register-total-row')).toContainText(
    '₹20.00',
  );
  await assertNoSeriousAccessibilityIssues(page);

  const purchaseGroup = picker.getByRole('region', {
    name: 'Purchase',
    exact: true,
  });
  await purchaseGroup
    .getByRole('button', { name: 'Purchase Report', exact: true })
    .click();
  await expect(page.getByTestId('purchase-report-total')).toHaveText('₹20.00');
  await purchaseGroup
    .getByRole('button', { name: 'Who I have to pay', exact: true })
    .click();
  await expect(page.getByTestId('payables-total')).toHaveText('₹20.00');
  await expect(
    page.getByRole('region', { name: 'Who I have to pay rows', exact: true }),
  ).toContainText('Report Supplier — Synthetic');
  await assertNoSeriousAccessibilityIssues(page);
  // Wide tables scroll inside their own region; the page never scrolls sideways.
  expect(
    await page.evaluate(() => {
      const content = document.getElementById('main-content')!;
      return [
        document.documentElement.scrollWidth -
          document.documentElement.clientWidth,
        content.scrollWidth - content.clientWidth,
      ];
    }),
  ).toEqual([0, 0]);
  await page.screenshot({
    path: test.info().outputPath('who-i-have-to-pay.png'),
  });

  await goToPage(page, 'Home');
  await expect(page.getByTestId('dashboard-to-pay')).toHaveText('₹20.00');
  await expect(page.getByTestId('dashboard-stock-value')).toHaveText('₹20.00');
});
