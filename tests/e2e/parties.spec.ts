import { expect, test } from '@playwright/test';
import type { Bootstrap, Party } from '../../packages/contracts';
import { backendCommand, goToPage, seedMasters } from './helpers';

test.beforeEach(async ({ request }) => {
  expect((await request.post('/__test/reset')).ok()).toBe(true);
});

test('Party list: Due total from Rust, sorting and keyboard selection (#87)', async ({
  page,
  request,
}) => {
  await seedMasters(request);
  for (const [name, due] of [
    ['Aster', '10500'],
    ['Birch', '250075'],
    ['Cedar', '10500'],
  ])
    await backendCommand<Party>(request, 'create_party', {
      input: {
        name: `${name} — Synthetic`,
        city: 'Sample City',
        address: '',
        phone: '',
        creation: {
          idempotencyKey: `party-list-${name}`,
          openingBalancePaise: due,
          openingDate: '2026-01-01',
        },
      },
    });
  await page.goto('/');
  await goToPage(page, 'Parties');
  const list = page.getByRole('region', { name: 'Party directory' });
  const total = list.locator('tfoot tr');
  const { parties } = await backendCommand<Bootstrap>(request, 'bootstrap');
  await expect(total).toContainText(`Total due (${parties.length})`);
  await expect(total).toContainText('₹2,710.75');

  const search = page.getByRole('textbox', { name: 'Search Parties' });
  await search.fill('synthetic aster');
  await expect(total).toContainText('Total due (1)');
  await expect(total).toContainText('₹105.00');
  await search.fill('sample city');
  await expect(total).toContainText('₹2,710.75');

  // Largest Due first; the two equal amounts stay in name order.
  const sortDue = list.getByRole('button', { name: 'Sort by Due' });
  await sortDue.click();
  await sortDue.click();
  await expect(list.locator('tbody strong')).toHaveText([
    'Birch — Synthetic',
    'Aster — Synthetic',
    'Cedar — Synthetic',
  ]);

  const row = (name: string) =>
    list.getByRole('button', { name: `Select Party ${name} — Synthetic` });
  const details = page.getByRole('region', { name: 'Selected Party' });
  await search.press('ArrowDown');
  await expect(row('Birch')).toBeFocused();
  await page.keyboard.press('End');
  await expect(row('Cedar')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(
    details.getByRole('heading', { name: 'Cedar — Synthetic', exact: true }),
  ).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(search).toBeFocused();
  await expect(search).toHaveValue('sample city');
});
