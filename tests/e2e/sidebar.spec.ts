import { expect, test, type Page } from '@playwright/test';
import type { Invoice } from '../../packages/contracts';
import {
  backendCommand,
  goToPage,
  seedMasters,
  syntheticInvoice,
} from './helpers';

const mainNavigation = (page: Page) =>
  page.getByRole('navigation', { name: 'Main navigation', exact: true });

async function openAnything(page: Page, text: string) {
  await page.keyboard.press('Control+k');
  const search = page.getByRole('combobox', {
    name: 'Open anything',
    exact: true,
  });
  await expect(search).toBeFocused();
  await search.fill(text);
  await expect(
    page.getByRole('listbox', { name: 'Search results', exact: true }),
  ).toBeVisible();
  return search;
}

test.beforeEach(async ({ request }) => {
  expect((await request.post('/__test/reset')).ok()).toBe(true);
});

test('one sidebar names every page, highlights the current one and has no icon rail', async ({
  page,
  request,
}) => {
  await seedMasters(request);
  await page.goto('/');
  await expect(
    page.getByRole('heading', { name: 'New Sale', exact: true }),
  ).toBeVisible();
  // New Sale opens in Focus Mode: no sidebar and no icon rail.
  await expect(mainNavigation(page)).toBeHidden();
  await expect(page.locator('.workspace-rail')).toHaveCount(0);

  await goToPage(page, 'Home');
  const navigation = mainNavigation(page);
  await expect(navigation.locator('.nav-label')).toHaveText([
    'Home',
    'New Sale',
    'Sale',
    'Payment-In',
    'Pending Payments',
    'Opening receivables',
    'New Purchase',
    'Purchases',
    'Payment-Out',
    'Items',
    'Opening stock',
    'Stock Count',
    'Parties',
    'Reports',
    'Settings',
    'Old Import Records',
    'Recycle Bin',
  ]);
  for (const group of [
    'Sale group',
    'Purchase group',
    'Items & Stock group',
    'Old records group',
  ])
    await expect(
      navigation.getByRole('button', { name: group, exact: true }),
    ).toHaveAttribute('aria-expanded', 'true');
  const sidebar = await page.locator('.sidebar').evaluate((node) => ({
    width: node.getBoundingClientRect().width,
    color: getComputedStyle(node).backgroundColor,
  }));
  expect(sidebar).toEqual({ width: 230, color: 'rgb(36, 26, 92)' });
  await expect(page.getByText('Offline ready', { exact: true })).toBeVisible();

  for (const [label, screen] of [
    ['Sale', 'sales'],
    ['Payment-In', 'payments'],
    ['Purchases', 'purchases'],
    ['Payment-Out', 'payments-out'],
    ['Items', 'items'],
    ['Opening stock', 'opening-stock'],
    ['Stock Count', 'stock-count'],
    ['Parties', 'parties'],
    ['Reports', 'reports'],
    ['Settings', 'settings'],
    ['Opening receivables', 'openings'],
    ['Old Import Records', 'archive'],
    ['Recycle Bin', 'recycle-bin'],
    ['Home', 'dashboard'],
  ]) {
    await navigation.getByRole('button', { name: label, exact: true }).click();
    await expect(page.locator('.app-shell')).toHaveAttribute(
      'data-screen',
      screen,
    );
    await expect(
      navigation.getByRole('button', { name: label, exact: true }),
    ).toHaveAttribute('aria-current', 'page');
  }

  // Keyboard: arrows move through group headers and page links.
  await navigation.getByRole('button', { name: 'Home', exact: true }).focus();
  await page.keyboard.press('ArrowDown');
  await expect(
    navigation.getByRole('button', { name: 'Sale group', exact: true }),
  ).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(
    navigation.getByRole('button', { name: /^New Sale/ }),
  ).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(page.locator('.app-shell')).toHaveAttribute(
    'data-screen',
    'sales',
  );

  // Enter closes a group: its pages leave the page and the arrow order.
  const oldRecords = navigation.getByRole('button', {
    name: 'Old records group',
    exact: true,
  });
  await oldRecords.focus();
  await page.keyboard.press('Enter');
  await expect(oldRecords).toHaveAttribute('aria-expanded', 'false');
  await expect(
    navigation.getByRole('button', { name: 'Recycle Bin', exact: true }),
  ).toBeHidden();
  await page.keyboard.press('ArrowDown');
  await expect(
    navigation.getByRole('button', { name: 'Home', exact: true }),
  ).toBeFocused();
  // Space opens it again; Ctrl+K still finds a page in a closed group.
  await oldRecords.focus();
  await page.keyboard.press('Space');
  await expect(oldRecords).toHaveAttribute('aria-expanded', 'true');
  await page.keyboard.press('Enter');
  await expect(oldRecords).toHaveAttribute('aria-expanded', 'false');
  await page.keyboard.press('Control+k');
  await page.keyboard.type('Recycle');
  await page.keyboard.press('Enter');
  await expect(page.locator('.app-shell')).toHaveAttribute(
    'data-screen',
    'recycle-bin',
  );
  await expect(oldRecords).toHaveAttribute('aria-expanded', 'true');
});

test('Ctrl+K opens a party, an item and an invoice through the real bridge', async ({
  page,
  request,
}) => {
  const { party, items } = await seedMasters(request);
  const saved = await backendCommand<Invoice>(request, 'create_invoice', {
    input: syntheticInvoice(party, items[0], 'sidebar-open-anything'),
  });
  await page.goto('/');
  await expect(
    page.getByRole('heading', { name: 'New Sale', exact: true }),
  ).toBeVisible();

  // From New Sale Focus Mode, Ctrl+K opens the sidebar and its search.
  let search = await openAnything(page, party.name);
  await expect(
    page.getByRole('option', { name: new RegExp(`^${party.name}`) }),
  ).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Enter');
  await expect(
    page.getByRole('heading', { name: 'Parties', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('textbox', { name: 'Search Parties', exact: true }),
  ).toHaveValue(party.name);
  await expect(search).toHaveValue('');

  await openAnything(page, items[1].name);
  await page.keyboard.press('Enter');
  await expect(
    page.getByRole('heading', { name: 'Items', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('textbox', { name: 'Search Items', exact: true }),
  ).toHaveValue(items[1].name);

  await openAnything(page, saved.invoiceNumber);
  await page.keyboard.press('Enter');
  await expect(
    page.getByRole('heading', { name: saved.invoiceNumber, exact: true }),
  ).toBeVisible();

  // Escape closes the list and shows the page links again.
  search = await openAnything(page, 'Demo');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Escape');
  await expect(search).toHaveValue('');
  await expect(
    page.getByRole('listbox', { name: 'Search results', exact: true }),
  ).toHaveCount(0);
  await expect(mainNavigation(page)).toBeVisible();

  // Opening records never writes anything.
  const after = await backendCommand<{ invoices: unknown[] }>(
    request,
    'bootstrap',
  );
  expect(after.invoices).toHaveLength(1);
});
