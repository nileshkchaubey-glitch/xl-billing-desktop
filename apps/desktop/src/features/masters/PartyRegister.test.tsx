import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { party } from '../invoice-entry/InvoiceEditor.fixtures';
import { PartyRegister } from './PartyRegister';

it('opens the selected Party history through the existing report callback', async () => {
  const user = userEvent.setup();
  const other = {
    ...party,
    id: 'second-party',
    name: 'Second Synthetic Party',
  };
  const history = vi.fn();
  const edit = vi.fn();
  render(
    <PartyRegister
      parties={[party, other]}
      search=""
      onSearch={vi.fn()}
      onAddParty={vi.fn()}
      onEditCity={edit}
      onViewHistory={history}
    />,
  );
  await user.click(
    screen.getByRole('button', { name: `View history for ${other.name}` }),
  );
  expect(history).toHaveBeenCalledExactlyOnceWith(other);
  expect(edit).not.toHaveBeenCalled();
});
