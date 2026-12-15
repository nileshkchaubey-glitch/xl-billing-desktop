import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { makeApi } from '../invoice-entry/InvoiceEditor.fixtures';
import { LocalBackup } from './LocalBackup';
const manifest = {
  formatVersion: 1,
  schemaVersion: 6,
  createdAt: '2026-10-18T10:00:00Z',
  databaseSha256: 'a'.repeat(64),
  databaseBytes: 12345,
};
const result = { directory: 'C:\\Synthetic\\backup-1', manifest };
const preview = {
  directory: result.directory,
  manifest,
  business: {
    id: 'business',
    name: 'Synthetic Recovery Shop',
    phone: '',
    address: '',
  },
  partyCount: 2,
  invoiceCount: 6,
};
it('shows failed startup protection without opening technical details and clears it after verified status retry', async () => {
  const user = userEvent.setup();
  const failure =
    'Automatic startup backup failed: Cannot open the database file (SQLite extended code 14). Check the local folder and retry.';
  const api = makeApi({
    backupStatus: vi
      .fn()
      .mockResolvedValueOnce({
        destination: 'C:\\Synthetic',
        lastBackup: result,
        automaticStatus: failure,
      })
      .mockResolvedValueOnce({
        destination: 'C:\\Synthetic',
        lastBackup: result,
        automaticStatus:
          'Automatic startup backup verified: C:\\Synthetic\\startup',
      }),
  });
  render(<LocalBackup api={api} />);
  expect(await screen.findByRole('alert')).toHaveTextContent(failure);
  expect(screen.getByText('Last backup saved safely')).toBeVisible();
  await user.click(screen.getByText('Technical Details', { exact: true }));
  await user.click(screen.getByRole('button', { name: 'Check Backup Status' }));
  await waitFor(() =>
    expect(screen.queryByRole('alert')).not.toBeInTheDocument(),
  );
});
it('selects a location on first backup, remembers successful evidence and uses one click next time', async () => {
  const user = userEvent.setup();
  const api = makeApi({
    selectBackupFolder: vi.fn().mockResolvedValue('C:\\Synthetic'),
    createManualBackup: vi.fn().mockResolvedValue(result),
  });
  render(<LocalBackup api={api} />);
  await user.click(screen.getByRole('button', { name: 'Backup Now' }));
  expect(api.selectBackupFolder).toHaveBeenCalledWith('BACKUP_DESTINATION');
  expect(api.createManualBackup).toHaveBeenCalledWith('C:\\Synthetic');
  expect(await screen.findByText('Last backup saved safely')).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Backup Now' }));
  expect(api.selectBackupFolder).toHaveBeenCalledTimes(1);
  expect(api.createManualBackup).toHaveBeenCalledTimes(2);
});
it.each([
  {
    failure: 'disk-full',
    message: 'Synthetic full disk. Free space and retry.',
  },
  {
    failure: 'denied',
    message:
      'Choose a new directory in an existing writable folder; existing profiles and backups are never overwritten',
  },
  {
    failure: 'unavailable',
    message:
      'Backup folder not found: C:\\Synthetic. Choose a folder in Settings → Backup & Restore, then try again.',
  },
])(
  'loads the previous success, preserves it after $failure and retries without losing the location',
  async ({ message }) => {
    const user = userEvent.setup();
    let rejectBackup: (reason: Error) => void = () => undefined;
    const retried = {
      directory: 'C:\\Synthetic\\backup-2',
      manifest: {
        ...manifest,
        createdAt: '2026-10-18T11:00:00Z',
        databaseSha256: 'b'.repeat(64),
      },
    };
    const api = makeApi({
      backupStatus: vi.fn().mockResolvedValue({
        destination: 'C:\\Synthetic',
        lastBackup: result,
        automaticStatus: 'Automatic backup verified',
      }),
      selectBackupFolder: vi.fn().mockResolvedValue(null),
      createManualBackup: vi
        .fn()
        .mockImplementationOnce(
          () => new Promise((_resolve, reject) => (rejectBackup = reject)),
        )
        .mockResolvedValueOnce(retried),
    });
    render(<LocalBackup api={api} />);
    await screen.findByText('Last backup saved safely');
    await user.click(screen.getByRole('button', { name: 'Change Folder' }));
    const create = screen.getByRole('button', { name: 'Backup Now' });
    fireEvent.click(create);
    fireEvent.click(create);
    expect(api.createManualBackup).toHaveBeenCalledTimes(1);
    expect(create).toBeDisabled();
    await act(async () => rejectBackup(new Error(message)));
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(screen.getByText('Last backup saved safely')).toBeVisible();
    expect(screen.getByText(result.directory)).toBeVisible();
    expect(screen.queryByText(retried.directory)).not.toBeInTheDocument();
    expect(create).toBeEnabled();
    expect(api.createManualBackup).toHaveBeenCalledWith('C:\\Synthetic');
    await user.click(create);
    expect(await screen.findByText(retried.directory)).toBeVisible();
    expect(screen.queryByText(result.directory)).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(vi.mocked(api.createManualBackup).mock.calls).toEqual([
      ['C:\\Synthetic'],
      ['C:\\Synthetic'],
    ]);
    expect(api.selectBackupFolder).toHaveBeenCalledExactlyOnceWith(
      'BACKUP_DESTINATION',
    );
  },
);
it('names a missing backup folder and lets the owner choose another one before retrying', async () => {
  const user = userEvent.setup();
  const missing =
    'Backup folder not found: E:\\Pendrive. Choose a folder in Settings → Backup & Restore, then try again.';
  const api = makeApi({
    backupStatus: vi.fn().mockResolvedValue({
      destination: 'E:\\Pendrive',
      lastBackup: result,
      automaticStatus: 'Automatic backup verified',
    }),
    selectBackupFolder: vi.fn().mockResolvedValue('D:\\Backups'),
    createManualBackup: vi
      .fn()
      .mockRejectedValueOnce(missing)
      .mockResolvedValueOnce(result),
  });
  render(<LocalBackup api={api} />);
  await screen.findByText('Last backup saved safely');
  expect(
    screen.queryByRole('button', { name: 'Choose Backup Folder' }),
  ).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Backup Now' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(missing);
  await user.click(
    screen.getByRole('button', { name: 'Choose Backup Folder' }),
  );
  expect(
    await screen.findByText(
      'Folder chosen. Click Backup Now to save a backup.',
    ),
  ).toBeVisible();
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  expect(
    screen.queryByRole('button', { name: 'Choose Backup Folder' }),
  ).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Backup Now' }));
  expect(
    await screen.findByText(
      'Backup saved and checked. Next time, just click Backup Now.',
    ),
  ).toBeVisible();
  expect(vi.mocked(api.createManualBackup).mock.calls).toEqual([
    ['E:\\Pendrive'],
    ['D:\\Backups'],
  ]);
});
it('automatically verifies the chosen backup, requires clear confirmation and switches only after Open Restored Data', async () => {
  const user = userEvent.setup();
  const opened = vi.fn();
  const api = makeApi({
    selectBackupFolder: vi.fn().mockResolvedValue(result.directory),
    previewBackup: vi.fn().mockResolvedValue(preview),
    restoreBackupCopy: vi
      .fn()
      .mockRejectedValueOnce(new Error('Synthetic restore failed'))
      .mockResolvedValue({ ...result, directory: 'C:\\Synthetic\\restored' }),
    openRestoredCopy: vi.fn().mockResolvedValue(undefined),
  });
  render(<LocalBackup api={api} onWorkspaceOpened={opened} />);
  await user.click(screen.getByRole('button', { name: 'Choose Backup' }));
  expect(await screen.findByText('Synthetic Recovery Shop')).toBeVisible();
  expect(screen.getByText('6 invoices · 2 Parties')).toBeVisible();
  const restore = screen.getByRole('button', { name: 'Restore Backup' });
  expect(restore).toBeDisabled();
  await user.click(screen.getByRole('checkbox'));
  await user.click(restore);
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Synthetic restore failed',
  );
  expect(screen.getByRole('checkbox')).toBeChecked();
  await user.click(restore);
  expect(api.restoreBackupCopy).toHaveBeenLastCalledWith(
    result.directory,
    manifest.databaseSha256,
    true,
  );
  const open = await screen.findByRole('button', {
    name: 'Open Restored Data',
  });
  expect(api.openRestoredCopy).not.toHaveBeenCalled();
  expect(opened).not.toHaveBeenCalled();
  await user.click(open);
  expect(api.openRestoredCopy).toHaveBeenCalledWith('C:\\Synthetic\\restored');
  expect(opened).toHaveBeenCalledOnce();
  expect(
    screen.queryByText(/PowerShell|shortcut.*Target|RESTORE TO NEW TEST/),
  ).not.toBeInTheDocument();
});
it('rejects corrupt selection and invalidates a previous confirmation before another preview', async () => {
  const user = userEvent.setup();
  const api = makeApi({
    selectBackupFolder: vi.fn().mockResolvedValue(result.directory),
    previewBackup: vi
      .fn()
      .mockResolvedValueOnce(preview)
      .mockRejectedValueOnce(new Error('Checksum mismatch')),
  });
  render(<LocalBackup api={api} />);
  await user.click(screen.getByRole('button', { name: 'Choose Backup' }));
  await user.click(screen.getByRole('checkbox'));
  await user.click(screen.getByRole('button', { name: 'Choose Backup' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Checksum mismatch',
  );
  expect(
    screen.queryByRole('button', { name: 'Restore Backup' }),
  ).not.toBeInTheDocument();
  expect(api.restoreBackupCopy).not.toHaveBeenCalled();
});
it('serializes backup operations and signals the shell busy guard until verification settles', async () => {
  let finish: (value: typeof result) => void = () => {};
  const onBusy = vi.fn();
  const api = makeApi({
    backupStatus: vi.fn().mockResolvedValue({
      destination: 'C:\\Synthetic',
      lastBackup: null,
      automaticStatus: '',
    }),
    createManualBackup: vi.fn().mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    ),
  });
  render(<LocalBackup api={api} onBusy={onBusy} />);
  await waitFor(() => expect(screen.getByText('C:\\Synthetic')).toBeVisible());
  const create = screen.getByRole('button', { name: 'Backup Now' });
  fireEvent.click(create);
  fireEvent.click(create);
  expect(api.createManualBackup).toHaveBeenCalledTimes(1);
  expect(create).toBeDisabled();
  expect(onBusy).toHaveBeenLastCalledWith(true);
  await act(async () => finish(result));
  expect(onBusy).toHaveBeenLastCalledWith(false);
  expect(create).toBeEnabled();
});
it('keeps the current workspace visible when activation fails', async () => {
  const user = userEvent.setup();
  const opened = vi.fn();
  const api = makeApi({
    selectBackupFolder: vi.fn().mockResolvedValue(result.directory),
    previewBackup: vi.fn().mockResolvedValue(preview),
    restoreBackupCopy: vi.fn().mockResolvedValue(result),
    openRestoredCopy: vi
      .fn()
      .mockRejectedValue(new Error('Workspace selection cannot be saved')),
  });
  render(<LocalBackup api={api} onWorkspaceOpened={opened} />);
  await user.click(screen.getByRole('button', { name: 'Choose Backup' }));
  await user.click(screen.getByRole('checkbox'));
  await user.click(screen.getByRole('button', { name: 'Restore Backup' }));
  await user.click(
    await screen.findByRole('button', { name: 'Open Restored Data' }),
  );
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Workspace selection cannot be saved',
  );
  expect(opened).not.toHaveBeenCalled();
  expect(
    screen.getByRole('button', { name: 'Open Restored Data' }),
  ).toBeEnabled();
});
