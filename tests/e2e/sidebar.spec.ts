import { expect, test, type Page } from '@playwright/test';
import type { Invoice } from '../../packages/contracts';
import {
  assertNoSeriousAccessibilityIssues,
  backendCommand,
  clickPageLink,
  goToPage,
  seedMasters,
  syntheticInvoice,
} from './helpers';

const mainNavigation = (page: Page) =>
  page.getByRole('navigation', { name: 'Main navigation', exact: true });

const groupHeader = (page: Page, name: string) =>
  mainNavigation(page).getByRole('button', {
    name: `${name} group`,
    exact: true,
  });

/** Only this group is open; the other three are closed and hidden. */
async function expectOpenGroup(page: Page, open: string | null) {
  for (const name of ['Sale', 'Purchase', 'Items & Stock', 'Old records'])
    await expect(groupHeader(page, name)).toHaveAttribute(
      'aria-expanded',
      String(name === open),
    );
  await expect(
    mainNavigation(page).locator('.sidebar-group-entries:visible'),
  ).toHaveCount(open ? 1 : 0);
}

/** Text on the sidebar that is smaller than the smallest size in tokens.css. */
const smallText = (page: Page) =>
  page
    .locator('.sidebar')
    .evaluate((sidebar) =>
      [...sidebar.querySelectorAll<HTMLElement>('*')]
        .filter(
          (node) =>
            node.checkVisibility() &&
            [...node.childNodes].some(
              (child) => child.nodeType === 3 && child.textContent?.trim(),
            ) &&
            parseFloat(getComputedStyle(node).fontSize) < 12,
        )
        .map((node) => node.textContent),
    );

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
    'Item costs',
    'Parties',
    'Reports',
    'Settings',
    'Old Import Records',
    'Recycle Bin',
  ]);
  // Only one group is open at a time (#184): the one of New Sale.
  await expectOpenGroup(page, 'Sale');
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
    ['Item costs', 'item-costs'],
    ['Parties', 'parties'],
    ['Reports', 'reports'],
    ['Settings', 'settings'],
    ['Opening receivables', 'openings'],
    ['Old Import Records', 'archive'],
    ['Recycle Bin', 'recycle-bin'],
    ['Home', 'dashboard'],
  ]) {
    await clickPageLink(page, label);
    await expect(page.locator('.app-shell')).toHaveAttribute(
      'data-screen',
      screen,
    );
    await expect(
      navigation.getByRole('button', { name: label, exact: true }),
    ).toHaveAttribute('aria-current', 'page');
  }

  // Keyboard: arrows move through group headers and page links.
  await groupHeader(page, 'Sale').click();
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

  // Enter opens a group and closes the one that was open.
  const oldRecords = groupHeader(page, 'Old records');
  await oldRecords.focus();
  await page.keyboard.press('Enter');
  await expectOpenGroup(page, 'Old records');
  // Enter closes it: its pages leave the page and the arrow order.
  await page.keyboard.press('Enter');
  await expectOpenGroup(page, null);
  await expect(oldRecords).toBeFocused();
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
  await expectOpenGroup(page, 'Old records');
  await page.keyboard.press('Enter');
  await expectOpenGroup(page, null);
  await page.keyboard.press('Control+k');
  await page.keyboard.type('Recycle');
  await page.keyboard.press('Enter');
  await expect(page.locator('.app-shell')).toHaveAttribute(
    'data-screen',
    'recycle-bin',
  );
  await expectOpenGroup(page, 'Old records');
});

test('one group is open at a time, and every page name fits in small and big windows', async ({
  page,
  request,
}, testInfo) => {
  await seedMasters(request);
  await page.goto('/');
  await goToPage(page, 'Sale');
  await expectOpenGroup(page, 'Sale');

  // A page in the closed group has the focus: its header gets it, not nothing.
  await mainNavigation(page)
    .getByRole('button', { name: 'Pending Payments', exact: true })
    .focus();
  await groupHeader(page, 'Purchase').evaluate((node: HTMLElement) =>
    node.click(),
  );
  await expectOpenGroup(page, 'Purchase');
  await expect(groupHeader(page, 'Sale')).toBeFocused();
  // The page on screen is in the closed Sale group, and its header shows it.
  await expect(groupHeader(page, 'Sale')).toHaveAttribute(
    'aria-current',
    'true',
  );
  // Home has no group: the open group stays as it is.
  await goToPage(page, 'Home');
  await expectOpenGroup(page, 'Purchase');

  for (const [width, height] of [
    [1024, 768],
    [1366, 614],
    [1366, 768],
    [1920, 992],
  ]) {
    await page.setViewportSize({ width, height });
    for (const name of ['Sale', 'Purchase', 'Items & Stock', 'Old records']) {
      await groupHeader(page, name).click();
      await expectOpenGroup(page, name);
      const pages = mainNavigation(page).locator(
        '.sidebar-group-entries:visible',
      );
      // The movement ends, and no page name is cut.
      await expect(mainNavigation(page)).not.toHaveAttribute('data-moving');
      expect(
        await pages
          .locator('.nav-label')
          .evaluateAll((labels) =>
            labels
              .filter((label) => label.scrollWidth > label.clientWidth)
              .map((label) => label.textContent),
          ),
        `${name} at ${width} px`,
      ).toEqual([]);
      await expect(pages.getByRole('button').last()).toBeInViewport({
        ratio: 0.9,
      });
      await page.locator('.sidebar').screenshot({
        path: testInfo.outputPath(
          `sidebar-${width}x${height}-${name.replace(/\W+/g, '-')}.png`,
        ),
      });
    }
  }
  await assertNoSeriousAccessibilityIssues(page);
  expect(await smallText(page)).toEqual([]);

  // With less motion asked for, a group opens and closes at once.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await groupHeader(page, 'Sale').click();
  expect(
    await mainNavigation(page).evaluate(
      (nav) => nav.getAnimations({ subtree: true }).length,
    ),
  ).toBe(0);
  await expectOpenGroup(page, 'Sale');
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
  expect(await smallText(page)).toEqual([]);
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
