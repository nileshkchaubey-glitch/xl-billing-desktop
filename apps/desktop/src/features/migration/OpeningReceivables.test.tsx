import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import type { OpeningReceivable } from '../../../../../packages/contracts';
import { makeApi, party } from '../invoice-entry/InvoiceEditor.fixtures';
import { ToastProvider } from '../../components/SaveMessages';
import { OpeningReceivables } from './OpeningReceivables';

const opening: OpeningReceivable = {
  id: 'opening-1',
  partyId: party.id,
  partyName: party.name,
  cutoffDate: '2026-10-17',
  amountPaise: '2000000',
  paidPaise: '500000',
  balancePaise: '1500000',
  revision: 2,
  batchId: 'batch-1',
  source: 'LEGACY',
  sourceReferences: '["legacy-1"]',
  updatedAt: '2026-10-17T10:00:00Z',
};

it('requires reason, prevents correction below paid, and retains revision/request identity across a failed correction retry', async () => {
  const user = userEvent.setup();
  const correctOpeningReceivable = vi
    .fn()
    .mockRejectedValueOnce(new Error('Synthetic correction failure'))
    .mockResolvedValueOnce({
      ...opening,
      revision: 3,
      amountPaise: '2100000',
      balancePaise: '1600000',
    });
  const api = makeApi({
    listOpeningReceivables: vi.fn().mockResolvedValue([opening]),
    correctOpeningReceivable,
  });
  const onChanged = vi.fn().mockResolvedValue(undefined);
  render(
    <OpeningReceivables api={api} parties={[party]} onChanged={onChanged} />,
    { wrapper: ToastProvider },
  );
  await user.click(
    await screen.findByRole('button', {
      name: `Correct opening amount for ${party.name}`,
    }),
  );
  const dialog = screen.getByRole('dialog');
  const save = within(dialog).getByRole('button', {
    name: /^Save opening amount/,
  });
  await user.click(save);
  expect(screen.getByLabelText(/^Reason for opening/)).toHaveFocus();
  expect(within(dialog).getByText('Enter a reason.')).toBeVisible();
  expect(correctOpeningReceivable).not.toHaveBeenCalled();
  await user.type(
    screen.getByLabelText(/^Reason for opening/),
    'Verified source reconciliation',
  );
  fireEvent.change(screen.getByLabelText(/^Corrected opening amount/), {
    target: { value: '4999' },
  });
  await user.click(save);
  expect(
    within(dialog).getByText(/^Cannot be less than ₹5,000.00/),
  ).toBeVisible();
  expect(correctOpeningReceivable).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText(/^Corrected opening amount/), {
    target: { value: '21000' },
  });
  await user.click(save);
  await waitFor(() =>
    expect(within(dialog).getByRole('alert')).toHaveTextContent(
      'Synthetic correction failure',
    ),
  );
  await user.click(save);
  await waitFor(() => expect(onChanged).toHaveBeenCalledOnce());
  expect(correctOpeningReceivable.mock.calls[0][0]).toEqual(
    correctOpeningReceivable.mock.calls[1][0],
  );
  expect(correctOpeningReceivable.mock.calls[1][0]).toMatchObject({
    id: opening.id,
    expectedRevision: 2,
    amountPaise: '2100000',
    reason: 'Verified source reconciliation',
  });
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(
    screen.getByText(`Opening amount saved · ₹21,000.00 · ${party.name}`),
  ).toBeVisible();
});

it('asks before a typed correction is lost and closes at once when nothing changed', async () => {
  const user = userEvent.setup();
  const api = makeApi({
    listOpeningReceivables: vi.fn().mockResolvedValue([opening]),
  });
  render(
    <OpeningReceivables api={api} parties={[party]} onChanged={vi.fn()} />,
    { wrapper: ToastProvider },
  );
  const correct = await screen.findByRole('button', {
    name: `Correct opening amount for ${party.name}`,
  });
  await user.click(correct);
  await user.keyboard('{Escape}');
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  await user.click(correct);
  await user.type(screen.getByLabelText(/^Reason for opening/), 'Typed');
  await user.keyboard('{Escape}');
  expect(
    screen.getByRole('dialog', { name: 'Discard changes?' }),
  ).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Discard' }));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});
