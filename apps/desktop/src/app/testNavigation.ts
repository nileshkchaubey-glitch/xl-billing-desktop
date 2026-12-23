import { screen, waitFor, within } from '@testing-library/react';
import type { UserEvent } from '@testing-library/user-event';

/**
 * Test helper: clicks a page link in the sidebar. New Sale and Edit Invoice
 * open in Focus Mode without the sidebar, so it presses Show navigation first,
 * and it opens the group of the page when that group is closed (#184), as a
 * user would.
 */
export async function openPage(user: UserEvent, name: string | RegExp) {
  const visible = await waitFor(() => {
    if (screen.queryByRole('navigation', { name: 'Main navigation' }))
      return true;
    if (screen.queryByRole('button', { name: 'Show navigation' })) return false;
    throw new Error('Workspace navigation is not ready');
  });
  if (!visible)
    await user.click(screen.getByRole('button', { name: 'Show navigation' }));
  await openPageGroup(user, name);
  await user.click(
    within(
      screen.getByRole('navigation', { name: 'Main navigation' }),
    ).getByRole('button', { name }),
  );
}

/** Opens the sidebar group of a page when it is closed, like a user. */
export async function openPageGroup(user: UserEvent, name: string | RegExp) {
  const header = within(
    screen.getByRole('navigation', { name: 'Main navigation' }),
  )
    .getByRole('button', { name, hidden: true })
    .closest('.sidebar-collapsible')
    ?.querySelector('.sidebar-group-toggle[aria-expanded="false"]');
  if (header) await user.click(header);
}

/** Opens the sidebar on New Sale or Edit Invoice when it is hidden. */
export async function showNavigation(user: UserEvent) {
  const show = screen.queryByRole('button', { name: 'Show navigation' });
  if (show) await user.click(show);
}
