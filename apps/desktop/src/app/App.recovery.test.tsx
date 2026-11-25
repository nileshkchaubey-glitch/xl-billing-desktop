import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { makeApi } from '../features/invoice-entry/InvoiceEditor.fixtures';
import App from './App';

it('offers encrypted recovery without legacy JSON import before creating a business and cancels without saving business data', async () => {
  let cancelPicker!: (path: null) => void;
  const api = makeApi({
    selectEncryptedBackup: vi.fn().mockImplementation(
      () =>
        new Promise<null>((resolve) => {
          cancelPicker = resolve;
        }),
    ),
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
  expect(screen.queryByText(/Import Existing Data/i)).not.toBeInTheDocument();
  await userEvent.click(
    screen.getByRole('button', { name: 'Restore from encrypted file…' }),
  );
  expect(api.selectEncryptedBackup).toHaveBeenCalledOnce();
  expect(
    screen.getByRole('button', { name: 'Save business & start' }),
  ).toBeDisabled();
  expect(
    screen.getByRole('button', { name: 'Restore from encrypted file…' }),
  ).toBeDisabled();
  await act(async () => cancelPicker(null));
  await waitFor(() =>
    expect(
      screen.getByRole('button', { name: 'Restore from encrypted file…' }),
    ).toBeEnabled(),
  );
  expect(screen.getByRole('textbox', { name: 'Business name' })).toBeEnabled();
  expect(api.saveBusiness).not.toHaveBeenCalled();
  expect(api.restoreEncryptedBackup).not.toHaveBeenCalled();
  expect(api).not.toHaveProperty('selectLegacyBackup');
  expect(api).not.toHaveProperty('previewLegacyImport');
  expect(api).not.toHaveProperty('importLegacy');
});

it('keeps archive, receivables, CSV masters and backup recovery accessible without legacy JSON import', async () => {
  const user = userEvent.setup();
  const api = makeApi();
  render(<App api={api} />);
  await screen.findByRole('heading', { name: 'New Sale' });
  expect(screen.queryByText(/Import Existing Data/i)).not.toBeInTheDocument();

  await user.click(screen.getByRole('button', { name: 'Show navigation' }));
  await user.click(screen.getByRole('button', { name: 'Old Import Records' }));
  expect(
    await screen.findByRole('heading', { name: 'Old Import Records' }),
  ).toBeVisible();
  expect(api.legacyArchive).toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Opening receivables' }));
  expect(
    await screen.findByRole('heading', { name: 'Opening receivables' }),
  ).toBeVisible();
  expect(api.listOpeningReceivables).toHaveBeenCalled();

  await user.click(screen.getByRole('button', { name: 'Settings' }));
  const backup = screen.getByRole('region', { name: 'Backup & Restore' });
  expect(
    within(backup).getByRole('button', { name: 'Backup Now' }),
  ).toBeVisible();
  expect(
    within(backup).getByRole('button', { name: 'Choose Backup' }),
  ).toBeVisible();
  await user.click(
    screen.getByText('Restore an old encrypted backup (.xlbenc)'),
  );
  expect(
    screen.getByRole('button', { name: 'Restore from encrypted file…' }),
  ).toBeVisible();
  await user.click(screen.getByRole('link', { name: 'Data / Excel & CSV' }));
  expect(screen.getByRole('heading', { name: 'Excel / CSV' })).toBeVisible();
  expect(screen.getByLabelText('Import CSV for preview')).toBeInTheDocument();
  expect(screen.queryByText(/Import Existing Data/i)).not.toBeInTheDocument();
  expect(api).not.toHaveProperty('selectLegacyBackup');
  expect(api).not.toHaveProperty('previewLegacyImport');
  expect(api).not.toHaveProperty('importLegacy');
});
