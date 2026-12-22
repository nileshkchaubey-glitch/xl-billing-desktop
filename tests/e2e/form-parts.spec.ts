import { expect, test, type Locator } from '@playwright/test';
import { resolve } from 'node:path';
import { assertNoSeriousAccessibilityIssues } from './helpers';

const parts = resolve('tests/e2e/formParts.tsx').replaceAll('\\', '/');

test.beforeEach(async ({ page, request }) => {
  // A draft left by another test opens the app's own dialog, which would hold
  // the focus. Start empty and wait for the first setup page.
  expect((await request.post('/__test/reset')).ok()).toBe(true);
  await page.goto('/');
  await expect(
    page.getByRole('heading', { name: 'Set up your business' }),
  ).toBeVisible();
  await page.evaluate(
    `import('/@fs/${parts}').then((sample) => sample.showFormParts())`,
  );
  await expect(page.getByRole('heading', { name: 'Form parts' })).toBeVisible();
});

const expectControl = async (control: Locator) => {
  await expect(control).toHaveCSS('height', '36px');
  await expect(control).toHaveCSS('font-size', '14px');
  await expect(control).toHaveCSS('border-radius', '6px');
};

test('new form parts keep their own size and colour next to the old styles', async ({
  page,
}) => {
  const party = page.getByRole('textbox', { name: 'Party' });
  const amount = page.getByRole('textbox', { name: 'Amount (₹)' });
  for (const control of [
    party,
    amount,
    page.getByRole('combobox', { name: 'Method' }),
    page.getByRole('button', { name: 'Save receipt' }),
    page.getByRole('button', { name: 'Cancel' }),
    page.getByRole('button', { name: 'Reverse receipt' }),
  ])
    await expectControl(control);
  await expect(party).toHaveCSS('border-color', 'rgb(123, 113, 143)');
  await expect(amount).toHaveCSS('border-color', 'rgb(180, 35, 24)');
  await expect(amount).toHaveCSS('text-align', 'right');
  await expect(page.getByText('Party', { exact: true })).toHaveCSS(
    'font-size',
    '14px',
  );
  await expect(page.getByText('Amount must be more than 0.')).toHaveCSS(
    'color',
    'rgb(180, 35, 24)',
  );

  // Dialogs have their own old rules.
  const edit = page.getByRole('button', { name: 'Edit party' });
  await edit.click();
  const city = page.getByRole('textbox', { name: 'City' });
  await expect(city).toBeFocused();
  await expectControl(city);
  await expectControl(page.getByRole('button', { name: 'Save party' }));
  await page.keyboard.press('Escape');
  await expect(edit).toBeFocused();
});

test('save messages and the leave question work with the keyboard and pass axe', async ({
  page,
}) => {
  await page.getByRole('button', { name: 'Save receipt' }).press('Enter');
  const saved = page.getByText('Receipt saved · ₹5,000.00 · Demo Traders');
  await expect(saved).toBeInViewport({ ratio: 1 });
  await expect(saved).toBeHidden();

  const reverse = page.getByRole('button', { name: 'Reverse receipt' });
  await reverse.press('Enter');
  const notSaved = page.getByRole('alert');
  await expect(notSaved).toBeInViewport({ ratio: 1 });
  await assertNoSeriousAccessibilityIssues(page);
  await page.emulateMedia({ media: 'print' });
  await expect(notSaved).toBeHidden();
  await page.emulateMedia({ media: 'screen' });
  await notSaved.getByRole('button', { name: 'Close message' }).click();
  await expect(notSaved).toBeHidden();
  await expect(reverse).toBeFocused();

  const cancel = page.getByRole('button', { name: 'Cancel' });
  await cancel.press('Enter');
  await expect(
    page.getByRole('button', { name: 'Keep editing' }),
  ).toBeFocused();
  await assertNoSeriousAccessibilityIssues(page);
  await page.keyboard.press('Escape');
  await expect(cancel).toBeFocused();
});
