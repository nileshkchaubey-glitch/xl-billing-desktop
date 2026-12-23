import { expect, test } from '@playwright/test';
import type { Business, WorkspacePreferences } from '../../packages/contracts';
import {
  assertNoSeriousAccessibilityIssues,
  backendCommand,
  goToPage,
  seedMasters,
} from './helpers';

test.beforeEach(async ({ request }) => {
  expect((await request.post('/__test/reset')).ok()).toBe(true);
});

// #139: F8 and Ctrl+S save, a toast says so, and leaving asks first.
test('settings save with the keyboard, say Saved and ask before a change is lost', async ({
  page,
  request,
}) => {
  await seedMasters(request);
  await page.goto('/');
  await goToPage(page, 'Settings');
  const sections = page.getByRole('navigation', { name: 'Settings sections' });
  await sections.getByRole('link', { name: 'Business & Layout' }).click();

  const phone = page.getByRole('textbox', { name: 'Business phone' });
  await expect(phone).toHaveCSS('height', '36px');
  await phone.fill('0000000139');
  await expect(sections).toContainText('Not saved yet');
  await phone.press('F8');
  await expect(page.getByText('Business details saved')).toBeVisible();
  await expect(page.getByText(/^Last saved: /)).toBeVisible();
  await expect(phone).toBeFocused();
  const { business } = await backendCommand<{ business: Business }>(
    request,
    'bootstrap',
  );
  expect(business.phone).toBe('0000000139');

  await page
    .getByRole('combobox', { name: 'Row height in lists' })
    .selectOption('COMPACT');
  await goToPage(page, 'Items');
  const question = page.getByRole('dialog', { name: 'Discard changes?' });
  await expect(
    question.getByRole('button', { name: 'Keep editing' }),
  ).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(question).toBeHidden();
  // The closed question gives the focus back; only then use the next field.
  await expect(
    page
      .getByRole('navigation', { name: 'Main navigation' })
      .getByRole('button', { name: 'Items', exact: true }),
  ).toBeFocused();
  await page.getByRole('combobox', { name: 'Row height in lists' }).focus();
  await page.keyboard.press('Control+s');
  await expect(page.getByText('Screen layout saved')).toBeVisible();
  expect(
    (await backendCommand<WorkspacePreferences>(request, 'get_preferences'))
      .density,
  ).toBe('COMPACT');

  for (const [link, heading] of [
    ['Business & Layout', 'Business details'],
    ['Bills', 'Bill numbers'],
    ['App Checks', null],
  ] as const) {
    await sections.getByRole('link', { name: link }).click();
    if (heading)
      await expect(page.getByRole('heading', { name: heading })).toBeVisible();
    for (const width of [1024, 1366, 1920]) {
      await page.setViewportSize({ width, height: 768 });
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
        `${link} at ${width}`,
      ).toBeLessThanOrEqual(width);
    }
    await assertNoSeriousAccessibilityIssues(page);
  }
  await goToPage(page, 'Items');
  await expect(question).toBeHidden();
  await expect(page.locator('.app-shell')).toHaveAttribute(
    'data-screen',
    'items',
  );
});
