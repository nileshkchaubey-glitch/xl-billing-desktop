import {
  fireEvent,
  render as renderPlain,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ToastProvider } from '../../components/SaveMessages';
import type { ReactElement } from 'react';
import { expect, it, vi } from 'vitest';
import { makeApi, item, party } from '../invoice-entry/InvoiceEditor.fixtures';
import type { MasterBatchPlan } from '../../../../../packages/contracts';
import { MasterCsvExchange } from './MasterCsvExchange';
import { exportMasterCsv } from './masterCsv';

const render = (page: ReactElement) =>
  renderPlain(page, { wrapper: ToastProvider });

function uploadCsv(csv: string): File {
  const file = new File([csv], 'items.csv', { type: 'text/csv' });
  Object.defineProperty(file, 'text', { value: async () => csv });
  return file;
}
const plan: MasterBatchPlan = {
  kind: 'ITEMS',
  entries: [
    {
      id: item.id,
      revision: 1,
      before: item,
      after: { ...item, name: 'Synthetic Updated', saleRatePaise: '750' },
      changedFields: ['name', 'saleRatePaise'],
    },
  ],
};

it('shows every before/after field and requires explicit approval before one Apply', async () => {
  const user = userEvent.setup();
  const prepareMasterBatch = vi.fn().mockResolvedValue(plan);
  const applyMasterBatch = vi.fn().mockResolvedValue({ updated: 1 });
  const onApplied = vi.fn();
  render(
    <MasterCsvExchange
      api={makeApi({ prepareMasterBatch, applyMasterBatch })}
      onApplied={onApplied}
    />,
  );
  const csv = exportMasterCsv('ITEMS', [
    { ...item, name: 'Synthetic Updated', saleRatePaise: '750' },
  ]);
  await user.upload(
    screen.getByLabelText('Import CSV for preview'),
    uploadCsv(csv),
  );
  const preview = await screen.findByRole('region', {
    name: 'Master import preview',
  });
  expect(within(preview).getByText('Synthetic Item')).toBeVisible();
  expect(
    within(preview).getAllByText('Synthetic Updated').length,
  ).toBeGreaterThan(0);
  expect(within(preview).getByText('₹4.20')).toBeVisible();
  expect(within(preview).getByText('₹7.50')).toBeVisible();
  const apply = screen.getByRole('button', { name: 'Apply 1 changes' });
  expect(apply).toBeDisabled();
  expect(applyMasterBatch).not.toHaveBeenCalled();
  await user.click(
    screen.getByRole('checkbox', { name: /I reviewed all changes/ }),
  );
  expect(apply).toBeEnabled();
  await user.click(apply);
  await waitFor(() =>
    expect(applyMasterBatch).toHaveBeenCalledWith(plan, true),
  );
  expect(onApplied).toHaveBeenCalledOnce();
  expect(screen.getByText('1 change saved')).toBeVisible();
});
it('stale Apply failure discards approval and requires a new native preview', async () => {
  const user = userEvent.setup();
  const prepareMasterBatch = vi.fn().mockResolvedValue(plan);
  const applyMasterBatch = vi
    .fn()
    .mockRejectedValue(new Error('Master changed since preview'));
  render(
    <MasterCsvExchange
      api={makeApi({ prepareMasterBatch, applyMasterBatch })}
    />,
  );
  const csv = exportMasterCsv('ITEMS', [
    { ...item, name: 'Synthetic Updated', saleRatePaise: '750' },
  ]);
  await user.upload(
    screen.getByLabelText('Import CSV for preview'),
    uploadCsv(csv),
  );
  await screen.findByRole('button', { name: 'Apply 1 changes' });
  await user.click(
    screen.getByRole('checkbox', { name: /I reviewed all changes/ }),
  );
  await user.click(screen.getByRole('button', { name: 'Apply 1 changes' }));
  expect(await screen.findByText(/Select the CSV again/)).toBeVisible();
  expect(
    screen.queryByRole('button', { name: 'Apply 1 changes' }),
  ).not.toBeInTheDocument();
  expect(applyMasterBatch).toHaveBeenCalledTimes(1);
});
it('rejects unfamiliar IDs before native Apply and never mutates party data', async () => {
  const user = userEvent.setup();
  const prepareMasterBatch = vi.fn();
  const applyMasterBatch = vi.fn();
  render(
    <MasterCsvExchange
      api={makeApi({ prepareMasterBatch, applyMasterBatch })}
    />,
  );
  await user.selectOptions(screen.getByLabelText('Master'), 'PARTIES');
  const csv = exportMasterCsv('PARTIES', [{ ...party, id: 'unknown' }]);
  await user.upload(
    screen.getByLabelText('Import CSV for preview'),
    uploadCsv(csv),
  );
  expect(await screen.findByText(/Some IDs do not match/)).toBeVisible();
  expect(prepareMasterBatch).not.toHaveBeenCalled();
  expect(applyMasterBatch).not.toHaveBeenCalled();
});

it('shows separate Items and Parties downloads and a clear Excel-to-CSV hint', () => {
  render(<MasterCsvExchange api={makeApi()} />);
  expect(screen.getByRole('heading', { name: 'Excel / CSV' })).toBeVisible();
  expect(screen.getByRole('button', { name: '↓ Items CSV' })).toBeEnabled();
  expect(screen.getByRole('button', { name: '↓ Parties CSV' })).toBeEnabled();
  expect(screen.getByText(/Save as/)).toBeVisible();
  expect(
    screen.getByText(/Invoices and payments stay unchanged/),
  ).toBeVisible();
});
it('rejects direct XLSX input without touching saved records', async () => {
  const prepareMasterBatch = vi.fn();
  const applyMasterBatch = vi.fn();
  render(
    <MasterCsvExchange
      api={makeApi({ prepareMasterBatch, applyMasterBatch })}
    />,
  );
  const excel = new File(['synthetic only'], 'old-billing.xlsx', {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  fireEvent.change(screen.getByLabelText('Import CSV for preview'), {
    target: { files: [excel] },
  });
  expect(await screen.findByText(/Choose a CSV file/)).toBeVisible();
  expect(prepareMasterBatch).not.toHaveBeenCalled();
  expect(applyMasterBatch).not.toHaveBeenCalled();
});
