import { screen } from '@testing-library/react';
import type { UserEvent } from '@testing-library/user-event';

/** Types a name in the Party or Item box of a report and chooses it. */
export async function chooseRecord(
  user: UserEvent,
  label: 'Party' | 'Item',
  name: string,
) {
  await user.type(screen.getByRole('combobox', { name: label }), name);
  await user.click(
    screen.getByRole('option', { name: (option) => option.startsWith(name) }),
  );
}
