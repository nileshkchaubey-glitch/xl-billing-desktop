import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import type {
  BillingApi,
  GoogleDriveBackupResult,
} from '../../../../../packages/contracts';
import { makeApi } from '../invoice-entry/InvoiceEditor.fixtures';
import { Settings } from './Settings';

beforeEach(() => window.history.replaceState(null, '', '/'));

vi.mock('../../lib/build-features', () => ({
  MANUAL_DRIVE_BACKUP_ENABLED: true,
}));

const disconnected = {
  connected: false,
  email: null,
  name: null,
  scope: 'https://www.googleapis.com/auth/drive.file',
  onlineVerified: false,
  clientConfigured: true,
};
const connected = {
  ...disconnected,
  connected: true,
  email: 'synthetic-customer@example.org',
  name: 'Synthetic Customer',
};

function renderSettings(api: BillingApi) {
  render(
    <Settings
      api={api}
      business={{
        id: 'synthetic-business',
        name: 'Synthetic Shop',
        address: '',
        phone: '',
      }}
      onBusiness={vi.fn()}
    />,
  );
}

it('mounts opt-in Drive navigation, refreshes the chosen identity and clears approval on disconnect', async () => {
  const user = userEvent.setup();
  let status = disconnected as typeof disconnected | typeof connected;
  const api = makeApi({
    googleDriveStatus: vi.fn().mockImplementation(async () => status),
    googleDriveConnect: vi.fn().mockImplementation(async () => {
      status = connected;
      return connected;
    }),
    googleDriveDisconnect: vi.fn().mockImplementation(async () => {
      status = disconnected;
      return { locallyRemoved: true, remoteRevoked: true };
    }),
  });
  renderSettings(api);
  const local = screen.getByRole('region', { name: 'Backup & Restore' });
  const link = screen.getByRole('link', { name: 'Google Drive' });
  await user.click(link);
  expect(link).toHaveAttribute('href', '#settings-manual-drive');
  expect(link).toHaveAttribute('aria-current', 'location');
  const drive = screen.getByRole('region', { name: 'Backup to Drive' });
  expect(
    within(drive).getByText(/Connect your own Google account/),
  ).toBeVisible();
  await screen.findByText('Ready to connect.');
  expect(api.googleDriveConnect).not.toHaveBeenCalled();
  expect(api.googleDriveCheck).not.toHaveBeenCalled();
  expect(api.googleDriveBackup).not.toHaveBeenCalled();
  await user.click(
    screen.getByRole('button', { name: 'Connect Google Drive' }),
  );
  expect(api.googleDriveConnect).toHaveBeenCalledWith('', '');
  const backup = screen.getByRole('region', {
    name: 'Encrypted Google Drive backup',
  });
  expect(
    await within(backup).findByText(`Account: ${connected.email}`),
  ).toBeVisible();
  expect(screen.getByText(connected.name)).toBeVisible();
  expect(api.googleDriveBackup).not.toHaveBeenCalled();
  await user.type(
    screen.getByLabelText(/Recovery passphrase \(14 characters/),
    'Synthetic recovery words 2026',
  );
  await user.type(
    screen.getByLabelText('Confirm recovery passphrase'),
    'Synthetic recovery words 2026',
  );
  await user.click(
    screen.getByRole('checkbox', {
      name: /safely recorded the recovery passphrase/,
    }),
  );
  expect(
    screen.getByRole('button', { name: 'Backup to Google Drive' }),
  ).toBeEnabled();
  await user.click(
    screen.getByRole('checkbox', { name: /Disconnect this Google account/ }),
  );
  await user.click(screen.getByRole('button', { name: 'Disconnect Google' }));
  await screen.findByText('Connect account first');
  expect(
    screen.queryByLabelText('Confirm recovery passphrase'),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByText(`Account: ${connected.email}`),
  ).not.toBeInTheDocument();
  expect(api.googleDriveBackup).not.toHaveBeenCalled();
  expect(local).toBeInTheDocument();
  expect(local).not.toBeVisible();
});

it('fails safely when opt-in UI is paired with native commands that are unavailable', async () => {
  const api = makeApi({
    googleDriveStatus: vi
      .fn()
      .mockRejectedValue(new Error('Command google_drive_status not found')),
  });
  renderSettings(api);
  await userEvent
    .setup()
    .click(screen.getByRole('link', { name: 'Google Drive' }));
  await waitFor(() => expect(screen.getAllByRole('alert')).toHaveLength(2));
  expect(screen.getAllByRole('alert')[0]).toHaveTextContent('not found');
  expect(screen.getByText('Connect account first')).toBeVisible();
  expect(
    screen.queryByRole('button', { name: 'Backup to Google Drive' }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByText('Encrypted Google Drive backup verified'),
  ).not.toBeInTheDocument();
  expect(api.googleDriveConnect).not.toHaveBeenCalled();
  expect(api.googleDriveBackup).not.toHaveBeenCalled();
  await userEvent
    .setup()
    .click(screen.getByRole('link', { name: 'Backup & Restore' }));
  expect(
    screen.getByRole('region', { name: 'Backup & Restore' }),
  ).toBeVisible();
});

it('preserves the disconnected state and existing Settings after browser consent fails', async () => {
  const user = userEvent.setup();
  const api = makeApi({
    googleDriveStatus: vi.fn().mockResolvedValue(disconnected),
    googleDriveConnect: vi
      .fn()
      .mockRejectedValue(new Error('Google consent was cancelled')),
  });
  renderSettings(api);
  await user.click(screen.getByRole('link', { name: 'Google Drive' }));
  await screen.findByText('Ready to connect.');
  await user.click(
    screen.getByRole('button', { name: 'Connect Google Drive' }),
  );
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'consent was cancelled',
  );
  expect(screen.getByText('Not connected')).toBeVisible();
  expect(screen.getByText('Connect account first')).toBeVisible();
  expect(
    screen.queryByLabelText('Confirm recovery passphrase'),
  ).not.toBeInTheDocument();
  expect(api.googleDriveBackup).not.toHaveBeenCalled();
});

it('keeps upload words and approval intact while navigating between Drive and restore groups', async () => {
  const user = userEvent.setup();
  const api = makeApi({
    googleDriveStatus: vi.fn().mockResolvedValue(connected),
  });
  renderSettings(api);
  await user.click(screen.getByRole('link', { name: 'Google Drive' }));
  await screen.findByText('Account connected locally');
  const words = screen.getByLabelText('Confirm recovery passphrase');
  await user.type(
    screen.getByLabelText(/Recovery passphrase \(14 characters/),
    'Synthetic recovery phrase 2026',
  );
  await user.type(words, 'Synthetic recovery phrase 2026');
  const consent = screen.getByRole('checkbox', {
    name: /safely recorded the recovery passphrase/,
  });
  await user.click(consent);
  const restore = screen.getByRole('link', { name: 'Backup & Restore' });
  restore.focus();
  await user.keyboard('{Enter}');
  expect(restore).toHaveAttribute('aria-current', 'location');
  expect(
    screen.getByRole('button', { name: 'Restore from encrypted file…' }),
  ).toBeVisible();
  await user.click(screen.getByRole('link', { name: 'Google Drive' }));
  expect(screen.getByLabelText('Confirm recovery passphrase')).toBe(words);
  expect(words).toHaveValue('Synthetic recovery phrase 2026');
  expect(consent).toBeChecked();
  expect(api.googleDriveBackup).not.toHaveBeenCalled();
  expect(api.restoreEncryptedBackup).not.toHaveBeenCalled();
  expect(api.selectEncryptedBackup).not.toHaveBeenCalled();
});

it('keeps upload mounted and blocks disconnect and category switching until upload settles', async () => {
  const user = userEvent.setup();
  let finish!: (value: GoogleDriveBackupResult) => void;
  const api = makeApi({
    googleDriveStatus: vi.fn().mockResolvedValue(connected),
    googleDriveBackup: vi.fn().mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    ),
  });
  renderSettings(api);
  await user.click(screen.getByRole('link', { name: 'Google Drive' }));
  await screen.findByText('Account connected locally');
  await user.type(
    screen.getByLabelText(/Recovery passphrase \(14 characters/),
    'Synthetic recovery 2026',
  );
  await user.type(
    screen.getByLabelText('Confirm recovery passphrase'),
    'Synthetic recovery 2026',
  );
  await user.click(screen.getByRole('checkbox', { name: /safely recorded/ }));
  await user.click(
    screen.getByRole('checkbox', { name: /Disconnect this Google account/ }),
  );
  await user.click(
    screen.getByRole('button', { name: 'Backup to Google Drive' }),
  );
  expect(
    screen.getByRole('button', { name: 'Disconnect Google' }),
  ).toBeDisabled();
  await user.click(screen.getByRole('link', { name: 'Backup & Restore' }));
  expect(screen.getByRole('link', { name: 'Google Drive' })).toHaveAttribute(
    'aria-current',
    'location',
  );
  expect(api.googleDriveDisconnect).not.toHaveBeenCalled();
  await act(async () =>
    finish({
      fileId: 'synthetic-file',
      encryptedBytes: 12345,
      databaseSha256: 'b'.repeat(64),
      verified: true,
      googleAccount: connected.email,
      fileName: 'synthetic.xlbenc',
      ciphertextSha256: 'a'.repeat(64),
    }),
  );
  expect(
    await screen.findByText('Encrypted Google Drive backup verified'),
  ).toBeVisible();
  await user.click(screen.getByRole('link', { name: 'Backup & Restore' }));
  expect(screen.getByRole('button', { name: 'Backup Now' })).toBeVisible();
});

it('checks the reconnected account online only after explicit Check Connection', async () => {
  const user = userEvent.setup();
  let status = disconnected as typeof disconnected | typeof connected;
  const api = makeApi({
    googleDriveStatus: vi.fn().mockImplementation(async () => status),
    googleDriveConnect: vi.fn().mockImplementation(async () => {
      status = connected;
      return connected;
    }),
    googleDriveCheck: vi
      .fn()
      .mockResolvedValue({ ...connected, onlineVerified: true }),
  });
  renderSettings(api);
  await user.click(screen.getByRole('link', { name: 'Google Drive' }));
  await screen.findByText('Ready to connect.');
  await user.click(
    screen.getByRole('button', { name: 'Connect Google Drive' }),
  );
  await screen.findByText('Connected locally');
  expect(api.googleDriveCheck).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Check Connection' }));
  expect(await screen.findByText('Connection verified online')).toBeVisible();
  expect(api.googleDriveCheck).toHaveBeenCalledOnce();
  expect(api.googleDriveBackup).not.toHaveBeenCalled();
});
