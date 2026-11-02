import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import type {
  InvoiceNumberingConfiguration,
  InvoiceNumberPreview,
} from '../../../../../packages/contracts';
import { makeApi } from '../invoice-entry/InvoiceEditor.fixtures';
import { InvoiceNumberingSettings } from './InvoiceNumberingSettings';

it('offers only fixed formats and saves explicitly with a read-only native preview', async () => {
  const user = userEvent.setup();
  const api = makeApi();
  // The configuration read after Save returns the persisted selection.
  vi.mocked(api.getInvoiceNumbering)
    .mockResolvedValueOnce({ mode: 'XL_FY' })
    .mockResolvedValue({ mode: 'INV_CONTINUOUS' });
  const onSaved = vi.fn();
  render(
    <InvoiceNumberingSettings
      api={api}
      invoiceDate="2026-10-22"
      onSaved={onSaved}
    />,
  );
  expect(
    await screen.findByText('Indicative next number: XL/2026-27/000001'),
  ).toBeInTheDocument();
  expect(screen.getAllByRole('option')).toHaveLength(2);
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  await user.selectOptions(
    screen.getByLabelText('Invoice number format'),
    'INV_CONTINUOUS',
  );
  expect(
    await screen.findByText('Indicative next number: INV-1096'),
  ).toBeInTheDocument();
  expect(api.previewInvoiceNumber).toHaveBeenLastCalledWith(
    '2026-10-22',
    'INV_CONTINUOUS',
  );
  expect(api.setInvoiceNumbering).not.toHaveBeenCalled();
  await user.click(
    screen.getByRole('button', { name: 'Save invoice numbering' }),
  );
  await waitFor(() => expect(onSaved).toHaveBeenCalledOnce());
  expect(api.setInvoiceNumbering).toHaveBeenCalledWith({
    mode: 'INV_CONTINUOUS',
  });
  expect(api.createInvoice).not.toHaveBeenCalled();
});

it('keeps the selected format after a save failure and supports retry without changing invoices', async () => {
  const user = userEvent.setup();
  let finish!: (value: InvoiceNumberingConfiguration) => void;
  const setInvoiceNumbering = vi
    .fn()
    .mockRejectedValueOnce(new Error('Synthetic numbering busy'))
    .mockImplementationOnce(
      () =>
        new Promise<InvoiceNumberingConfiguration>((resolve) => {
          finish = resolve;
        }),
    );
  const api = makeApi({ setInvoiceNumbering });
  vi.mocked(api.getInvoiceNumbering)
    .mockResolvedValueOnce({ mode: 'XL_FY' })
    .mockResolvedValue({ mode: 'INV_CONTINUOUS' });
  render(<InvoiceNumberingSettings api={api} />);
  await screen.findByText('Indicative next number: XL/2026-27/000001');
  await user.selectOptions(
    screen.getByLabelText('Invoice number format'),
    'INV_CONTINUOUS',
  );
  await user.click(
    screen.getByRole('button', { name: 'Save invoice numbering' }),
  );
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Synthetic numbering busy',
  );
  expect(screen.getByLabelText('Invoice number format')).toHaveValue(
    'INV_CONTINUOUS',
  );
  await user.click(
    screen.getByRole('button', { name: 'Save invoice numbering' }),
  );
  expect(
    screen.getByRole('button', { name: 'Saving numbering…' }),
  ).toBeDisabled();
  await act(async () => finish({ mode: 'INV_CONTINUOUS' }));
  expect(
    await screen.findByText(/Invoice numbering saved/),
  ).toBeInTheDocument();
  expect(setInvoiceNumbering).toHaveBeenCalledTimes(2);
  expect(api.createInvoice).not.toHaveBeenCalled();
});

it('ignores a stale preview after format selection changes and permits XL after INV exhaustion', async () => {
  const user = userEvent.setup();
  let finish!: (value: InvoiceNumberPreview) => void;
  const previewInvoiceNumber = vi
    .fn()
    .mockImplementationOnce(
      () =>
        new Promise<InvoiceNumberPreview>((resolve) => {
          finish = resolve;
        }),
    )
    .mockRejectedValueOnce(new Error('Invoice sequence limit reached'))
    .mockResolvedValue({
      mode: 'XL_FY',
      invoiceDate: '2026-10-22',
      nextNumber: 'XL/2026-27/000002',
    });
  render(
    <InvoiceNumberingSettings
      api={makeApi({ previewInvoiceNumber })}
      invoiceDate="2026-10-22"
    />,
  );
  await waitFor(() =>
    expect(screen.getByLabelText('Invoice number format')).toBeEnabled(),
  );
  await user.selectOptions(
    screen.getByLabelText('Invoice number format'),
    'INV_CONTINUOUS',
  );
  expect(
    await screen.findByText('Invoice sequence limit reached'),
  ).toBeInTheDocument();
  await act(async () =>
    finish({ mode: 'XL_FY', invoiceDate: '2026-10-22', nextNumber: 'STALE' }),
  );
  expect(screen.queryByText(/STALE/)).not.toBeInTheDocument();
  await user.selectOptions(
    screen.getByLabelText('Invoice number format'),
    'XL_FY',
  );
  expect(
    await screen.findByText('Indicative next number: XL/2026-27/000002'),
  ).toBeInTheDocument();
});
