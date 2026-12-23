import { expect, test } from '@playwright/test';
import {
  assertNoSeriousAccessibilityIssues,
  chooseReport,
  goToPage,
  seedMasters,
} from './helpers';

// #221: the browser's own date box shows the month first here, like on a PC
// with Windows in English (United States).
test.use({ locale: 'en-US' });

test('date boxes show and read the day first, also with a month-first language', async ({
  page,
  request,
}) => {
  expect((await request.post('/__test/reset')).ok()).toBe(true);
  await seedMasters(request);
  await page.goto('/');

  await goToPage(page, 'Reports');
  await chooseReport(page, 'Party Statement');
  await page
    .getByLabel('Dates', { exact: true })
    .selectOption({ label: 'Choose dates' });
  const from = page.getByRole('textbox', { name: 'From date', exact: true });
  await from.fill('');
  await from.pressSequentially('16/10/2026');
  await expect(from).toHaveValue('16/10/2026');
  await from.press('Tab');
  await expect(
    page.getByRole('textbox', { name: 'To date', exact: true }),
  ).toBeFocused();

  // A day that does not exist: the report does not run and the box says why.
  // The note must not move the button away from under the mouse.
  const run = page.getByRole('button', { name: 'Run report', exact: true });
  await from.fill('31/02/2026');
  const place = await run.boundingBox();
  await run.click();
  await expect(from).toHaveAccessibleDescription(
    'Enter the date as DD/MM/YYYY.',
  );
  expect(await run.boundingBox()).toEqual(place);
  await expect(from).toBeFocused();
  await assertNoSeriousAccessibilityIssues(page);

  // Picking a day in the calendar behind the box.
  await page.locator('.date-input-calendar').first().fill('2026-10-05');
  await expect(from).toHaveValue('05/10/2026');
  await expect(from).toBeFocused();

  await goToPage(page, 'Sale');
  await page.getByLabel('Invoice date range').selectOption('Choose dates');
  const listFrom = page.getByRole('textbox', { name: 'Invoice from date' });
  await listFrom.fill('01/10/2026');
  for (const width of [1024, 1366]) {
    await page.setViewportSize({ width, height: 768 });
    const size = await listFrom.evaluate((element: HTMLInputElement) => ({
      height: element.offsetHeight,
      cut: element.scrollWidth > element.clientWidth,
    }));
    expect(size).toEqual({ height: 36, cut: false });
  }

  await goToPage(page, 'Parties');
  await page.getByRole('button', { name: 'Add Party', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Add Party' });
  await expect(
    dialog.getByRole('textbox', { name: 'Opening date' }),
  ).toHaveValue(/^\d{2}\/\d{2}\/20\d{2}$/);
  await expect(
    dialog.getByRole('button', { name: 'Open calendar' }),
  ).toBeVisible();
});
