import { expect, test } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { Invoice, Party } from '../../packages/contracts';
import { SYNTHETIC_PARTY } from '../fixtures/synthetic';
import {
  assertNoSeriousAccessibilityIssues,
  backendCommand,
  seedMasters,
  syntheticInvoice,
} from './helpers';

for (const viewport of [
  { width: 1024, height: 768 },
  { width: 1366, height: 768 },
  { width: 1920, height: 1080 },
]) {
  test(`Sales and Invoice Entry reference at ${viewport.width}x${viewport.height}`, async ({
    page,
    request,
  }) => {
    expect((await request.post('/__test/reset')).ok()).toBe(true);
    const { party, items } = await seedMasters(request);
    for (let index = 0; index < 28; index++) {
      const input = syntheticInvoice(
        party,
        items[index % items.length],
        `design-${index}`,
      );
      input.invoiceDate = `2026-10-${String(1 + (index % 18)).padStart(2, '0')}`;
      input.receivedPaise =
        index % 3 === 0 ? '10500' : index % 3 === 1 ? '5000' : '0';
      input.lines[0].ratePaise = '420';
      await backendCommand<Invoice>(request, 'create_invoice', { input });
    }
    await backendCommand(request, 'save_preferences', {
      input: {
        density: 'COMFORTABLE',
        salesColumns: 'DETAILED',
        entryColumns: 'STANDARD',
      },
    });
    await page.setViewportSize(viewport);
    await page.goto('/');
    await page.getByRole('button', { name: 'Sales', exact: true }).click();
    await expect(page.locator('.register tbody tr')).toHaveCount(25);
    const directory = resolve('artifacts/ui-modernization/after');
    await mkdir(directory, { recursive: true });
    await page.screenshot({
      path: `${directory}/sales-${viewport.width}.png`,
      fullPage: true,
    });
    await assertNoSeriousAccessibilityIssues(page);
    await page
      .getByRole('button', { name: 'Sort by Total', exact: true })
      .click();
    await expect(
      page.getByRole('columnheader', { name: /Total/ }),
    ).toHaveAttribute('aria-sort', 'ascending');
    const actions = page
      .getByRole('button', { name: /^Invoice actions for / })
      .first();
    await actions.click();
    await expect(
      page.getByRole('menuitem', { name: 'Open invoice', exact: true }),
    ).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(actions).toBeFocused();
    await assertNoSeriousAccessibilityIssues(page);
    await page
      .getByRole('button', { name: 'Filters & view', exact: true })
      .click();
    await page.getByRole('button', { name: 'Columns', exact: true }).click();
    await page.keyboard.press('End');
    await expect(
      page.getByRole('menuitem', { name: 'Apply', exact: true }),
    ).toBeFocused();
    await page.keyboard.press('Tab');
    // #47 layout: Columns sits in the Transactions header, before Excel.
    await expect(page.getByRole('button', { name: /^Excel$/ })).toBeFocused();
    await expect(page.getByRole('menu')).toHaveCount(0);
    await page.getByRole('button', { name: 'Columns', exact: true }).click();
    await page
      .getByRole('menuitemcheckbox', { name: 'Received', exact: true })
      .click();
    await expect(
      page.getByRole('columnheader', { name: 'Received', exact: true }),
    ).toBeVisible();
    await page.getByRole('menuitem', { name: 'Apply', exact: true }).click();
    await expect(
      page.getByRole('columnheader', { name: 'Received', exact: true }),
    ).toHaveCount(0);
    await page.getByRole('button', { name: 'Columns', exact: true }).click();
    await page
      .getByRole('menuitem', { name: 'Reset columns', exact: true })
      .click();
    await page.getByRole('menuitem', { name: 'Apply', exact: true }).click();
    await expect(
      page.getByRole('columnheader', { name: 'Received', exact: true }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await expect(page.getByText('Page 2 of 2', { exact: true })).toBeVisible();
    await page
      .getByLabel('Search invoices')
      .fill('no matching synthetic invoice');
    await expect(
      page.getByText('No invoices match these filters.', { exact: true }),
    ).toBeVisible();
    await page
      .getByRole('button', { name: 'Clear filters', exact: true })
      .click();
    await expect(page.locator('.register tbody tr')).toHaveCount(25);
    const draft = syntheticInvoice(party, items[0], 'design-draft', 8);
    draft.receivedPaise = '5000';
    await backendCommand(request, 'save_draft', { input: draft });
    await page.reload();
    await page
      .getByRole('button', { name: 'Resume draft', exact: true })
      .click();
    await expect(page.locator('.line-table tbody tr')).toHaveCount(8);
    await page.getByLabel('Bill date', { exact: true }).click();
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({
      path: `${directory}/invoice-${viewport.width}.png`,
      fullPage: true,
    });
    await assertNoSeriousAccessibilityIssues(page);
    await page.getByLabel('Rate 8', { exact: true }).focus();
    await page.keyboard.press('Enter');
    await expect(
      page.getByRole('combobox', { name: 'Item 9', exact: true }),
    ).toBeFocused();
    await page.keyboard.type(items[0].name);
    await page.keyboard.press('Enter');
    await expect(page.getByLabel('Packs 9', { exact: true })).toBeFocused();
    expect(
      await page.locator('.line-table-wrap').evaluate((node) => node.scrollTop),
    ).toBe(0);
    await expect(
      page.getByRole('button', { name: 'Save invoice F8', exact: true }),
    ).toBeInViewport({ ratio: 1 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(viewport.width);
    await page.screenshot({
      path: `${directory}/invoice-focused-${viewport.width}.png`,
    });
    await page.getByRole('button', { name: /Keyboard help/ }).click();
    await assertNoSeriousAccessibilityIssues(page);
    await page.screenshot({
      path: `${directory}/keyboard-help-${viewport.width}.png`,
    });
    await page.keyboard.press('Escape');
    await expect(
      page.getByRole('button', { name: /Keyboard help/ }),
    ).toBeFocused();
  });
}

test('narrow Sales retains long names, large amounts and keyboard horizontal access', async ({
  page,
  request,
}) => {
  expect((await request.post('/__test/reset')).ok()).toBe(true);
  const { items } = await seedMasters(request);
  const party = await backendCommand<Party>(request, 'create_party', {
    input: {
      ...SYNTHETIC_PARTY,
      name: `Synthetic long Party ${'Wholesale Customer '.repeat(7)}`,
    },
  });
  const input = syntheticInvoice(party, items[0], 'design-long-record');
  input.lines[0].qty = '9999999';
  input.lines[0].packs = '99999';
  const invoice = await backendCommand<Invoice>(request, 'create_invoice', {
    input,
  });
  await backendCommand(request, 'save_preferences', {
    input: {
      density: 'COMPACT',
      salesColumns: 'DETAILED',
      entryColumns: 'STANDARD',
    },
  });
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await page.getByRole('button', { name: 'Sales', exact: true }).click();
  await expect(page.getByText(party.name, { exact: true })).toBeVisible();
  const region = page.getByRole('region', { name: /Sales invoices/ });
  await region.focus();
  for (let key = 0; key < 15; key++) await page.keyboard.press('ArrowRight');
  const balance = page.locator('.sales-balance');
  await expect(balance).toContainText('₹41,99,95,75,80,004.20');
  // Keyboard scrolling animates on some Chromium platforms. Keep the exact
  // containment requirement, allowing the dispatched arrows to finish first.
  await expect
    .poll(() =>
      balance.evaluate(
        (node) =>
          node.getBoundingClientRect().right -
          node.closest('.register-scroll')!.getBoundingClientRect().right,
      ),
    )
    .toBeLessThanOrEqual(0);
  const bounds = await balance.evaluate((node) => {
    const rect = node.getBoundingClientRect();
    const following = node.nextElementSibling!.getBoundingClientRect();
    const region = node.closest('.register-scroll')!.getBoundingClientRect();
    return {
      left: rect.left,
      right: rect.right,
      followingLeft: following.left,
      regionLeft: region.left,
      regionRight: region.right,
    };
  });
  expect(bounds.left).toBeGreaterThanOrEqual(bounds.regionLeft);
  expect(bounds.right).toBeLessThanOrEqual(bounds.followingLeft + 1);
  expect(bounds.right).toBeLessThanOrEqual(bounds.regionRight);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    1024,
  );
  await assertNoSeriousAccessibilityIssues(page);
  const directory = resolve('artifacts/sales-ui/v2');
  await mkdir(directory, { recursive: true });
  await page.screenshot({ path: `${directory}/sales-long-content.png` });
  await page
    .getByRole('button', {
      name: `Invoice actions for ${invoice.invoiceNumber}`,
    })
    .click();
  await page
    .getByRole('menuitem', { name: 'Open invoice', exact: true })
    .click();
  await expect(
    page.getByRole('button', { name: 'Print invoice', exact: true }),
  ).toBeVisible();
});
