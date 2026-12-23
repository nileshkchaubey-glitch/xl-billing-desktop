/**
 * Clicks a page link in the sidebar of a Playwright page. New Sale and Edit
 * Invoice open in Focus Mode without the sidebar, so it presses Show
 * navigation first when it is visible. Only one sidebar group is open at a
 * time (#184), so it opens the group of the page when that group is closed.
 */
export async function goToSidebarPage(page, name) {
  const show = page.getByRole('button', {
    name: 'Show navigation',
    exact: true,
  });
  if (await show.isVisible()) await show.click();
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
