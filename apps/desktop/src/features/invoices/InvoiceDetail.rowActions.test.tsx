import { render, screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { item, makeApi, record } from '../invoice-entry/InvoiceEditor.fixtures';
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
  expect(
    await screen.findByText('This invoice can no longer be cancelled.'),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole('dialog', { name: 'Cancel this invoice?' }),
  ).not.toBeInTheDocument();
  expect(api.cancelInvoice).not.toHaveBeenCalled();
});
