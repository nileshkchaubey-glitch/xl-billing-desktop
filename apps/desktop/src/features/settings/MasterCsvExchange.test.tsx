import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { makeApi, item, party } from '../invoice-entry/InvoiceEditor.fixtures';
import type { MasterBatchPlan } from '../../../../../packages/contracts';
import { MasterCsvExchange } from './MasterCsvExchange';
import { exportMasterCsv } from './masterCsv';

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
  expect(within(preview).getByText('420')).toBeVisible();
  expect(within(preview).getByText('750')).toBeVisible();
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
  expect(await screen.findByText(/Master changed since preview/)).toBeVisible();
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
  expect(await screen.findByText(/Unknown master IDs/)).toBeVisible();
  expect(prepareMasterBatch).not.toHaveBeenCalled();
  expect(applyMasterBatch).not.toHaveBeenCalled();
});
