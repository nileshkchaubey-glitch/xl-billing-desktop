import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { makeApi } from '../invoice-entry/InvoiceEditor.fixtures';
import { LocalBackup } from './LocalBackup';

it('requires validation and explicit isolated-profile confirmation, preserving fields on restore failure', async () => {
  const user = userEvent.setup();
  const manifest = {
    formatVersion: 1,
    schemaVersion: 2,
    createdAt: '2026-10-16',
    databaseSha256: 'synthetic-checksum',
    databaseBytes: 123,
  };
  const restoreBackup = vi
    .fn()
    .mockRejectedValueOnce(new Error('Synthetic restore failure'))
    .mockResolvedValueOnce({
      directory: 'C:\\synthetic-restored',
      sourceManifest: manifest,
      manifest: {
        ...manifest,
        schemaVersion: 3,
        databaseSha256: 'upgraded-checksum',
      },
    });
  const api = makeApi({
    validateBackup: vi.fn().mockResolvedValue(manifest),
    restoreBackup,
  });
  render(<LocalBackup api={api} />);
  const button = screen.getByRole('button', {
    name: 'Restore to new test profile',
  });
  expect(button).toBeDisabled();
  fireEvent.change(screen.getByLabelText('Existing backup directory'), {
    target: { value: 'C:\\synthetic-backup' },
  });
  await user.click(screen.getByRole('button', { name: 'Validate backup' }));
  expect(await screen.findByRole('status')).toHaveTextContent(
    'Backup checksum, SQLite integrity, and foreign keys verified.',
  );
  await user.click(screen.getByLabelText('Use exact restore path (advanced)'));
  fireEvent.change(screen.getByLabelText(/New restore profile directory/), {
    target: { value: 'C:\\synthetic-restored' },
  });
  expect(button).toBeDisabled();
  fireEvent.change(screen.getByLabelText(/Restore confirmation/), {
    target: { value: 'RESTORE TO NEW TEST PROFILE' },
  });
  await user.click(button);
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Synthetic restore failure',
  );
  expect(screen.getByLabelText(/Restore confirmation/)).toHaveValue(
    'RESTORE TO NEW TEST PROFILE',
  );
  await user.click(button);
  expect(
    await screen.findByRole('complementary', {
      name: 'Open restored test profile',
    }),
  ).toHaveTextContent('--synthetic-profile "C:\\synthetic-restored"');
  expect(restoreBackup).toHaveBeenCalledTimes(2);
  expect(screen.getByRole('status')).toHaveTextContent(
    'Source schema 2; restored schema 3. The original backup and active workspace are unchanged.',
  );
});

it('explains the safe new-folder backup workflow before restore', () => {
  render(<LocalBackup api={makeApi()} />);
  expect(screen.getByText('Step 1 — Create a backup')).toBeInTheDocument();
  expect(screen.getByText('Step 2 — Check a backup')).toBeInTheDocument();
  expect(
    screen.getByText(/Step 3 — Restore into another test profile/),
  ).toBeInTheDocument();
  expect(screen.getByText(/Creating or checking a backup/)).toBeInTheDocument();
  expect(
    screen.getByText(/never overwrites the active billing profile/),
  ).toBeInTheDocument();
});

const checkedManifest = {
  formatVersion: 1,
  schemaVersion: 3,
  createdAt: '2026-10-17T10:30:00Z',
  databaseSha256: 'a'.repeat(64),
  databaseBytes: 123,
};

it('browses an existing parent, creates and automatically displays a verified unique backup', async () => {
  const user = userEvent.setup();
  const api = makeApi({
    selectBackupFolder: vi.fn().mockResolvedValue('C:\\Synthetic'),
    createBackupIn: vi.fn().mockResolvedValue({
      directory: 'C:\\Synthetic\\XL-Billing-Backup-unique',
      manifest: checkedManifest,
    }),
  });
  render(<LocalBackup api={api} />);
  await user.click(
    screen.getByRole('button', { name: 'Browse for backup destination' }),
  );
  expect(api.selectBackupFolder).toHaveBeenCalledWith('BACKUP_DESTINATION');
  expect(screen.getByLabelText(/^Backup destination folder/)).toHaveValue(
    'C:\\Synthetic',
  );
  await user.click(
    screen.getByRole('button', { name: 'Create verified backup' }),
  );
  expect(await screen.findByRole('status')).toHaveTextContent(
    'Backup created and verified: C:\\Synthetic\\XL-Billing-Backup-unique',
  );
  expect(api.createBackupIn).toHaveBeenCalledWith('C:\\Synthetic');
  expect(api.createBackup).not.toHaveBeenCalled();
  expect(screen.getByLabelText('Existing backup directory')).toHaveValue(
    'C:\\Synthetic\\XL-Billing-Backup-unique',
  );
  expect(screen.getByText('Verification passed')).toBeVisible();
  expect(screen.getByText(/2026-10-17T10:30:00Z/)).toBeVisible();
});

it('preserves selected paths and verification when a keyboard-opened folder picker is cancelled', async () => {
  const user = userEvent.setup();
  const api = makeApi({
    validateBackup: vi.fn().mockResolvedValue(checkedManifest),
    selectBackupFolder: vi.fn().mockResolvedValue(null),
  });
  render(<LocalBackup api={api} />);
  await user.type(
    screen.getByLabelText('Existing backup directory'),
    'C:\\SyntheticBackup',
  );
  await user.click(screen.getByRole('button', { name: 'Validate backup' }));
  await screen.findByText('Verification passed');
  await user.type(
    screen.getByLabelText(/^Restore destination folder/),
    'C:\\Synthetic',
  );
  await user.type(
    screen.getByLabelText(/^Restore confirmation/),
    'RESTORE TO NEW TEST PROFILE',
  );
  const browse = screen.getByRole('button', {
    name: 'Browse for existing backup',
  });
  browse.focus();
  await user.keyboard('{Enter}');
  expect(api.selectBackupFolder).toHaveBeenCalledWith('EXISTING_BACKUP');
  expect(screen.getByLabelText('Existing backup directory')).toHaveValue(
    'C:\\SyntheticBackup',
  );
  expect(screen.getByLabelText(/^Restore confirmation/)).toHaveValue(
    'RESTORE TO NEW TEST PROFILE',
  );
  expect(screen.getByText('Verification passed')).toBeVisible();
  expect(
    screen.getByRole('button', { name: 'Restore to new test profile' }),
  ).toBeEnabled();
});

it('revokes prior verification after a failed recheck or a different backup selection', async () => {
  const user = userEvent.setup();
  const validateBackup = vi
    .fn()
    .mockResolvedValueOnce(checkedManifest)
    .mockRejectedValueOnce(new Error('Backup checksum or size mismatch'));
  const api = makeApi({
    validateBackup,
    selectBackupFolder: vi.fn().mockResolvedValue('C:\\AnotherBackup'),
  });
  render(<LocalBackup api={api} />);
  await user.type(
    screen.getByLabelText('Existing backup directory'),
    'C:\\SyntheticBackup',
  );
  await user.click(screen.getByRole('button', { name: 'Validate backup' }));
  await screen.findByText('Verification passed');
  await user.click(screen.getByRole('button', { name: 'Validate backup' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('checksum');
  expect(screen.queryByText('Verification passed')).not.toBeInTheDocument();
  expect(
    screen.getByRole('button', { name: 'Restore to new test profile' }),
  ).toBeDisabled();
  await user.click(
    screen.getByRole('button', { name: 'Browse for existing backup' }),
  );
  expect(screen.getByLabelText('Existing backup directory')).toHaveValue(
    'C:\\AnotherBackup',
  );
  expect(
    screen.getByRole('button', { name: 'Restore to new test profile' }),
  ).toBeDisabled();
});

it('locks navigation while creating, reports disk failure and permits retry without losing destination', async () => {
  const user = userEvent.setup();
  let reject: (cause: Error) => void = () => {};
  const createBackupIn = vi
    .fn()
    .mockImplementationOnce(
      () =>
        new Promise((_resolve, rejectPromise) => {
          reject = rejectPromise;
        }),
    )
    .mockResolvedValueOnce({
      directory: 'C:\\Synthetic\\backup',
      manifest: checkedManifest,
    });
  const onBusy = vi.fn();
  render(<LocalBackup api={makeApi({ createBackupIn })} onBusy={onBusy} />);
  await user.type(
    screen.getByLabelText(/^Backup destination folder/),
    'C:\\Synthetic',
  );
  const create = screen.getByRole('button', { name: 'Create verified backup' });
  await user.dblClick(create);
  expect(createBackupIn).toHaveBeenCalledTimes(1);
  expect(create).toBeDisabled();
  expect(onBusy).toHaveBeenLastCalledWith(true);
  expect(screen.getByRole('status')).toHaveTextContent(
    'Creating and verifying',
  );
  reject(new Error('Cannot flush the backup database to disk'));
  expect(await screen.findByRole('alert')).toHaveTextContent('Cannot flush');
  expect(onBusy).toHaveBeenLastCalledWith(false);
  expect(screen.getByLabelText(/^Backup destination folder/)).toHaveValue(
    'C:\\Synthetic',
  );
  expect(screen.queryByText('Verification passed')).not.toBeInTheDocument();
  await user.click(create);
  await screen.findByText('Verification passed');
});

it('requires explicit confirmation for parent-folder restore and shows copy-only opening instructions', async () => {
  const user = userEvent.setup();
  const restoreBackupIn = vi.fn().mockResolvedValue({
    directory: 'C:\\Synthetic\\XL-Billing-Restored-Test-unique',
    manifest: checkedManifest,
    executablePath: 'C:\\XL Billing\\xl-billing-desktop.exe',
  });
  const api = makeApi({
    validateBackup: vi.fn().mockResolvedValue(checkedManifest),
    restoreBackupIn,
    selectBackupFolder: vi.fn().mockResolvedValue('C:\\Synthetic'),
  });
  render(<LocalBackup api={api} />);
  await user.type(
    screen.getByLabelText('Existing backup directory'),
    'C:\\SyntheticBackup',
  );
  await user.click(screen.getByRole('button', { name: 'Validate backup' }));
  await user.click(
    screen.getByRole('button', { name: 'Browse for restore destination' }),
  );
  expect(api.selectBackupFolder).toHaveBeenCalledWith('RESTORE_DESTINATION');
  const restore = screen.getByRole('button', {
    name: 'Restore to new test profile',
  });
  expect(restore).toBeDisabled();
  await user.type(
    screen.getByLabelText(/^Restore confirmation/),
    'RESTORE TO NEW TEST PROFILE',
  );
  await user.click(restore);
  const instructions = await screen.findByRole('complementary', {
    name: 'Open restored test profile',
  });
  expect(instructions).toHaveTextContent(
    'C:\\XL Billing\\xl-billing-desktop.exe',
  );
  expect(instructions).toHaveTextContent(
    '--synthetic-profile "C:\\Synthetic\\XL-Billing-Restored-Test-unique"',
  );
  expect(instructions).toHaveTextContent('do not run any commands');
  expect(restoreBackupIn).toHaveBeenCalledWith(
    'C:\\SyntheticBackup',
    'C:\\Synthetic',
    'RESTORE TO NEW TEST PROFILE',
  );
  expect(api.restoreBackup).not.toHaveBeenCalled();
  expect(screen.getByLabelText(/^Restore confirmation/)).toHaveValue('');
});

it('handles a folder-dialog failure and keeps manual destination entry available', async () => {
  const user = userEvent.setup();
  const api = makeApi({
    selectBackupFolder: vi
      .fn()
      .mockRejectedValue(new Error('Folder selection was interrupted')),
  });
  render(<LocalBackup api={api} />);
  await user.type(
    screen.getByLabelText(/^Backup destination folder/),
    'C:\\Synthetic',
  );
  await user.click(
    screen.getByRole('button', { name: 'Browse for backup destination' }),
  );
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Folder selection was interrupted',
  );
  expect(screen.getByLabelText(/^Backup destination folder/)).toHaveValue(
    'C:\\Synthetic',
  );
  expect(
    screen.getByRole('button', { name: 'Create verified backup' }),
  ).toBeEnabled();
  expect(api.createBackupIn).not.toHaveBeenCalled();
});

it('uses the returned imported-profile argument without claiming recovered business data is synthetic', async () => {
  const user = userEvent.setup();
  const api = makeApi({
    validateBackup: vi.fn().mockResolvedValue(checkedManifest),
    restoreBackupIn: vi.fn().mockResolvedValue({
      directory: 'C:\\Synthetic\\Imported-Recovery',
      manifest: checkedManifest,
      profileArgument: '--imported-profile',
      executablePath: 'C:\\XL Billing\\xl-billing-desktop.exe',
    }),
  });
  render(<LocalBackup api={api} />);
  fireEvent.change(screen.getByLabelText('Existing backup directory'), {
    target: { value: 'C:\\Synthetic\\Imported-Backup' },
  });
  await user.click(screen.getByRole('button', { name: 'Validate backup' }));
  await screen.findByText('Verification passed');
  fireEvent.change(screen.getByLabelText(/^Restore destination folder/), {
    target: { value: 'C:\\Synthetic' },
  });
  fireEvent.change(screen.getByLabelText(/^Restore confirmation/), {
    target: { value: 'RESTORE TO NEW TEST PROFILE' },
  });
  await user.click(
    screen.getByRole('button', { name: 'Restore to new test profile' }),
  );
  const instructions = await screen.findByRole('complementary', {
    name: 'Open restored test profile',
  });
  expect(instructions).toHaveTextContent(
    '"C:\\XL Billing\\xl-billing-desktop.exe" --imported-profile "C:\\Synthetic\\Imported-Recovery"',
  );
  expect(instructions).toHaveTextContent('retains imported-profile provenance');
  expect(instructions).toHaveTextContent(
    'business records remains business data',
  );
  expect(instructions).not.toHaveTextContent('--synthetic-profile');
  expect(
    screen.queryByText(/new, isolated synthetic test profile/),
  ).not.toBeInTheDocument();
});
