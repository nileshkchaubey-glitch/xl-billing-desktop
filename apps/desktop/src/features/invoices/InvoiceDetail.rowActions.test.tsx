import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { item, makeApi, record } from '../invoice-entry/InvoiceEditor.fixtures';
import { ToastProvider } from '../../components/SaveMessages';
import { InvoiceDetail, type InvoiceOpenAction } from './InvoiceDetail';

function renderWith(
  initialAction: InvoiceOpenAction,
  invoice = record,
  extra: { onEdit?: () => void } = {},
) {
  const api = makeApi();
  const done = vi.fn();
  render(
    <InvoiceDetail
      api={api}
      invoice={invoice}
      items={[item]}
      onChanged={vi.fn()}
      autoPrint={false}
      onNew={vi.fn()}
      onSales={vi.fn()}
      onPrintDone={vi.fn()}
      initialAction={initialAction}
      onInitialActionDone={done}
      {...extra}
    />,
    { wrapper: ToastProvider },
  );
  return { api, done };
}

it('opens the cancel confirmation from a row menu and saves nothing by itself', async () => {
  const { api, done } = renderWith('cancel');
  expect(
    await screen.findByRole('dialog', { name: 'Cancel this invoice?' }),
  ).toBeInTheDocument();
  expect(done).toHaveBeenCalledTimes(1);
  expect(api.cancelInvoice).not.toHaveBeenCalled();
});

it('opens the Recycle Bin confirmation from a row menu without deleting', async () => {
  const { api } = renderWith('delete');
  expect(
    await screen.findByRole('dialog', { name: 'Delete transaction?' }),
  ).toBeInTheDocument();
  expect(api.moveInvoiceToBin).not.toHaveBeenCalled();
});

it('opens invoice history from a row menu', async () => {
  const { api } = renderWith('history');
  expect(
    await screen.findByRole('dialog', { name: 'Invoice History' }),
  ).toBeInTheDocument();
  expect(api.invoiceHistory).toHaveBeenCalledWith(record.id);
});

it('starts editing from a row menu only when the invoice is still editable', async () => {
  const onEdit = vi.fn();
  renderWith('edit', record, { onEdit });
  await waitFor(() => expect(onEdit).toHaveBeenCalledTimes(1));
});

it('keeps paid invoices locked when a row menu asks to cancel them', async () => {
  const { api } = renderWith('cancel', {
    ...record,
    receivedPaise: '100',
    balancePaise: '10400',
  });
  const message = await screen.findByText(
    'This invoice can no longer be cancelled.',
  );
  // The bill prints from this page, so the message must stay off the paper.
  expect(message.closest('.no-print')).not.toBeNull();
  expect(
    screen.queryByRole('dialog', { name: 'Cancel this invoice?' }),
  ).not.toBeInTheDocument();
  expect(api.cancelInvoice).not.toHaveBeenCalled();
});

it('asks for a reason before Cancel invoice, keeps it after a failure and says when it is done', async () => {
  const user = userEvent.setup();
  const { api } = renderWith('history');
  await screen.findByRole('dialog', { name: 'Invoice History' });
  await user.keyboard('{Escape}');
  vi.mocked(api.cancelInvoice)
    .mockRejectedValueOnce(new Error('Synthetic cancel failure'))
    .mockResolvedValueOnce({ ...record, status: 'CANCELLED', revision: 2 });
  const opener = screen.getByRole('button', { name: 'Cancel invoice' });
  await user.click(opener);
  const reason = screen.getByRole('textbox', {
    name: 'Reason for cancellation',
  });
  const confirm = screen.getByRole('button', { name: 'Confirm cancellation' });
  // Ready to type the reason; the red button never has the focus first.
  await waitFor(() => expect(reason).toHaveFocus());
  expect(confirm).toBeDisabled();
  await user.keyboard('{Escape}');
  await waitFor(() => expect(opener).toHaveFocus());

  await user.click(opener);
  await user.type(
    screen.getByRole('textbox', { name: 'Reason for cancellation' }),
    'Wrong party',
  );
  await user.click(
    screen.getByRole('button', { name: 'Confirm cancellation' }),
  );
  expect(await screen.findAllByRole('alert')).toHaveLength(1);
  expect(
    screen.getByRole('textbox', { name: 'Reason for cancellation' }),
  ).toHaveValue('Wrong party');
  await user.click(
    screen.getByRole('button', { name: 'Confirm cancellation' }),
  );
  expect(
    await screen.findByText(`Bill cancelled · ${record.invoiceNumber}`),
  ).toBeVisible();
  const calls = vi.mocked(api.cancelInvoice).mock.calls;
  expect(calls[0]).toEqual(calls[1]);
});
