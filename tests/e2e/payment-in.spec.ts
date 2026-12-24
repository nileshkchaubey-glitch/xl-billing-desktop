import { expect, test, type Page } from '@playwright/test';
import type { Invoice, PaymentPage } from '../../packages/contracts';
import {
  assertNoSeriousAccessibilityIssues,
  backendCommand,
  chooseParty,
  goToPage,
  holdEnter,
  seedMasters,
  syntheticInvoice,
} from './helpers';

const saveBar = (page: Page) => page.locator('.receipt-save-bar');

test('Payment-In by keyboard: one press saves once, a failed save keeps everything, Esc asks first', async ({
  page,
  request,
}, testInfo) => {
  const shot = (name: string) =>
    page.screenshot({ path: testInfo.outputPath(`payment-in-${name}.png`) });
  expect((await request.post('/__test/reset')).ok()).toBe(true);
  await page.clock.setFixedTime(new Date('2026-10-20T06:00:00Z'));
  const { party, items } = await seedMasters(request);
  const bills: Invoice[] = [];
  for (const [index, invoiceDate] of [
    '2026-10-01',
    '2026-10-09',
    '2026-10-15',
  ].entries())
    bills.push(
      await backendCommand<Invoice>(request, 'create_invoice', {
        input: {
          ...syntheticInvoice(party, items[0], `payment-in-${index}`),
          invoiceDate,
        },
      }),
    );
  // Each bill is ₹105.00.
  const balances = async () =>
    Promise.all(
      bills.map(
        async (bill) =>
          (
            await backendCommand<Invoice>(request, 'get_invoice', {
              id: bill.id,
            })
          ).balancePaise,
      ),
    );
  const sent: unknown[] = [];
  let failNext = true;
  await page.route('**/__test/command', async (route) => {
    const body = route.request().postDataJSON() as {
      command: string;
      args: unknown;
    };
    if (body.command !== 'create_payment') return route.continue();
    sent.push(body.args);
    if (!failNext) return route.continue();
    failNext = false;
    return route.fulfill({ json: { error: 'Synthetic save failure' } });
  });

  await page.goto('/');
  await goToPage(page, 'Payment-In');
  const picker = page.getByRole('combobox', { name: 'Party', exact: true });
  const amount = page.getByLabel('Receipt amount (₹)', { exact: true });
  await expect(picker).toBeFocused();
  await expect(page.getByRole('listbox')).toHaveCount(0);
  await shot('1-empty');

  // A mistake is shown at its own field, and the focus goes there.
  await page.keyboard.press('F8');
  await expect(
    page.getByText('Choose a party.', { exact: true }),
  ).toBeVisible();
  await expect(picker).toBeFocused();
  await page.keyboard.type(party.name.slice(0, 6));
  await expect(page.getByRole('listbox').getByRole('option')).toContainText(
    'To receive ₹315.00',
  );
  await shot('2-party-search');
  await page.keyboard.press('Enter');
  await expect(amount).toBeFocused();
  await page.keyboard.type('400');
  await expect(
    page
      .getByRole('region', { name: 'Outstanding receivables' })
      .getByRole('row'),
  ).toHaveCount(4);
  await page.keyboard.press('Control+s');
  await expect(page.getByText('Only ₹315.00 is due.')).toBeVisible();
  await expect(amount).toBeFocused();
  await assertNoSeriousAccessibilityIssues(page);
  await shot('3-mistake');
  expect(sent).toHaveLength(0);

  // Fill oldest first runs only when asked.
  await amount.fill('150');
  await expect(saveBar(page)).toContainText('₹150.00 left to match');
  await page.keyboard.press('Alt+a');
  const payNow = (index: number) =>
    page.getByLabel(`Allocate to ${bills[index].invoiceNumber}`, {
      exact: true,
    });
  await expect(payNow(0)).toHaveValue('105.00');
  await expect(payNow(1)).toHaveValue('45.00');
  await expect(payNow(2)).toHaveValue('');
  await expect(saveBar(page)).toContainText('₹150.00 matched ✓');
  await assertNoSeriousAccessibilityIssues(page);
  await shot('4-filled');

  await page.keyboard.press('Escape');
  await expect(
    page.getByRole('dialog', { name: 'Discard changes?' }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Keep editing' }),
  ).toBeFocused();
  await shot('5-discard');
  await page.keyboard.press('Enter');
  await expect(amount).toBeFocused();

  await page.keyboard.press('F8');
  const notSaved = page.getByRole('alert');
  await expect(notSaved).toContainText('Not saved. Synthetic save failure');
  await expect(amount).toHaveValue('150');
  await expect(payNow(1)).toHaveValue('45.00');
  await expect(amount).toBeFocused();
  await shot('6-not-saved');
  expect(await balances()).toEqual(['10500', '10500', '10500']);

  // Pressing the key twice still saves one receipt, with the first request key.
  await page.keyboard.press('F8');
  await page.keyboard.press('F8');
  const saved = page.getByText('Receipt saved · ₹150.00 · Demo Traders');
  await expect(saved).toBeInViewport({ ratio: 1 });
  await expect(notSaved).toBeHidden();
  await expect(saveBar(page)).toContainText('Last saved: ₹150.00');
  await expect(amount).toHaveValue('');
  await expect(picker).toBeFocused();
  // One more press keeps the message; it does not save or show an error.
  await page.keyboard.press('F8');
  await expect(saved).toBeVisible();
  await expect(notSaved).toBeHidden();
  await shot('7-saved');
  expect(sent).toHaveLength(2);
  expect(sent[1]).toEqual(sent[0]);
  const receipts = await backendCommand<PaymentPage>(request, 'list_payments', {
    filter: {
      partyId: party.id,
      fromDate: null,
      toDate: null,
      offset: 0,
      limit: 25,
    },
  });
  expect(receipts).toMatchObject({ totalRows: 1, activeTotalPaise: '15000' });
  expect(await balances()).toEqual(['0', '6000', '10500']);

  // History: DD/MM/YYYY, bill numbers and one Export button.
  const row = page.locator('.receipt-history-table tbody tr');
  await expect(row).toContainText('20/10/2026');
  await expect(row).toContainText(
    `${bills[0].invoiceNumber}, ${bills[1].invoiceNumber}`,
  );
  await expect(page.getByRole('button', { name: /^Export/ })).toHaveCount(1);

  // Nothing typed: Esc goes back without a question.
  await page.keyboard.press('Escape');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Sales', exact: true }),
  ).toBeVisible();
});

test('Payment-In keeps its form sizes and Save bar at 1024, 1366 and 1920', async ({
  page,
  request,
}, testInfo) => {
  expect((await request.post('/__test/reset')).ok()).toBe(true);
  const { party, items } = await seedMasters(request);
  await backendCommand(request, 'create_invoice', {
    input: syntheticInvoice(party, items[0], 'payment-in-size'),
  });
  await page.goto('/');
  await goToPage(page, 'Payment-In');
  await chooseParty(page, party.name);
  await page.getByLabel('Receipt amount (₹)', { exact: true }).fill('105');
  await page.getByRole('button', { name: 'Fill oldest first' }).click();
  const form = page.getByRole('form', { name: 'New receipt' });
  const save = page.getByRole('button', { name: 'Save receipt', exact: true });
  for (const [width, height] of [
    [1024, 768],
    [1366, 768],
    [1920, 1080],
  ]) {
    await page.setViewportSize({ width, height });
    await expect(save).toBeInViewport({ ratio: 1 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width + 1);
    const problems = await form.evaluate((element) => {
      const outer = element.getBoundingClientRect();
      const controls = [...element.querySelectorAll('input, select, button')];
      const boxes = controls.map((control) => control.getBoundingClientRect());
      return controls.flatMap((control, index) => {
        const box = boxes[index];
        const name =
          control.getAttribute('aria-label') ??
          control.parentElement?.innerText;
        const overlap = boxes.some(
          (other, at) =>
            at !== index &&
            box.left < other.right - 1 &&
            other.left < box.right - 1 &&
            box.top < other.bottom - 1 &&
            other.top < box.bottom - 1,
        );
        return [
          Math.round(box.height) !== 36 && `${name}: height ${box.height}`,
          (box.left < outer.left || box.right > outer.right) &&
            `${name}: outside the form`,
          box.width < 90 && `${name}: only ${box.width}px wide`,
          overlap && `${name}: covers another field`,
        ].filter(Boolean);
      });
    });
    expect(problems).toEqual([]);
    await page.screenshot({
      path: testInfo.outputPath(`payment-in-${width}.png`),
      fullPage: true,
    });
  }
  await expect(save).toHaveCSS('background-color', 'rgb(22, 101, 52)');
  await expect(
    page.getByRole('heading', { name: 'Payment-In', exact: true }),
  ).toHaveCSS('font-size', '20px');
  await expect(
    page.getByRole('heading', { name: 'Unpaid bills, oldest first' }),
  ).toHaveCSS('font-size', '16px');
});

test('an Enter that stays down opens Payment-In from Home but never saves it (#231)', async ({
  page,
  request,
}) => {
  expect((await request.post('/__test/reset')).ok()).toBe(true);
  await page.clock.setFixedTime(new Date('2026-10-15T06:00:00Z'));
  const { party, items } = await seedMasters(request);
  const bill = await backendCommand<Invoice>(request, 'create_invoice', {
    input: syntheticInvoice(party, items[0], 'held-enter'),
  });
  await page.goto('/');
  await goToPage(page, 'Home');
  await page
    .getByRole('button', {
      name: `Receive payment for bill ${bill.invoiceNumber}`,
    })
    .focus();
  await holdEnter(page);
  const amount = page.getByLabel('Receipt amount (₹)');
  await expect(amount).toHaveValue('105.00');
  await expect(amount).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByLabel('Payment method')).toBeFocused();
  const receipts = await backendCommand<PaymentPage>(request, 'list_payments', {
    filter: {
      partyId: null,
      fromDate: null,
      toDate: null,
      offset: 0,
      limit: 10,
    },
  });
  expect(receipts.totalRows).toBe(0);
});
