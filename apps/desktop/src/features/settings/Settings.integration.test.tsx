import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import App from '../../app/App';
import { makeApi } from '../invoice-entry/InvoiceEditor.fixtures';

it('keeps backup recovery and CSV masters reachable from the App without exposing legacy JSON import', async () => {
  window.history.replaceState(null, '', '/');
  const user = userEvent.setup();
  const api = makeApi();
  render(<App api={api} />);
  await screen.findByRole('heading', { name: 'New Sale' });
  await user.click(screen.getByRole('button', { name: 'Show navigation' }));
  await user.click(screen.getByRole('button', { name: 'Old Import Records' }));
  await screen.findByRole('heading', { name: 'Old Import Records' });
  expect(api.legacyArchive).toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Opening receivables' }));
  await screen.findByRole('heading', { name: 'Opening receivables' });
  expect(api.listOpeningReceivables).toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Settings' }));
  expect(screen.getByRole('button', { name: 'Backup Now' })).toBeVisible();
  expect(screen.getByRole('button', { name: 'Choose Backup' })).toBeVisible();
  await user.click(
    screen.getByText('Restore an old encrypted backup (.xlbenc)'),
  );
  expect(
    screen.getByRole('button', { name: /Restore from encrypted file/ }),
  ).toBeVisible();
  await user.click(screen.getByRole('link', { name: 'Data / Excel & CSV' }));
  expect(screen.getByRole('heading', { name: 'Excel / CSV' })).toBeVisible();
  expect(screen.getByLabelText('Import CSV for preview')).toBeVisible();
  expect(
    screen.queryByRole('button', { name: 'Backup Now' }),
  ).not.toBeInTheDocument();
  expect(screen.queryByText(/Import Existing Data/i)).not.toBeInTheDocument();
  expect(api).not.toHaveProperty('selectLegacyBackup');
  expect(api).not.toHaveProperty('previewLegacyImport');
  expect(api).not.toHaveProperty('importLegacy');
});
