import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { item, makeApi, record } from '../invoice-entry/InvoiceEditor.fixtures';
import { InvoiceDetail } from './InvoiceDetail';
import { InvoiceDocument } from './InvoiceDocument';

it('blocks paid changes and marks cancelled snapshots in the printable document', () => {
  const { unmount } = render(
    <InvoiceDetail
      api={makeApi()}
      invoice={{ ...record, receivedPaise: '100', balancePaise: '10400' }}
      items={[item]}
      onChanged={vi.fn()}
      autoPrint={false}
      onNew={vi.fn()}
      onSales={vi.fn()}
      onPrintDone={vi.fn()}
    />,
  );
  expect(screen.getByRole('button', { name: 'Amend invoice' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Cancel invoice' })).toBeDisabled();
  unmount();
  render(
    <InvoiceDocument
      invoice={{ ...record, status: 'CANCELLED', revision: 3 }}
      paper="A4"
    />,
  );
  const printable = screen.getByTestId('invoice-print');
  expect(within(printable).getByText('CANCELLED INVOICE')).toBeInTheDocument();
  expect(
    within(printable).getByText('CANCELLED — no amount is due'),
  ).toBeInTheDocument();
  expect(within(printable).getByText('Revision 3')).toBeInTheDocument();
  expect(within(printable).getByText('Original balance')).toBeInTheDocument();
  expect(within(printable).queryByText('Balance due')).not.toBeInTheDocument();
});

it('preserves amendment input after failure and retries the same revision and request key', async () => {
  const user = userEvent.setup();
  const amendInvoice = vi
    .fn()
    .mockRejectedValueOnce(new Error('Synthetic amendment failure'))
    .mockResolvedValueOnce({ ...record, revision: 2 });
  const changed = vi.fn();
  render(
    <InvoiceDetail
      api={makeApi({ amendInvoice })}
      invoice={record}
      items={[item]}
      onChanged={changed}
      autoPrint={false}
      onNew={vi.fn()}
      onSales={vi.fn()}
      onPrintDone={vi.fn()}
    />,
  );
  await user.click(screen.getByRole('button', { name: 'Amend invoice' }));
  const dialog = screen.getByRole('dialog');
  fireEvent.change(within(dialog).getByLabelText('Amend Qty 1'), {
    target: { value: '30' },
  });
  await user.type(
    within(dialog).getByLabelText('Reason for amendment'),
    'Synthetic correction',
  );
  await user.click(
    within(dialog).getByRole('button', { name: 'Save revision' }),
  );
  expect(await within(dialog).findByRole('alert')).toHaveTextContent(
    'Synthetic amendment failure',
  );
  expect(within(dialog).getByLabelText('Amend Qty 1')).toHaveValue('30');
  await user.click(
    within(dialog).getByRole('button', { name: 'Save revision' }),
  );
  await waitFor(() => expect(changed).toHaveBeenCalledOnce());
  expect(amendInvoice.mock.calls[0][0]).toEqual(amendInvoice.mock.calls[1][0]);
  expect(amendInvoice.mock.calls[1][0]).toMatchObject({
    expectedRevision: 1,
    input: {
      lines: [{ itemId: item.id, qty: '30', packs: '', ratePaise: '420' }],
      receivedPaise: '0',
    },
  });
});

it('keeps the selected historical snapshot as the print target until returning to latest', async () => {
  const user = userEvent.setup();
  const latest = { ...record, revision: 2, totalPaise: '12600' };
  render(
    <InvoiceDetail
      api={makeApi({
        invoiceHistory: vi.fn().mockResolvedValue([
          {
            revision: 1,
            action: 'ISSUED',
            reason: 'Original',
            createdAt: '2026-10-16T00:00:00Z',
            invoice: record,
          },
        ]),
      })}
      invoice={latest}
      items={[item]}
      onChanged={vi.fn()}
      autoPrint={false}
      onNew={vi.fn()}
      onSales={vi.fn()}
      onPrintDone={vi.fn()}
    />,
  );
  await user.click(screen.getByRole('button', { name: 'Revision history' }));
  await user.click(
    await screen.findByRole('button', { name: 'View revision 1' }),
  );
  await user.keyboard('{Escape}');
  await waitFor(() =>
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
  );
  expect(
    screen.getByRole('button', { name: 'Print revision 1' }),
  ).toBeVisible();
  expect(screen.getByTestId('invoice-print')).toHaveTextContent('₹105.00');
  expect(screen.getByTestId('invoice-print')).not.toHaveTextContent('₹126.00');
  await user.click(
    screen.getByRole('button', { name: 'Return to latest revision' }),
  );
  expect(screen.getByRole('button', { name: 'Print invoice' })).toBeVisible();
  expect(screen.getByTestId('invoice-print')).toHaveTextContent('₹126.00');
});
