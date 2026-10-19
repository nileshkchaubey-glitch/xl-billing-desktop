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

it('offers Receive Payment only for positive outstanding and passes the exact Party', async () => {
  const user = userEvent.setup();
  const small = {
    ...party,
    id: 'one-paise',
    name: 'One Paise Synthetic',
    outstandingPaise: '1',
  };
  const large = {
    ...party,
    id: 'large-debt',
    name: 'Large Synthetic',
    outstandingPaise: '9007199254740993',
  };
  const receive = vi.fn();
  render(
    <PartyRegister
      parties={[
        party,
        small,
        large,
        {
          ...party,
          id: 'credit',
          name: 'Synthetic Credit',
          outstandingPaise: '-1',
        },
      ]}
      search=""
      onSearch={vi.fn()}
      onAddParty={vi.fn()}
      onEditCity={vi.fn()}
      onReceivePayment={receive}
    />,
  );
  expect(
    screen.getAllByRole('button', { name: /^Receive Payment for / }),
  ).toHaveLength(2);
  expect(
    screen.queryByRole('button', { name: `Receive Payment for ${party.name}` }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole('button', {
      name: 'Receive Payment for Synthetic Credit',
    }),
  ).not.toBeInTheDocument();
  await user.click(
    screen.getByRole('button', { name: `Receive Payment for ${large.name}` }),
  );
  expect(receive).toHaveBeenCalledExactlyOnceWith(large);
});
