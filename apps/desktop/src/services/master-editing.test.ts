import { beforeEach, expect, it, vi } from 'vitest';
import { invoke, isTauri } from '@tauri-apps/api/core';
import { nativeBillingApi } from './billing-api';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn(), isTauri: vi.fn() }));
beforeEach(() => {
  vi.mocked(isTauri).mockReturnValue(true);
  vi.mocked(invoke).mockReset();
});
it('sends narrow master edit payloads through the native transport unchanged', async () => {
  const party = {
    partyId: 'stable-party',
    name: 'Synthetic name',
    phone: '',
    address: '',
    city: '',
  };
  const item = {
    itemId: 'stable-item',
    name: 'Synthetic Item',
    brand: '',
    packing: '',
    saleRatePaise: '9007199254740993',
  };
  await nativeBillingApi.updateParty(party);
  expect(invoke).toHaveBeenNthCalledWith(1, 'update_party', { input: party });
  await nativeBillingApi.updateItem(item);
  expect(invoke).toHaveBeenNthCalledWith(2, 'update_item', { input: item });
});
it('rejects master edits outside the desktop connection', async () => {
  vi.mocked(isTauri).mockReturnValue(false);
  await expect(
    nativeBillingApi.updateItem({
      itemId: 'i',
      name: 'Synthetic',
      brand: '',
      packing: '',
      saleRatePaise: '1',
    }),
  ).rejects.toThrow('Desktop connection unavailable');
  expect(invoke).not.toHaveBeenCalled();
});
