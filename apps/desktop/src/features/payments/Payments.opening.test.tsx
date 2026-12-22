import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { makeApi, party } from '../invoice-entry/InvoiceEditor.fixtures';
import { Payments } from './Payments';
import { chooseParty, render } from './Payments.fixtures';

it('allocates one receipt across opening debt and invoices with distinct identities, retaining the same request after a failure', async () => {
  const user = userEvent.setup();
  const createPayment = vi
    .fn()
    .mockRejectedValueOnce(new Error('Synthetic interrupted reply'))
    .mockImplementation(async (input) => ({
      ...input,
      id: 'receipt-mixed',
      partyName: party.name,
      status: 'ACTIVE',
      createdAt: '2026-10-17',
      reversalReason: null,
      reversedAt: null,
    }));
  const api = makeApi({
    createPayment,
    financialReport: vi.fn().mockResolvedValue({
      rows: [
        {
          id: 'same-id',
          kind: 'OPENING',
          reference: 'Opening 2026-10-17',
          balancePaise: '2000000',
          date: '2026-10-17',
        },
        {
          id: 'same-id',
          kind: 'INVOICE',
          reference: 'NEW/001',
          balancePaise: '300000',
          date: '2026-10-17',
        },
      ],
      totalRows: 2,
    }),
  });
  const onChanged = vi.fn().mockResolvedValue(undefined);
  render(<Payments api={api} parties={[party]} onChanged={onChanged} />);
  await chooseParty(user, party.name);
  await screen.findByLabelText('Allocate to Opening 2026-10-17');
  fireEvent.change(screen.getByLabelText('Receipt amount (₹)'), {
    target: { value: '6000' },
  });
  fireEvent.change(screen.getByLabelText('Allocate to Opening 2026-10-17'), {
    target: { value: '5000' },
  });
  fireEvent.change(screen.getByLabelText('Allocate to NEW/001'), {
    target: { value: '1000' },
  });
  await user.click(screen.getByRole('button', { name: 'Save receipt' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Synthetic interrupted reply',
  );
  await user.click(screen.getByRole('button', { name: 'Save receipt' }));
  await waitFor(() => expect(onChanged).toHaveBeenCalledOnce());
  expect(createPayment.mock.calls[0][0]).toEqual(
    createPayment.mock.calls[1][0],
  );
  expect(createPayment.mock.calls[1][0]).toMatchObject({
    amountPaise: '600000',
    allocations: [{ invoiceId: 'same-id', amountPaise: '100000' }],
    openingAllocations: [
      { openingReceivableId: 'same-id', amountPaise: '500000' },
    ],
  });
});
