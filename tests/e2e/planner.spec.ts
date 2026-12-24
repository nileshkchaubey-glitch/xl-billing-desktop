import { expect, test } from '@playwright/test';
import type { PlannerLine } from '../../packages/contracts';
import {
  assertNoSeriousAccessibilityIssues,
  backendCommand,
  goToPage,
  seedMasters,
} from './helpers';

// #188: jobs and notes on Home are saved in the database of the shop.
test('Planner on Home: add, tick, change, delete and undo, and all of it is there after a reload', async ({
  page,
  request,
}, testInfo) => {
  const rendererErrors: string[] = [];
  page.on('pageerror', (error) => rendererErrors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') rendererErrors.push(message.text());
  });
  expect((await request.post('/__test/reset')).ok()).toBe(true);
  await page.clock.setSystemTime(new Date('2026-10-16T05:00:00Z'));
  await seedMasters(request);
  await backendCommand<PlannerLine>(request, 'add_planner_line', {
    input: {
      id: '11111111-1111-4111-8111-111111111111',
      kind: 'JOB',
      text: 'Call Birch Foods about the late bills',
      day: '2026-10-14',
      doneOn: null,
      createdAt: null,
    },
  });
  await page.goto('/');
  await goToPage(page, 'Home');
  const planner = page.getByRole('region', { name: 'Planner' });
  const jobs = planner.getByRole('list', { name: 'Jobs', exact: true });
  const box = planner.getByLabel('Write a job or a note');

  // The whole task with the keyboard.
  await box.focus();
  await page.keyboard.type('Pack order 5');
  await page.keyboard.press('Enter');
  await expect(page.getByText('Job saved', { exact: true })).toBeVisible();
  await page.keyboard.type('Tempo comes after 4 PM this week');
  await page.keyboard.press('Shift+Enter');
  await expect(page.getByText('Note saved', { exact: true })).toBeVisible();
  await expect(jobs.getByRole('listitem')).toHaveText([
    'Call Birch Foods about the late billsFrom 14 Oct',
    'Pack order 5',
  ]);
  await jobs.getByRole('checkbox').first().focus();
  await page.keyboard.press('Space');
  await expect(planner.getByText('1 of 2 done today')).toBeVisible();
  await expect(planner.getByRole('button', { name: 'Done (1)' })).toBeVisible();
  await expect(jobs.getByRole('listitem')).toHaveText(['Pack order 5']);
  await expect(jobs.getByRole('checkbox')).toBeFocused();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await page.keyboard.press('End');
  await page.keyboard.type(' and 6');
  await page.keyboard.press('Enter');
  await expect(jobs.getByRole('listitem')).toHaveText(['Pack order 5 and 6']);
  await expect(box).toBeFocused();
  await planner.getByRole('button', { name: /^Delete: Pack order/ }).click();
  await expect(jobs).toHaveCount(0);
  await expect(planner.getByRole('button', { name: 'Undo' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(jobs.getByRole('listitem')).toHaveText(['Pack order 5 and 6']);

  await expect
    .poll(async () =>
      (
        await backendCommand<PlannerLine[]>(request, 'list_planner_lines', {
          today: '2026-10-16',
        })
      )
        .map((line) => [line.kind, line.text, line.day, line.doneOn].join('|'))
        .sort(),
    )
    .toEqual([
      'JOB|Call Birch Foods about the late bills|2026-10-14|2026-10-16',
      'JOB|Pack order 5 and 6|2026-10-16|',
      'NOTE|Tempo comes after 4 PM this week||',
    ]);
  await page.reload();
  await goToPage(page, 'Home');
  await expect(jobs.getByRole('listitem')).toHaveText(['Pack order 5 and 6']);
  await expect(
    planner.getByRole('list', { name: 'Notes', exact: true }),
  ).toHaveText('Tempo comes after 4 PM this week');
  await planner.getByRole('button', { name: 'Done (1)' }).click();

  // A long line stays inside the panel in every window.
  await box.fill('Longwordwithoutspace'.repeat(10));
  await box.press('Enter');
  await expect(jobs.getByRole('listitem')).toHaveCount(2);
  for (const [width, height] of [
    [1024, 768],
    [1366, 768],
    [1920, 1080],
  ]) {
    await page.setViewportSize({ width, height });
    const wide = await planner.evaluate((panel) => {
      const right = panel.getBoundingClientRect().right;
      return [...panel.querySelectorAll('*')]
        .filter((part) => part.getBoundingClientRect().right > right + 0.5)
        .map((part) => part.className);
    });
    expect(wide, `${width}`).toEqual([]);
    // Kept with the test evidence of the CI run.
    await page.screenshot({
      path: testInfo.outputPath(`planner-${width}.png`),
      fullPage: true,
    });
  }
  await assertNoSeriousAccessibilityIssues(page);

  // Off in Choose what shows, and on again with the same lines.
  await page.getByRole('button', { name: /^Choose what shows/ }).click();
  await page.getByRole('switch', { name: 'Planner' }).click();
  await expect(planner).toHaveCount(0);
  await page.getByRole('switch', { name: 'Planner' }).click();
  await expect(jobs.getByRole('listitem')).toHaveCount(2);
  expect(rendererErrors).toEqual([]);
});
