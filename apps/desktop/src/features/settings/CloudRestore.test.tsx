import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import type {
  BackupPreview,
  CloudRestoreCandidate,
} from '../../../../../packages/contracts';
import App from '../../app/App';
import { makeApi } from '../invoice-entry/InvoiceEditor.fixtures';
import { CloudRestoreEntry } from './CloudRestore';

const date = '2026-11-21T01:02:03Z';
const remote = 'C:\\OneDrive\\XL Billing Backups\\source';
const local =
  'C:\\Users\\Synthetic\\AppData\\Roaming\\XL Billing\\restored-workspaces\\copy';
const manifest = {
  formatVersion: 1,
  schemaVersion: 11,
  createdAt: date,
  databaseSha256: 'a'.repeat(64),
  databaseBytes: 700,
};
const record: BackupPreview = {
  directory: remote,
  manifest,
  business: {
    id: 'synthetic',
    name: 'Synthetic आशा ગુજરાતી',
    address: '',
    phone: '',
  },
  partyCount: 3,
  invoiceCount: 2,
};
const complete: CloudRestoreCandidate = {
  name: 'ready-backup',
  directory: remote,
  accountLabel: 'Personal · fixture',
  createdAt: date,
  databaseBytes: 700,
  state: 'ready',
};
const partial: CloudRestoreCandidate = {
  ...complete,
  directory: remote + '-partial',
  name: 'pending-backup',
  state: 'stillSyncing',
  databaseBytes: null,
};

it('shows partial backups and verifies, creates and opens a copy as separate actions', async () => {
  const user = userEvent.setup();
  const opened = vi.fn();
  const openRestoredCopy = vi
    .fn()
    .mockRejectedValueOnce(new Error('Safety snapshot failed.'))
    .mockResolvedValueOnce(undefined);
  const api = makeApi({
    cloudRestoreList: vi
      .fn()
      .mockResolvedValue({ signedIn: true, candidates: [partial, complete] }),
    cloudRestorePreview: vi.fn().mockResolvedValue(record),
    cloudRestoreCopy: vi.fn().mockResolvedValue({ directory: local, manifest }),
    openRestoredCopy,
  });
  render(
    <CloudRestoreEntry api={api} onBusy={vi.fn()} onWorkspaceOpened={opened} />,
  );
  await user.click(
    screen.getByRole('button', { name: 'Restore from OneDrive' }),
  );
  const dialog = await screen.findByRole('dialog', {
    name: 'Restore from OneDrive',
  });
  const scope = within(dialog);
  expect(await scope.findByText('Still syncing')).toBeVisible();
  expect(
    scope.getByRole('button', { name: 'Preview backup pending-backup' }),
  ).toBeDisabled();
  expect(api.cloudRestorePreview).not.toHaveBeenCalled();
  await user.click(
    scope.getByRole('button', { name: 'Preview backup ready-backup' }),
  );
  expect(
    await scope.findByRole('heading', { name: 'Verify this backup' }),
  ).toHaveFocus();
  expect(scope.getByText('Synthetic आशा ગુજરાતી')).toBeVisible();
  const restore = scope.getByRole('button', { name: 'Restore copy' });
  expect(restore).toBeDisabled();
  await user.click(
    scope.getByRole('checkbox', { name: /separate restored copy/ }),
  );
  await user.click(restore);
  expect(
    await scope.findByRole('heading', { name: 'Backup restored and verified' }),
  ).toHaveFocus();
  expect(api.cloudRestoreCopy).toHaveBeenCalledExactlyOnceWith(
    remote,
    manifest.databaseSha256,
    true,
  );
  expect(openRestoredCopy).not.toHaveBeenCalled();
  const open = scope.getByRole('button', {
    name: 'Open verified restored data',
  });
  expect(open).toBeDisabled();
  await user.click(scope.getByRole('checkbox', { name: /confirm switching/ }));
  await user.click(open);
  expect(await scope.findByRole('alert')).toHaveTextContent(
    'Safety snapshot failed.',
  );
  expect(opened).not.toHaveBeenCalled();
  await user.click(open);
  expect(opened).toHaveBeenCalledOnce();
  expect(openRestoredCopy).toHaveBeenLastCalledWith(local);
});

it('cancels an online-only download and discards a late preview result', async () => {
  const user = userEvent.setup();
  let finish!: (preview: BackupPreview) => void;
  const cloudRestorePreview = vi.fn<
    (directory: string, id: string) => Promise<BackupPreview>
  >(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const api = makeApi({
    cloudRestoreList: vi
      .fn()
      .mockResolvedValue({
        signedIn: true,
        candidates: [{ ...complete, state: 'onlineOnly' }],
      }),
    cloudRestorePreview,
  });
  render(<CloudRestoreEntry api={api} onBusy={vi.fn()} />);
  await user.click(
    screen.getByRole('button', { name: 'Restore from OneDrive' }),
  );
  await user.click(
    await screen.findByRole('button', { name: 'Preview backup ready-backup' }),
  );
  expect(screen.getByRole('status')).toHaveTextContent(
    'Downloading from OneDrive…',
  );
  await user.click(screen.getByRole('button', { name: 'Cancel download' }));
  expect(api.cloudRestoreCancel).toHaveBeenCalledExactlyOnceWith(
    cloudRestorePreview.mock.calls[0][1],
  );
  await act(async () => finish(record));
  expect(
    screen.queryByRole('heading', { name: 'Verify this backup' }),
  ).toBeNull();
  expect(api.cloudRestoreCopy).not.toHaveBeenCalled();
});

it('offers OneDrive and encrypted-file recovery before business setup', async () => {
  const user = userEvent.setup();
  const api = makeApi({
    bootstrap: vi
      .fn()
      .mockResolvedValue({
        business: null,
        parties: [],
        items: [],
        invoices: [],
      }),
  });
  render(<App api={api} />);
  expect(
    await screen.findByRole('heading', { name: 'Set up your business' }),
  ).toBeVisible();
  expect(
    screen.getByRole('button', { name: /restore from encrypted file/i }),
  ).toBeVisible();
  await user.click(
    screen.getByRole('button', { name: 'Restore from OneDrive' }),
  );
  expect(
    await screen.findByText(/OneDrive is not signed in on this PC/),
  ).toBeVisible();
});
