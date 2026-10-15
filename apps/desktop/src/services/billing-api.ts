import { invoke, isTauri } from '@tauri-apps/api/core';
import type { BillingApi } from '../../../../packages/contracts';

async function command<T>(
  name: string,
  args?: Record<string, unknown>,
): Promise<T> {
  if (!isTauri())
    throw new Error(
      'Desktop connection unavailable. Open XL Billing in the desktop app. Browser mode cannot access or save your business data.',
    );
  return invoke<T>(name, args);
}
export const nativeBillingApi: BillingApi = {
  bootstrap: () => command('bootstrap'),
  saveBusiness: (input) => command('save_business', { input }),
  createParty: (input) => command('create_party', { input }),
  createItem: (input) => command('create_item', { input }),
  lastRate: (partyId, itemId) => command('last_rate', { partyId, itemId }),
  previewInvoice: (input) => command('preview_invoice', { input }),
  createInvoice: (input) => command('create_invoice', { input }),
  getInvoice: (id) => command('get_invoice', { id }),
  saveDraft: (input) => command('save_draft', { input }),
  clearDraft: () => command('clear_draft'),
  health: () => command('health'),
};
