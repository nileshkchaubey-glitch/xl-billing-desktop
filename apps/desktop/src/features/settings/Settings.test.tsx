import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import type { BackupResult, Health } from '../../../../../packages/contracts';
import { makeApi } from '../invoice-entry/InvoiceEditor.fixtures';
import { Settings } from './Settings';

it('exposes the shared Invoice Numbering editor from Settings', async () => {
  const api = makeApi();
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
  expect(
    screen.getByRole('link', { name: 'Invoice Numbering' }),
  ).toHaveAttribute('href', '#settings-numbering');
  expect(
    await screen.findByText('Indicative next number: XL/2026-27/000001'),
  ).toBeInTheDocument();
  expect(screen.getByLabelText('Invoice number format')).toHaveValue('XL_FY');
  expect(api.setInvoiceNumbering).not.toHaveBeenCalled();
});

it('allows a database-health retry after failure and displays the returned result', async () => {
  const user = userEvent.setup();
  let finishCheck!: (health: Health) => void;
  const health = vi
    .fn()
    .mockRejectedValueOnce(new Error('Synthetic health check failed'))
    .mockImplementationOnce(
      () =>
        new Promise<Health>((resolve) => {
          finishCheck = resolve;
        }),
    );
  render(
    <Settings
      api={makeApi({ health })}
      business={{
        id: 'synthetic-business',
        name: 'Demo Workspace',
        address: '',
        phone: '',
      }}
      onBusiness={vi.fn()}
    />,
  );
  await user.click(screen.getByText('Database diagnostics'));
  await user.click(
    screen.getByRole('button', { name: 'Check database health' }),
  );
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Synthetic health check failed',
  );
  await user.click(
    screen.getByRole('button', { name: 'Check database health' }),
  );
  expect(screen.getByRole('button', { name: 'Checking…' })).toBeDisabled();
  await act(async () =>
    finishCheck({
      integrity: 'ok',
      foreignKeyViolations: 0,
      schemaVersion: 1,
      databasePath: 'synthetic-only.db',
    }),
  );
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  expect(screen.getByText('ok')).toBeInTheDocument();
  expect(screen.getByText('synthetic-only.db')).toBeInTheDocument();
  expect(
    screen.getByRole('button', { name: 'Check database health' }),
  ).toBeEnabled();
});

it('keeps Backup & Restore mounted while section navigation opens Business details', async () => {
  const user = userEvent.setup();
  let finishBackup!: (value: BackupResult) => void;
  const backupStatus = vi.fn().mockResolvedValue({
    destination: 'C:\\Synthetic Backups',
    lastBackup: null,
    automaticStatus: 'Synthetic startup backup verified',
  });
  const createManualBackup = vi.fn().mockImplementation(
    () =>
      new Promise((resolve) => {
        finishBackup = resolve;
      }),
  );
  const onBackupBusy = vi.fn();
  render(
    <Settings
      api={makeApi({ backupStatus, createManualBackup })}
      business={{
        id: 'synthetic-business',
        name: 'Synthetic Shop',
        address: '',
        phone: '',
      }}
      onBusiness={vi.fn()}
      onBackupBusy={onBackupBusy}
    />,
  );
  const backup = screen.getByRole('region', { name: 'Backup & Restore' });
  await within(backup).findByText('C:\\Synthetic Backups');
  const create = within(backup).getByRole('button', { name: 'Backup Now' });
  await user.click(create);
  expect(create).toBeDisabled();
  await user.click(screen.getByRole('link', { name: 'Business details' }));
  expect(
    screen
      .getByText('Business details', { selector: 'summary' })
      .closest('details'),
  ).toHaveAttribute('open');
  expect(screen.getByRole('region', { name: 'Backup & Restore' })).toBe(backup);
  expect(create).toBeDisabled();
  expect(backupStatus).toHaveBeenCalledOnce();
  expect(createManualBackup).toHaveBeenCalledOnce();
  expect(onBackupBusy).toHaveBeenLastCalledWith(true);
  await act(async () =>
    finishBackup({
      directory: 'C:\\Synthetic Backups\\verified',
      manifest: {
        formatVersion: 1,
        schemaVersion: 6,
        createdAt: '2026-10-19T10:00:00Z',
        databaseSha256: 'a'.repeat(64),
        databaseBytes: 12345,
      },
    }),
  );
  expect(onBackupBusy).toHaveBeenLastCalledWith(false);
  expect(create).toBeEnabled();
});

it('preserves exact workspace preference saving through the compact Settings layout', async () => {
  const user = userEvent.setup();
  const saved = {
    density: 'COMPACT' as const,
    salesColumns: 'STANDARD' as const,
    entryColumns: 'DETAILS' as const,
  };
  const savePreferences = vi.fn().mockResolvedValue(saved);
  const onPreferences = vi.fn();
  render(
    <Settings
      api={makeApi({ savePreferences })}
      business={{
        id: 'synthetic-business',
        name: 'Synthetic Shop',
        address: '',
        phone: '',
      }}
      onBusiness={vi.fn()}
      onPreferences={onPreferences}
    />,
  );
  await user.selectOptions(screen.getByLabelText('Table density'), 'COMPACT');
  await user.selectOptions(
    screen.getByLabelText('Sales column preset'),
    'STANDARD',
  );
  await user.selectOptions(
    screen.getByLabelText('Entry column preset'),
    'DETAILS',
  );
  await user.click(
    screen.getByRole('button', { name: 'Save workspace layout' }),
  );
  await waitFor(() => expect(onPreferences).toHaveBeenCalledWith(saved));
  expect(savePreferences).toHaveBeenCalledWith(saved);
  expect(screen.queryByRole('button', { name: 'Off' })).not.toBeInTheDocument();
});

it('highlights the selected Settings section instead of always highlighting Backup', async () => {
  const user = userEvent.setup();
  render(
    <Settings
      api={makeApi()}
      business={{
        id: 'synthetic-business',
        name: 'Synthetic Shop',
        address: '',
        phone: '',
      }}
      onBusiness={vi.fn()}
    />,
  );
  const backup = screen.getByRole('link', { name: 'Backup & Restore' });
  const csv = screen.getByRole('link', { name: 'Excel / CSV' });
  expect(backup).toHaveAttribute('aria-current', 'location');
  expect(csv).not.toHaveAttribute('aria-current');
  await user.click(csv);
  expect(csv).toHaveAttribute('aria-current', 'location');
  expect(backup).not.toHaveAttribute('aria-current');
});

it('does not show or initialize Google Drive in offline-first Settings', async () => {
  const api = makeApi();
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
  expect(
    screen.queryByRole('link', { name: /Cloud|Google Drive|Backup to Drive/i }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByText(/Encrypted Google Drive Backup/i),
  ).not.toBeInTheDocument();
  expect(
    screen.getByRole('region', { name: 'Backup & Restore' }),
  ).toBeVisible();
  expect(api.googleDriveStatus).not.toHaveBeenCalled();
  expect(api.googleDriveConnect).not.toHaveBeenCalled();
  expect(api.googleDriveBackup).not.toHaveBeenCalled();
});

it('offers keyboard local restore navigation and opens diagnostics from its link', async () => {
  const user = userEvent.setup();
  const api = makeApi();
  render(
    <Settings
      api={api}
      business={{
        id: 'synthetic',
        name: 'Synthetic Shop',
        address: '',
        phone: '',
      }}
      onBusiness={vi.fn()}
    />,
  );
  const restore = screen.getByRole('link', { name: 'Restore local backup' });
  restore.focus();
  await user.keyboard('{Enter}');
  expect(restore).toHaveAttribute('href', '#settings-local-restore');
  expect(restore).toHaveAttribute('aria-current', 'location');
  expect(
    screen.getByRole('link', { name: 'Backup & Restore' }),
  ).not.toHaveAttribute('aria-current');
  expect(screen.getByRole('group', { name: 'Restore Backup' })).toHaveAttribute(
    'id',
    'settings-local-restore',
  );
  const details = screen.getByText('Database diagnostics').closest('details');
  expect(details).not.toHaveAttribute('open');
  await user.click(screen.getByRole('link', { name: 'Diagnostics' }));
  expect(details).toHaveAttribute('open');
  expect(api.health).not.toHaveBeenCalled();
  expect(api.restoreBackupCopy).not.toHaveBeenCalled();
});
