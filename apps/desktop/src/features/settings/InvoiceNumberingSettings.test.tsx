import {
  act,
  render as renderPlain,
  screen,
  waitFor,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { expect, it, vi } from 'vitest';
import type {
  InvoiceNumberingConfiguration,
  InvoiceNumberPreview,
} from '../../../../../packages/contracts';
import { ToastProvider } from '../../components/SaveMessages';
import { makeApi } from '../invoice-entry/InvoiceEditor.fixtures';
import { InvoiceNumberingSettings } from './InvoiceNumberingSettings';

// Saves show the app's toast, so every render needs its provider.
const render = (ui: ReactElement) =>
  renderPlain(ui, { wrapper: ToastProvider });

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
    await screen.findByText('XL/2026-27/000001', { selector: 'strong' }),
  ).toBeInTheDocument();
  expect(screen.getAllByRole('option')).toHaveLength(2);
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  await user.selectOptions(
    screen.getByLabelText('Bill number style'),
    'INV_CONTINUOUS',
  );
  expect(
    await screen.findByText('INV-1096', { selector: 'strong' }),
  ).toBeInTheDocument();
  expect(api.previewInvoiceNumber).toHaveBeenLastCalledWith(
    '2026-10-22',
    'INV_CONTINUOUS',
  );
  expect(api.setInvoiceNumbering).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Save bill numbers' }));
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
  await screen.findByText('XL/2026-27/000001', { selector: 'strong' });
  await user.selectOptions(
    screen.getByLabelText('Bill number style'),
    'INV_CONTINUOUS',
  );
  await user.click(screen.getByRole('button', { name: 'Save bill numbers' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Synthetic numbering busy',
  );
  expect(screen.getByLabelText('Bill number style')).toHaveValue(
    'INV_CONTINUOUS',
  );
  await user.click(screen.getByRole('button', { name: 'Save bill numbers' }));
  expect(screen.getByRole('button', { name: 'Saving…' })).toBeDisabled();
  await act(async () => finish({ mode: 'INV_CONTINUOUS' }));
  expect(await screen.findByText(/^Bill numbers saved/)).toBeInTheDocument();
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
    expect(screen.getByLabelText('Bill number style')).toBeEnabled(),
  );
  await user.selectOptions(
    screen.getByLabelText('Bill number style'),
    'INV_CONTINUOUS',
  );
  expect(
    await screen.findByText('Invoice sequence limit reached'),
  ).toBeInTheDocument();
  await act(async () =>
    finish({ mode: 'XL_FY', invoiceDate: '2026-10-22', nextNumber: 'STALE' }),
  );
  expect(screen.queryByText(/STALE/)).not.toBeInTheDocument();
  await user.selectOptions(screen.getByLabelText('Bill number style'), 'XL_FY');
  expect(
    await screen.findByText('XL/2026-27/000002', { selector: 'strong' }),
  ).toBeInTheDocument();
});
