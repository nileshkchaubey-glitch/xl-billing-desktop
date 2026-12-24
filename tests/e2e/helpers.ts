import { expect, type APIRequestContext, type Page } from '@playwright/test';
import type {
  Business,
  InvoiceInput,
  Item,
  Party,
} from '../../packages/contracts';
import {
  SYNTHETIC_BUSINESS,
  SYNTHETIC_ITEMS,
  SYNTHETIC_PARTY,
} from '../fixtures/synthetic';

export async function backendCommand<T>(
  request: APIRequestContext,
  command: string,
  args: Record<string, unknown> = {},
): Promise<T> {
  const response = await request.post('/__test/command', {
    data: { command, args },
  });
  const body = (await response.json()) as { result?: T; error?: string };
  expect(body.error, `${command} failed`).toBeUndefined();
  expect(response.ok()).toBe(true);
  return body.result as T;
}

/**
 * Clicks a page link in the sidebar. New Sale and Edit Invoice open in Focus
 * Mode without the sidebar, so this presses Show navigation first when needed,
 * and opens the group of the page when that group is closed (#184).
 */
export async function goToPage(page: Page, name: string | RegExp) {
  await page.locator('.app-shell').waitFor();
  const show = page.getByRole('button', {
    name: 'Show navigation',
    exact: true,
  });
  if (await show.isVisible()) await show.click();
  await clickPageLink(page, name);
}

/** Clicks a page link in the open sidebar; opens its closed group first. */
export async function clickPageLink(page: Page, name: string | RegExp) {
  const navigation = page.getByRole('navigation', {
    name: 'Main navigation',
    exact: true,
  });
  const label = page.locator('.nav-label', {
    hasText: typeof name === 'string' ? new RegExp(`^${name}$`) : name,
  });
  await navigation.locator(label).waitFor({ state: 'attached' });
  const closedGroup = navigation
    .locator('.sidebar-collapsible')
    .filter({ has: label })
    .locator('.sidebar-group-toggle[aria-expanded="false"]');
  if (await closedGroup.count()) await closedGroup.click();
  await navigation
    .getByRole(
      'button',
      typeof name === 'string' ? { name, exact: true } : { name },
    )
    .click();
}

/** Enter pressed on a button and kept down, as with a finger that stays. */
export async function holdEnter(page: Page) {
  // Every press after the first one is a repeat, as on a real keyboard.
  for (let press = 0; press < 25; press++) {
    await page.keyboard.down('Enter');
    await page.waitForTimeout(30);
  }
  await page.keyboard.up('Enter');
}

/** Payment-In and Reports: searches the party by name and picks it from the list. */
export async function chooseParty(page: Page, name: string) {
  const picker = page.getByRole('combobox', { name: 'Party', exact: true });
  await picker.fill(name);
  await page
    .getByRole('option')
    .filter({ has: page.getByText(name, { exact: true }) })
    .click();
  await expect(picker).toHaveValue(name);
}

/** Reports: opens one report from the list on the left. */
export async function chooseReport(page: Page, name: string) {
  const report = page
    .getByRole('group', { name: 'Choose a report', exact: true })
    .getByRole('button', { name, exact: true });
  await report.click();
  await expect(report).toHaveAttribute('aria-pressed', 'true');
}

export async function seedMasters(request: APIRequestContext) {
  const business = await backendCommand<Business>(request, 'save_business', {
    input: SYNTHETIC_BUSINESS,
  });
  const party = await backendCommand<Party>(request, 'create_party', {
    input: SYNTHETIC_PARTY,
  });
  const items: Item[] = [];
  for (const input of SYNTHETIC_ITEMS)
    items.push(await backendCommand<Item>(request, 'create_item', { input }));
  return { business, party, items };
}

export function syntheticInvoice(
  party: Party,
  item: Item,
  key: string,
  lineCount = 1,
): InvoiceInput {
  return {
    idempotencyKey: key,
    partyId: party.id,
    invoiceDate: '2026-10-15',
    dueDate: null,
    notes: 'Synthetic QA invoice. Not business data.',
    lines: Array.from({ length: lineCount }, () => ({
      itemId: item.id,
      packs: '',
      qty: '25',
      ratePaise: '420',
    })),
    discount: { kind: 'AMOUNT', value: '0' },
    receivedPaise: '0',
    paymentMethod: 'Cash',
  };
}

export async function assertNoSeriousAccessibilityIssues(page: Page) {
  const { default: AxeBuilder } = await import('@axe-core/playwright');
  const result = await new AxeBuilder({ page }).analyze();
  const serious = result.violations
    .filter((violation) =>
      ['serious', 'critical'].includes(violation.impact || ''),
    )
    .map((violation) => ({
      id: violation.id,
      impact: violation.impact,
      nodes: violation.nodes.map((node) => ({
        target: node.target,
        summary: node.failureSummary,
      })),
    }));
  expect(serious).toEqual([]);
}
