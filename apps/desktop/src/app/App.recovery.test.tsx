import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { makeApi } from '../features/invoice-entry/InvoiceEditor.fixtures';
import App from './App';

vi.mock('../lib/build-features', () => ({ MANUAL_DRIVE_BACKUP_ENABLED: true }));

it('offers encrypted recovery before creating a business and cancels without saving business data', async () => {
  const api = makeApi({
    bootstrap: vi.fn().mockResolvedValue({
      business: null,
      parties: [],
      items: [],
      invoices: [],
      draft: null,
    }),
  });
  render(<App api={api} />);
  await screen.findByRole('heading', { name: 'Set up your business' });
  await userEvent.click(
    screen.getByRole('button', { name: 'Restore from encrypted file…' }),
  );
  expect(api.selectEncryptedBackup).toHaveBeenCalledOnce();
  expect(api.saveBusiness).not.toHaveBeenCalled();
  expect(api.restoreEncryptedBackup).not.toHaveBeenCalled();
});
