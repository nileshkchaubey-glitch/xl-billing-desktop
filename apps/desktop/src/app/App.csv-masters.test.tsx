import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import type { BillingApi, Item } from '../../../../packages/contracts';
import {
  item,
  makeApi,
} from '../features/invoice-entry/InvoiceEditor.fixtures';
import { exportMasterCsv } from '../features/settings/masterCsv';
import App from './App';
import { openPage } from './testNavigation';

const changed: Item = { ...item, name: 'Synthetic Changed Item' };

/** Applies a CSV that changes the Item name, from Settings in the real App. */
async function applyCsv(api: BillingApi) {
  const user = userEvent.setup();
  render(<App api={api} />);
  await screen.findByRole('heading', { name: 'New Sale' });
  await openPage(user, 'Settings');
  await user.click(screen.getByRole('link', { name: 'Excel & CSV' }));
  const csv = exportMasterCsv('ITEMS', [changed]);
  const file = new File([csv], 'items.csv', { type: 'text/csv' });
  Object.defineProperty(file, 'text', { value: async () => csv });
  await user.upload(screen.getByLabelText('Import CSV for preview'), file);
  await user.click(
    await screen.findByRole('checkbox', { name: /I reviewed all changes/ }),
  );
  await user.click(screen.getByRole('button', { name: 'Apply 1 changes' }));
  return user;
}
function csvApi() {
  return makeApi({
    prepareMasterBatch: vi.fn().mockResolvedValue({
      kind: 'ITEMS',
      entries: [
        {
          id: item.id,
          revision: 1,
          before: item,
          after: changed,
          changedFields: ['name'],
        },
      ],
    }),
    applyMasterBatch: vi.fn().mockResolvedValue({ updated: 1 }),
  });
}

it('says "saved" after a CSV and shows the new names without starting the app again (#223)', async () => {
  const api = csvApi();
  const before = await api.bootstrap();
  vi.mocked(api.applyMasterBatch).mockImplementation(async () => {
    vi.mocked(api.bootstrap).mockResolvedValue({ ...before, items: [changed] });
    return { updated: 1 };
  });
  const user = await applyCsv(api);
  expect(await screen.findByText('1 change saved')).toBeVisible();
  // Still on the same page: nothing was started again.
  expect(screen.getByRole('heading', { name: 'Excel / CSV' })).toBeVisible();
  await openPage(user, 'Items');
  const list = await screen.findByRole('region', { name: /Items/ });
  await waitFor(() =>
    expect(within(list).getByText('Synthetic Changed Item')).toBeVisible(),
  );
  expect(within(list).queryByText(item.name)).toBeNull();
});

it('says that the CSV is saved when the lists cannot be read again', async () => {
  const api = csvApi();
  vi.mocked(api.applyMasterBatch).mockImplementation(async () => {
    vi.mocked(api.bootstrap).mockRejectedValue(new Error('Synthetic busy'));
    return { updated: 1 };
  });
  await applyCsv(api);
  expect(await screen.findByText('1 change saved')).toBeVisible();
  expect(
    await screen.findByText(
      'The changes are saved, but the lists are old. Open the app again. Synthetic busy',
    ),
  ).toBeVisible();
});
