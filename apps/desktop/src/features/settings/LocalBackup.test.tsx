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
  await screen.findByText(
    'Backup checksum, SQLite integrity, and foreign keys verified.',
  );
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
  expect(await screen.findByRole('status')).toHaveTextContent(
    '--synthetic-profile "C:\\synthetic-restored"',
  );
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
