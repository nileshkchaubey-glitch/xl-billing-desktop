import { expect, test } from '@playwright/test';
import type {
  Bootstrap,
  Business,
  Invoice,
  Item,
  Party,
} from '../../../packages/contracts';
import { backendCommand } from '../helpers';

// Deliberately isolated from ordinary English synthetic acceptance fixtures.
const businessInput = {
  name: 'Synthetic नमूना વેપાર 😀',
  address: 'Synthetic पता સરનામું',
  phone: '0000000000',
};
const partyInput = {
  name: 'Synthetic नमूना ગ્રાહક e\u0301 😀',
  address: 'Synthetic पता સરનામું 17',
  phone: '0000000001',
};
const itemInput = {
  name: 'Synthetic चावल ચોખા 😀',
  unit: 'किलो',
  saleRatePaise: '420',
  qtyPrecision: 3,
  brand: 'Synthetic ब्रांड',
  packing: 'Synthetic પેકિંગ',
};
const notes =
  'Synthetic compatibility <b>literal</b> नमूना વેપારી\nDecomposed e\u0301 and 😀';

test('Unicode business data survives draft restart, issue and saved print views while controls remain English', async ({
  page,
  request,
}) => {
  expect((await request.post('/__test/reset')).ok()).toBe(true);
  await page.clock.setFixedTime(new Date('2026-10-15T03:00:00Z'));
  const business = await backendCommand<Business>(request, 'save_business', {
    input: businessInput,
  });
  const party = await backendCommand<Party>(request, 'create_party', {
    input: partyInput,
  });
  const item = await backendCommand<Item>(request, 'create_item', {
    input: itemInput,
  });
  expect(business).toMatchObject(businessInput);
  expect(party).toMatchObject(partyInput);
  expect(item).toMatchObject(itemInput);
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(
    page.getByRole('heading', { name: 'New Sale', exact: true }),
  ).toBeVisible();
  const partyField = page.getByRole('combobox', {
    name: 'Party',
    exact: true,
  });
  await partyField.fill(party.name);
  await partyField.press('Enter');
  const itemField = page.getByRole('combobox', {
    name: 'Item 1',
    exact: true,
  });
  await itemField.fill(item.name);
  await itemField.press('Enter');
  await page.getByLabel('Qty 1', { exact: true }).fill('1.25');
  await page.getByLabel('Rate 1', { exact: true }).fill('4.20');
  await page
    .getByRole('textbox', { name: 'Notes (optional)', exact: true })
    .fill(notes);
  await expect
    .poll(
      async () =>
        (await backendCommand<Bootstrap>(request, 'bootstrap')).draft?.notes,
    )
    .toBe(notes);
  expect((await request.post('/__test/restart')).ok()).toBe(true);
  await page.reload();
  await page.getByRole('button', { name: 'Resume draft', exact: true }).click();
  await expect(partyField).toHaveValue(party.name);
  await expect(itemField).toHaveValue(item.name);
  await expect(
    page.getByRole('textbox', { name: 'Notes (optional)', exact: true }),
  ).toHaveValue(notes);
  await page.keyboard.press('F8');
  const print = page.getByTestId('invoice-print');
  await expect(print).toBeVisible();
  const state = await backendCommand<Bootstrap>(request, 'bootstrap');
  expect(state.invoices).toHaveLength(1);
  expect(state.draft).toBeNull();
  const saved = await backendCommand<Invoice>(request, 'get_invoice', {
    id: state.invoices[0].id,
  });
  expect(saved).toMatchObject({
    business,
    partyId: party.id,
    partyName: party.name,
    partyAddress: party.address,
    notes,
    totalPaise: '525',
    receivedPaise: '0',
    balancePaise: '525',
    lines: [
      {
        itemName: item.name,
        unit: item.unit,
        brand: item.brand,
        packing: item.packing,
        finalQty: '1.25',
        amountPaise: '525',
      },
    ],
  });
  await expect(page.getByLabel('Paper size')).toHaveCount(0);
  for (const template of ['classic', 'compact-wholesale-a5']) {
    await page
      .getByRole('combobox', { name: 'Print template', exact: true })
      .selectOption(template);
    await expect(print).toHaveClass(
      `print-document paper-a5${template === 'classic' ? '' : ' print-compact-wholesale'}`,
    );
    expect(await print.locator('.print-header h2').first().textContent()).toBe(
      business.name,
    );
    expect(await print.locator('.print-customer h3').textContent()).toBe(
      party.name,
    );
    expect(
      await print.locator('tbody td:nth-child(2) strong').textContent(),
    ).toBe(item.name);
    if (template === 'classic')
      expect(await print.locator('tbody td:nth-child(5)').textContent()).toBe(
        item.unit,
      );
    else
      await expect(print.locator('tbody td:nth-child(2)')).toContainText(
        item.unit,
      );
    expect(
      await print.locator('.print-notes p.preserve-lines').textContent(),
    ).toBe(notes);
    await expect(print.locator('.print-notes b')).toHaveCount(0);
  }
  expect((await request.post('/__test/restart')).ok()).toBe(true);
  expect(
    await backendCommand<Invoice>(request, 'get_invoice', { id: saved.id }),
  ).toEqual(saved);
  await page.reload();
  await page.getByRole('button', { name: 'Sales', exact: true }).click();
  await page
    .getByRole('button', {
      name: `Open invoice ${saved.invoiceNumber}`,
      exact: true,
    })
    .click();
  expect(
    await print.locator('.print-notes p.preserve-lines').textContent(),
  ).toBe(notes);
  expect(await print.locator('.print-customer h3').textContent()).toBe(
    party.name,
  );
});
