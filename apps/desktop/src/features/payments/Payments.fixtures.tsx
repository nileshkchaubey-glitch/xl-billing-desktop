import { render as renderPage, screen } from '@testing-library/react';
import type { UserEvent } from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { ToastProvider } from '../../components/SaveMessages';

/** Payment-In shows its save messages through the app's ToastProvider. */
export function render(page: ReactNode) {
  return renderPage(page, { wrapper: ToastProvider });
}

export async function chooseParty(user: UserEvent, name: string) {
  await user.type(screen.getByRole('combobox', { name: 'Party' }), name);
  await user.keyboard('{Enter}');
}
