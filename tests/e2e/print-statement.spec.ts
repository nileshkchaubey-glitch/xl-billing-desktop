import { expect, test, type Locator, type Page } from '@playwright/test';
import type { Invoice, Payment } from '../../packages/contracts';
import { SYNTHETIC_BUSINESS } from '../fixtures/synthetic';
import {
  backendCommand,
  chooseParty,
  chooseReport,
  goToPage,
  seedMasters,
  syntheticInvoice,
} from './helpers';

// What a customer gets on paper (#216): the shop of Settings, DD/MM/YYYY and
// bill numbers. No name of the app, no ISO date and no internal code.

const CODE = /[0-9a-f]{8}-[0-9a-f]{4}-/;

async function checkPaper(page: Page, sheet: Locator, path: string) {
  await expect(sheet).toContainText(SYNTHETIC_BUSINESS.name);
  await expect(sheet).toContainText(SYNTHETIC_BUSINESS.address);
  await expect(sheet).toContainText(`Phone: ${SYNTHETIC_BUSINESS.phone}`);
  await expect(sheet).not.toContainText('XL Billing');
  await expect(sheet).not.toContainText(/\d{4}-\d{2}-\d{2}/);
  await expect(sheet).not.toContainText(CODE);
  const pdf = await page.pdf({ path, preferCSSPageSize: true });
  const boxes = [
    ...pdf.toString('latin1').matchAll(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/g),
  ];
  expect(boxes.map((box) => Math.round(+box[1]))).toEqual([420]); // one A5 page
}

test('statement and receipt show the shop, simple dates and bill numbers', async ({
  page,
  request,
}, testInfo) => {
  expect((await request.post('/__test/reset')).ok()).toBe(true);
  const { party, items } = await seedMasters(request);
  const bills: Invoice[] = [];
  for (const key of ['paper-1', 'paper-2'])
    bills.push(
      await backendCommand<Invoice>(request, 'create_invoice', {
        // The first bill is part paid on the bill itself.
        input: {
          ...syntheticInvoice(party, items[0], key),
          receivedPaise: key === 'paper-1' ? '500' : '0',
        },
      }),
    );
  const receipt = await backendCommand<Payment>(request, 'create_payment', {
    input: {
      idempotencyKey: 'paper-receipt',
      partyId: party.id,
      paymentDate: '2026-10-19',
      amountPaise: '3000',
      method: 'UPI',
      reference: 'UTR SYNTH 1',
      notes: '',
      allocations: bills.map((bill, index) => ({
        invoiceId: bill.id,
        amountPaise: index ? '2000' : '1000',
      })),
      openingAllocations: [],
    },
  });
  const numbers = bills.map((bill) => bill.invoiceNumber);

  await page.goto('/');
  await goToPage(page, 'Reports');
  await chooseReport(page, 'Party Statement');
  await chooseParty(page, party.name);
  await page.getByRole('button', { name: 'Run report' }).click();
  await page.getByRole('button', { name: 'Preview / print statement' }).click();
  const statement = page.getByRole('article', {
    name: 'Complete Party statement',
  });
  await checkPaper(page, statement, testInfo.outputPath('statement.pdf'));
  await expect(statement).toContainText(
    `19/10/2026ReceiptUPI · UTR SYNTH 1 · ${numbers.join(', ')}₹0.00₹30.00`,
  );
  await expect(statement).toContainText(`ReceiptCash · ${numbers[0]}`);
  await page.keyboard.press('Escape');

  await goToPage(page, 'Payment-In');
  await page
    .getByRole('row')
    .filter({ hasText: `Receipt #${receipt.id.slice(0, 6)}` })
    .getByRole('button', { name: 'Print / PDF…' })
    .click();
  const paper = page.getByRole('article', { name: 'Saved payment receipt' });
  await checkPaper(page, paper, testInfo.outputPath('receipt.pdf'));
  await expect(paper.getByRole('row')).toHaveText([
    'Bill no.Amount paid',
    `${numbers[0]}₹10.00`,
    `${numbers[1]}₹20.00`,
  ]);
});
