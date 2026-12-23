import {
  expect,
  test,
  type APIRequestContext,
  type Page,
} from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import type {
  Invoice,
  Item,
  OpeningReceivable,
  Party,
  Payment,
  PaymentPage,
} from '../../packages/contracts';
import {
  assertNoSeriousAccessibilityIssues,
  backendCommand,
  chooseParty,
  chooseReport,
  goToPage,
  seedMasters,
  syntheticInvoice,
} from './helpers';

const evidence = 'artifacts/ui-final-review/screenshots';
const viewports = [
  { width: 1366, height: 768, label: '1366x768' },
  { width: 1024, height: 768, label: '1024x768' },
  { width: 1920, height: 1080, label: '1920x1080' },
  // Reduced logical workspace only: this is not Windows DPI or devicePixelRatio evidence.
  { width: 1093, height: 614, label: '1093x614-browser-125-percent' },
];

async function seedReview(request: APIRequestContext) {
  expect((await request.post('/__test/reset')).ok()).toBe(true);
  const masters = await seedMasters(request);
  const party = await backendCommand<Party>(request, 'create_party', {
    input: {
      name: 'Aster Retail — Synthetic',
      city: 'Sample City',
      address: '18 Fictional Market',
      phone: '0000000018',
      creation: {
        idempotencyKey: 'final-review-opening',
        openingBalancePaise: '7000',
        openingDate: '2000-01-01',
      },
    },
  });
  const parties = [party, masters.party];
  for (const name of [
    'Birch Foods',
    'Cedar Stores',
    'Elm Caterers',
    'Maple Supplies',
    'Willow Market',
    'Zero Balance Store',
  ]) {
    parties.push(
      await backendCommand<Party>(request, 'create_party', {
        input: {
          name: `${name} — Synthetic`,
          city: 'Example City',
          address: 'Fictional address only',
          phone: '',
        },
      }),
    );
  }
  const items = [...masters.items];
  for (const name of ['Paper Cups', 'Food Containers', 'Tissue Napkins']) {
    items.push(
      await backendCommand<Item>(request, 'create_item', {
        input: {
          name: `Demo ${name} — Synthetic`,
          brand: 'Sample',
          packing: '50 per carton',
          unit: 'pcs',
          qtyPrecision: 0,
          saleRatePaise: '650',
        },
      }),
    );
  }
  const invoices: Invoice[] = [];
  for (let index = 0; index < 8; index++) {
    const input = syntheticInvoice(
      index < 6 ? party : parties[index - 4],
      items[0],
      `final-review-invoice-${index}`,
    );
    input.invoiceDate = `2026-10-${String(5 + index).padStart(2, '0')}`;
    input.lines[0].ratePaise = String(420 + index);
    input.receivedPaise = index === 0 ? '10500' : index === 1 ? '5000' : '0';
    const saved = await backendCommand<Invoice>(request, 'create_invoice', {
      input,
    });
    invoices.push(
      index === 3
        ? await backendCommand<Invoice>(request, 'cancel_invoice', {
            input: {
              invoiceId: saved.id,
              expectedRevision: 1,
              idempotencyKey: 'final-review-cancel',
              reason: 'Synthetic cancelled invoice fixture',
            },
          })
        : saved,
    );
  }
  const openings = await backendCommand<OpeningReceivable[]>(
    request,
    'list_opening_receivables',
    { partyId: party.id },
  );
  expect(openings).toHaveLength(1);
  expect(openings[0].source).toBe('MANUAL');
  await backendCommand<Payment>(request, 'create_payment', {
    input: {
      idempotencyKey: 'final-review-existing-receipt',
      partyId: party.id,
      paymentDate: '2026-10-13',
      amountPaise: '2000',
      method: 'UPI',
      reference: 'Synthetic earlier receipt',
      notes: 'Synthetic review fixture only',
      allocations: [{ invoiceId: invoices[2].id, amountPaise: '1000' }],
      openingAllocations: [
        { openingReceivableId: openings[0].id, amountPaise: '1000' },
      ],
    },
  });
  await backendCommand(request, 'save_preferences', {
    input: {
      density: 'COMPACT',
      salesColumns: 'DETAILED',
      entryColumns: 'STANDARD',
    },
  });
  return { party, parties, items, invoices, opening: openings[0] };
}

async function captureScreen(page: Page, name: string) {
  await mkdir(evidence, { recursive: true });
  await page.setViewportSize({ width: 1366, height: 768 });
  const foundation = await page.locator('.app-shell').evaluate((shell) => ({
    family: getComputedStyle(shell).fontFamily,
    primary: getComputedStyle(shell).getPropertyValue('--primary').trim(),
    heading: parseFloat(getComputedStyle(shell.querySelector('h1')!).fontSize),
    sidebar: shell.querySelector('.sidebar')!.getBoundingClientRect().width,
    navigation: getComputedStyle(shell.querySelector('.sidebar')!)
      .backgroundColor,
    rail: shell.querySelector('.workspace-rail'),
  }));
  expect(foundation.family).toContain('Segoe UI');
  expect(foundation.primary).toBe('#1d4ed8');
  // Screens in the 0.3.0 style have the 20px page title from tokens.css (#122).
  if (
    [
      'payment-in',
      'parties',
      'sales-v2',
      'items',
      'items-history',
      'new-sale',
      'reports',
      'settings',
    ].includes(name)
  )
    expect(foundation.heading).toBe(20);
  else expect(foundation.heading).toBeGreaterThanOrEqual(23);
  // #54: one 230px dark sidebar; New Sale Focus Mode hides it (no icon rail).
  expect(foundation.sidebar).toBe(name === 'new-sale' ? 0 : 230);
  expect(foundation.navigation).toBe('rgb(36, 26, 92)');
  expect(foundation.rail).toBeNull();
  for (const viewport of viewports) {
    await page.setViewportSize({
      width: viewport.width,
      height: viewport.height,
    });
    await page.evaluate(() => window.scrollTo(0, 0));
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(viewport.width + 1);
    for (const scroll of await page
      .locator('.register-scroll:visible, .line-table-wrap:visible')
      .all()) {
      const bounds = await scroll.boundingBox();
      expect(bounds).not.toBeNull();
      expect(bounds!.x).toBeGreaterThanOrEqual(0);
      expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(viewport.width + 1);
    }
    if (name === 'new-sale') {
      await expect(
        page.getByRole('button', { name: 'Save invoice F8', exact: true }),
      ).toBeInViewport({ ratio: 1 });
      await expect(
        page.getByRole('button', { name: 'Save & Print F9', exact: true }),
      ).toBeInViewport({ ratio: 1 });
    }
    await page.screenshot({
      path: `${evidence}/${name}-${viewport.label}.png`,
    });
    if (viewport.width === 1366) await assertNoSeriousAccessibilityIssues(page);
  }
  await page.setViewportSize({ width: 1366, height: 768 });
}

test('final review New Sale preserves draft, five-invoice history and focused recent prices', async ({
  page,
  request,
}) => {
  const fixture = await seedReview(request);
  const draft = syntheticInvoice(
    fixture.party,
    fixture.items[0],
    'final-review-draft',
    6,
  );
  draft.lines = draft.lines.map((line, index) => ({
    ...line,
    itemId: index < 2 ? fixture.items[0].id : fixture.items[index].id,
    packs: index === 0 ? '2' : '',
    qty: '5',
  }));
  draft.receivedPaise = '2000';
  draft.paymentMethod = 'UPI';
  await backendCommand(request, 'save_draft', { input: draft });
  await page.goto('/');
  await page.getByRole('button', { name: 'Resume draft', exact: true }).click();
  await page.getByText('Recent Party invoices', { exact: true }).click();
  await expect(
    page
      .getByRole('region', { name: 'Party recent invoices' })
      .getByRole('row'),
  ).toHaveCount(6);
  await page.getByText('Recent Party invoices', { exact: true }).click();
  await expect(page.locator('.line-table tbody tr')).toHaveCount(6);
  await page.getByLabel('Bill date', { exact: true }).click();
  await captureScreen(page, 'new-sale');
  await page.getByLabel('Rate 1', { exact: true }).focus();
  const prices = page.getByRole('dialog', { name: 'Recent prices · row 1' });
  await expect(prices.getByRole('button', { name: /^Use / })).toHaveCount(5);
  await prices.getByRole('button', { name: /^Use / }).first().click();
  await expect(page.getByLabel('Rate 1', { exact: true })).toHaveValue('4.25');
  await expect(page.getByLabel('Rate 2', { exact: true })).toHaveValue('4.20');
  await expect(page.getByLabel('Rate 1', { exact: true })).toBeFocused();
  await page.keyboard.press('Alt+ArrowDown');
  await expect(prices).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(prices).toHaveCount(0);
  for (const helper of ['Parcels', 'per pack', 'Last Party rate'])
    await expect(page.getByText(helper, { exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^History \(/ })).toHaveCount(
    0,
  );
  await expect(page.locator('.draft-chip')).toHaveText(
    'Draft saved on this device',
  );
  await page.reload();
  await page.getByRole('button', { name: 'Resume draft', exact: true }).click();
  await expect(page.getByLabel('Rate 1', { exact: true })).toHaveValue('4.25');
  await expect(
    page.getByLabel('Received now (₹)', { exact: true }),
  ).toHaveValue('20.00');
  await expect(
    page.getByRole('combobox', { name: /Payment method|Paid by/ }),
  ).toHaveValue('UPI');
});

test('final review Sales V2 keeps exact saved records and keyboard invoice actions', async ({
  page,
  request,
}) => {
  const fixture = await seedReview(request);
  await page.goto('/');
  await goToPage(page, 'Sale');
  await expect(page.locator('.sales-table tbody tr')).toHaveCount(8);
  await expect(page.getByLabel('Invoice source')).toBeHidden();
  await captureScreen(page, 'sales-v2');
  const trigger = page.getByRole('button', {
    name: `Invoice actions for ${fixture.invoices[0].invoiceNumber}`,
    exact: true,
  });
  await trigger.press('Enter');
  await expect(
    page.getByRole('menuitem', { name: 'Open invoice', exact: true }),
  ).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  await page.getByLabel('Invoice status').selectOption('Unpaid');
  await expect(
    page.getByRole('button', {
      name: `Open invoice ${fixture.invoices[3].invoiceNumber}`,
      exact: true,
    }),
  ).toHaveCount(0);
  await page
    .getByLabel('Search invoices')
    .fill('no matching synthetic invoice');
  await expect(
    page.getByText('No invoices match these filters.', { exact: true }),
  ).toBeVisible();
  await page
    .getByRole('button', { name: 'Reset search and filters', exact: true })
    .click();
  await page
    .getByRole('button', { name: 'Sort by Total', exact: true })
    .click();
  await expect(
    page.getByRole('columnheader', { name: /Total/ }),
  ).toHaveAttribute('aria-sort', 'ascending');
  await trigger.click();
  await page
    .getByRole('menuitem', { name: 'Open invoice', exact: true })
    .click();
  await expect(page.getByTestId('invoice-print')).toContainText(
    fixture.invoices[0].invoiceNumber,
  );
});

test('final review Payment-In keeps blank entry, manual mixed allocation and saved receipt history', async ({
  page,
  request,
}) => {
  const fixture = await seedReview(request);
  await page.goto('/');
  await goToPage(page, 'Payment-In');
  await chooseParty(page, fixture.party.name);
  const invoiceAllocation = page.getByLabel(
    `Allocate to ${fixture.invoices[2].invoiceNumber}`,
    { exact: true },
  );
  const openingAllocation = page.getByRole('textbox', {
    name: /^Allocate to Opening/,
  });
  await expect(invoiceAllocation).toHaveValue('');
  await expect(openingAllocation).toHaveValue('');
  await expect(
    page.getByLabel('Receipt amount (₹)', { exact: true }),
  ).toHaveValue('');
  await expect(
    page.getByText('Synthetic earlier receipt', { exact: true }),
  ).toBeVisible();
  await captureScreen(page, 'payment-in');
  await page.getByLabel('Receipt amount (₹)', { exact: true }).fill('60.00');
  await invoiceAllocation.fill('40.00');
  await openingAllocation.fill('20.00');
  await page
    .getByRole('combobox', { name: 'Payment method', exact: true })
    .selectOption('Other');
  await page
    .getByLabel('Reference', { exact: true })
    .fill('Synthetic operator receipt');
  await page.getByRole('button', { name: 'Save receipt', exact: true }).click();
  await expect(page.getByText(/^Receipt saved · ₹60\.00 · /)).toBeVisible();
  const receipts = await backendCommand<PaymentPage>(request, 'list_payments', {
    filter: {
      partyId: fixture.party.id,
      fromDate: null,
      toDate: null,
      offset: 0,
      limit: 25,
    },
  });
  expect(
    receipts.rows.find(
      (receipt) => receipt.reference === 'Synthetic operator receipt',
    ),
  ).toMatchObject({
    amountPaise: '6000',
    method: 'Other',
    allocations: [{ invoiceId: fixture.invoices[2].id, amountPaise: '4000' }],
    openingAllocations: [
      { openingReceivableId: fixture.opening.id, amountPaise: '2000' },
    ],
  });
  await expect(
    page.getByLabel('Receipt amount (₹)', { exact: true }),
  ).toHaveValue('');
});

test('final review Parties exposes selected history and safe Receive Payment preselection', async ({
  page,
  request,
}) => {
  const fixture = await seedReview(request);
  await page.goto('/');
  await goToPage(page, 'Parties');
  await page
    .getByRole('button', {
      name: `Select Party ${fixture.party.name}`,
      exact: true,
    })
    .click();
  const selected = page.getByRole('region', {
    name: 'Selected Party',
    exact: true,
  });
  await expect(
    selected.locator('.report-table tbody tr').first(),
  ).toBeVisible();
  await captureScreen(page, 'parties');
  const zero = fixture.parties[fixture.parties.length - 1];
  await page
    .getByRole('button', { name: `Select Party ${zero.name}`, exact: true })
    .press('Enter');
  await expect(
    selected.getByRole('heading', { name: zero.name, exact: true }),
  ).toBeVisible();
  await expect(
    selected.getByRole('button', { name: /^Receive Payment for / }),
  ).toHaveCount(0);
  await page
    .getByRole('button', {
      name: `Select Party ${fixture.party.name}`,
      exact: true,
    })
    .click();
  await page
    .getByRole('button', {
      name: `Receive Payment for ${fixture.party.name}`,
      exact: true,
    })
    .click();
  await expect(
    page.getByRole('heading', { name: 'Payment-In', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('combobox', { name: 'Party', exact: true }),
  ).toHaveValue(fixture.party.name);
  await expect(
    page.getByLabel('Receipt amount (₹)', { exact: true }),
  ).toHaveValue('');
});

test('final review Items preserves master editing and filters saved rates', async ({
  page,
  request,
}) => {
  const fixture = await seedReview(request);
  await page.goto('/');
  await goToPage(page, 'Items');
  await expect(page.locator('.item-table tbody tr')).toHaveCount(8);
  await captureScreen(page, 'items');
  const edit = page.getByRole('button', {
    name: `Edit Item ${fixture.items[0].name}`,
    exact: true,
  });
  await edit.click();
  const dialog = page.getByRole('dialog', { name: 'Edit Item', exact: true });
  await expect(dialog.getByLabel('Unit', { exact: true })).toHaveAttribute(
    'readonly',
    '',
  );
  await expect(dialog.getByLabel('Qty decimal places')).toBeDisabled();
  await expect(dialog.getByLabel('Sale rate (₹)', { exact: true })).toHaveValue(
    '4.20',
  );
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(edit).toBeFocused();

  // Keys: Down to the first row, Enter opens Edit, Esc goes back.
  const search = page.getByRole('textbox', {
    name: 'Search Items',
    exact: true,
  });
  await search.fill(fixture.items[1].name);
  await search.press('ArrowDown');
  const row = page.getByRole('button', {
    name: fixture.items[1].name,
    exact: true,
  });
  await expect(row).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(row).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(search).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(search).toHaveValue('');

  await page
    .getByRole('button', { name: 'Sales history', exact: true })
    .click();
  const itemSearch = page.getByRole('textbox', {
    name: 'Item name',
    exact: true,
  });
  await expect(itemSearch).toBeFocused();
  await page
    .getByRole('textbox', { name: 'Party name', exact: true })
    .fill('aster');
  await expect(page.getByRole('status')).toHaveText('Showing 1–5 sales lines');
  await itemSearch.fill(fixture.items[0].name.split(' ').slice(0, 2).join(' '));
  await page
    .getByLabel('Bill dates', { exact: true })
    .selectOption({ label: 'Choose dates' });
  await page.getByLabel('From date', { exact: true }).fill('2026-10-07');
  await page.getByLabel('To date', { exact: true }).fill('2026-10-10');
  await expect(page.getByRole('status')).toHaveText('Showing 1–3 sales lines');
  const history = page.getByRole('region', {
    name: 'Item sales history, scroll horizontally for all columns',
  });
  await expect(
    history.getByRole('cell', { name: '08/10/2026', exact: true }),
  ).toHaveCount(0);
  const savedRate = history.getByRole('button', {
    name: 'Sort by Saved rate',
    exact: true,
  });
  await savedRate.focus();
  await page.keyboard.press('Enter');
  await expect(history.getByRole('row').nth(1)).toContainText('₹4.22');
  await expect(savedRate).toBeFocused();
  await captureScreen(page, 'items-history');
  await history
    .getByRole('button', {
      name: `Open invoice ${fixture.invoices[2].invoiceNumber}, line 1`,
    })
    .click();
  await expect(
    page.getByRole('button', { name: 'Print invoice', exact: true }),
  ).toBeVisible();
});

test('final review Reports uses real report results, complete CSV and receipt ledger navigation', async ({
  page,
  request,
}) => {
  const fixture = await seedReview(request);
  await page.goto('/');
  await goToPage(page, 'Reports');
  await chooseReport(page, 'Who has to pay (Outstanding)');
  await page.getByRole('button', { name: 'Run report', exact: true }).click();
  await expect(page.locator('.report-table tbody tr').first()).toBeVisible();
  await captureScreen(page, 'reports');
  const pendingDownload = page.waitForEvent('download');
  await page
    .getByRole('button', { name: 'Export all rows (CSV)', exact: true })
    .click();
  const download = await pendingDownload;
  expect(download.suggestedFilename()).toMatch(
    /^xl-billing-receivables-\d{4}-\d{2}-\d{2}\.csv$/,
  );
  const chunks: Buffer[] = [];
  for await (const chunk of await download.createReadStream())
    chunks.push(Buffer.from(chunk));
  const csv = Buffer.concat(chunks).toString('utf8');
  expect(csv).toContain(fixture.party.name);
  expect(csv).toContain(fixture.invoices[2].invoiceNumber);
  await page.getByRole('button', { name: 'Payment-In Report' }).click();
  await expect(
    page.getByRole('heading', { name: 'Payment-In', exact: true }),
  ).toBeVisible();
});

test('final review Settings keeps verified backup entry and section navigation in one workspace', async ({
  page,
  request,
}) => {
  await seedReview(request);
  await page.goto('/');
  await goToPage(page, 'Settings');
  const backup = page.getByRole('region', {
    name: 'Backup & Restore',
    exact: true,
    includeHidden: true,
  });
  await expect(
    backup.getByRole('button', { name: 'Backup Now', exact: true }),
  ).toBeVisible();
  await expect(
    backup.getByRole('button', {
      name: 'Choose Backup',
      exact: true,
    }),
  ).toBeVisible();
  await captureScreen(page, 'settings');
  await page
    .getByRole('navigation', { name: 'Settings sections', exact: true })
    .getByRole('link', { name: 'Business & Layout', exact: true })
    .click();
  await expect(page.getByLabel('Business name', { exact: true })).toBeVisible();
  await expect(backup).toHaveCount(1);
  await expect(backup).toBeHidden();
  await page
    .getByRole('navigation', { name: 'Settings sections', exact: true })
    .getByRole('link', { name: 'Backup & Restore', exact: true })
    .click();
  await expect(
    backup.getByRole('button', { name: 'Backup Now', exact: true }),
  ).toBeVisible();
  await expect(
    backup.getByRole('button', {
      name: 'Choose Backup',
      exact: true,
    }),
  ).toHaveCount(1);
  // Native folder selection, checksum/integrity and restore are covered by their own suites.
  // This browser test neither invokes a Windows picker nor invents a verified-backup status.
});

test('shared shell preserves supporting recovery and retained history navigation', async ({
  page,
  request,
}) => {
  await seedReview(request);
  await page.goto('/');
  await page.setViewportSize({ width: 1366, height: 768 });
  await mkdir(evidence, { recursive: true });
  await expect(
    page.getByRole('button', { name: 'Import Existing Data', exact: true }),
  ).toHaveCount(0);
  await page
    .getByRole('button', { name: 'Show navigation', exact: true })
    .click();
  for (const [label, screen] of [
    ['Opening receivables', 'openings'],
    ['Old Import Records', 'archive'],
    ['Recycle Bin', 'recycle-bin'],
  ]) {
    await page.getByRole('button', { name: label, exact: true }).click();
    await expect(page.locator('.app-shell')).toHaveAttribute(
      'data-screen',
      screen,
    );
    const shell = await page.locator('.sidebar').evaluate((node) => ({
      width: node.getBoundingClientRect().width,
      color: getComputedStyle(node).backgroundColor,
    }));
    expect(shell).toEqual({ width: 230, color: 'rgb(36, 26, 92)' });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(1366);
    await page.screenshot({
      path: `${evidence}/supporting-${screen}-1366x768.png`,
    });
  }
});
