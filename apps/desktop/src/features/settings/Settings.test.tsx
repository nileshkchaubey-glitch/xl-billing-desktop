import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import type { BackupResult, Health } from '../../../../../packages/contracts';
import { makeApi } from '../invoice-entry/InvoiceEditor.fixtures';
import { Settings } from './Settings';

beforeEach(() => window.history.replaceState(null, '', '/'));

it('exposes the shared Invoice Numbering editor from Settings', async () => {
  const user = userEvent.setup();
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
    screen.getByRole('link', { name: 'Invoice Settings' }),
  ).toHaveAttribute('href', '#settings-numbering');
  await user.click(screen.getByRole('link', { name: 'Invoice Settings' }));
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
  await user.click(screen.getByRole('link', { name: 'Diagnostics' }));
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

it('keeps Backup & Restore visible and blocks category switching during an operation', async () => {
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
  const businessLink = screen.getByRole('link', { name: 'Business & Layout' });
  expect(businessLink).toHaveAttribute('aria-disabled', 'true');
  await user.click(businessLink);
  expect(businessLink).not.toHaveAttribute('aria-current');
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
  await user.click(businessLink);
  expect(businessLink).toHaveAttribute('aria-current', 'location');
  expect(backup).not.toBeVisible();
  expect(backup).toBeInTheDocument();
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
  await user.click(screen.getByRole('link', { name: 'Business & Layout' }));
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
  const csv = screen.getByRole('link', { name: 'Data / Excel & CSV' });
  expect(backup).toHaveAttribute('aria-current', 'location');
  expect(csv).not.toHaveAttribute('aria-current');
  await user.click(csv);
  expect(csv).toHaveAttribute('aria-current', 'location');
  expect(backup).not.toHaveAttribute('aria-current');
  // Wait for the scheduled navigation focus before the next test mounts.
  await act(async () => {
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => resolve()),
    );
  });
  expect(
    screen.getByRole('heading', { name: 'Excel / CSV' }).closest('section'),
  ).toHaveFocus();
});

it('exposes offline encrypted restore under Cloud alongside local backup', async () => {
  const user = userEvent.setup();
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
    screen.getByRole('region', { name: 'Backup & Restore' }),
  ).toBeVisible();
  expect(screen.getByRole('button', { name: 'Choose Backup' })).toBeVisible();
  const cloud = screen.getByRole('region', { name: 'Cloud' });
  expect(
    screen.queryByRole('button', { name: 'Restore from encrypted file…' }),
  ).not.toBeInTheDocument();
  const expand = within(cloud).getByRole('button', {
    name: 'Restore an old encrypted backup (.xlbenc)',
  });
  expect(expand).toHaveAttribute('aria-expanded', 'false');
  expand.focus();
  await user.keyboard('{Enter}');
  expect(expand).toHaveAttribute('aria-expanded', 'true');
  const restore = within(cloud).getByRole('button', {
    name: 'Restore from encrypted file…',
  });
  expect(restore).toBeVisible();
  await user.click(restore);
  expect(api.selectEncryptedBackup).toHaveBeenCalledOnce();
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
  await screen.findByText(
    'No manual backup recorded. Save and verify a copy now.',
  );
  const restore = screen.getByRole('button', { name: 'Restore a Backup' });
  expect(restore).toBeEnabled();
  screen.getByRole('link', { name: 'Diagnostics' }).focus();
  await user.tab();
  expect(restore).toHaveFocus();
  await user.keyboard('{Enter}');
  expect(window.location.hash).toBe('#settings-local-restore');
  expect(
    screen.getByRole('link', { name: 'Backup & Restore' }),
  ).toHaveAttribute('aria-current', 'location');
  expect(
    screen.getByRole('group', { name: 'Local or USB folder' }),
  ).toHaveFocus();
  const details = screen.getByText('Database diagnostics').closest('details');
  expect(details).not.toHaveAttribute('open');
  await user.click(screen.getByRole('link', { name: 'Diagnostics' }));
  expect(details).toHaveAttribute('open');
  await act(async () => {
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => resolve()),
    );
  });
  expect(details).toHaveFocus();
  expect(api.health).not.toHaveBeenCalled();
  expect(api.restoreBackupCopy).not.toHaveBeenCalled();
});

it('selects a deep-linked category and hides other panels without losing their state', async () => {
  window.history.replaceState(null, '', '#settings-layout');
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
  expect(
    screen.getByRole('link', { name: 'Business & Layout' }),
  ).toHaveAttribute('aria-current', 'location');
  await user.selectOptions(screen.getByLabelText('Table density'), 'COMPACT');
  await user.click(screen.getByRole('link', { name: 'Backup & Restore' }));
  expect(
    screen.queryByRole('combobox', { name: 'Table density' }),
  ).not.toBeInTheDocument();
  await user.click(screen.getByRole('link', { name: 'Business & Layout' }));
  expect(screen.getByLabelText('Table density')).toHaveValue('COMPACT');
  await act(async () => {
    window.location.hash = '#settings-diagnostics';
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  });
  expect(
    screen.getByRole('button', { name: 'Check database health' }),
  ).toBeVisible();
  expect(
    screen.queryByRole('button', { name: 'Backup Now' }),
  ).not.toBeInTheDocument();
  expect(api.health).not.toHaveBeenCalled();
});
