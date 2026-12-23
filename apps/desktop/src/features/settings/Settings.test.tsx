import {
  act,
  render as renderPlain,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import type { BackupResult, Health } from '../../../../../packages/contracts';
import { ToastProvider } from '../../components/SaveMessages';
import { makeApi } from '../invoice-entry/InvoiceEditor.fixtures';
import { Settings } from './Settings';

// Saves show the app's toast, so every render needs its provider.
const render = (ui: ReactElement) =>
  renderPlain(ui, { wrapper: ToastProvider });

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
  expect(screen.getByRole('link', { name: 'Bills' })).toHaveAttribute(
    'href',
    '#settings-numbering',
  );
  await user.click(screen.getByRole('link', { name: 'Bills' }));
  expect(
    await screen.findByText('XL/2026-27/000001', { selector: 'strong' }),
  ).toBeInTheDocument();
  expect(screen.getByLabelText('Bill number style')).toHaveValue('XL_FY');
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
  await user.click(screen.getByRole('link', { name: 'App Checks' }));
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
  await user.selectOptions(
    screen.getByLabelText('Row height in lists'),
    'COMPACT',
  );
  await user.selectOptions(
    screen.getByLabelText('Columns in the Sale list'),
    'STANDARD',
  );
  await user.selectOptions(
    screen.getByLabelText('Columns in New Sale'),
    'DETAILS',
  );
  await user.click(screen.getByRole('button', { name: 'Save screen layout' }));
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
  const csv = screen.getByRole('link', { name: 'Excel & CSV' });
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
  screen.getByRole('link', { name: 'App Checks' }).focus();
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
  await user.click(screen.getByRole('link', { name: 'App Checks' }));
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
  await user.selectOptions(
    screen.getByLabelText('Row height in lists'),
    'COMPACT',
  );
  await user.click(screen.getByRole('link', { name: 'Backup & Restore' }));
  expect(
    screen.queryByRole('combobox', { name: 'Row height in lists' }),
  ).not.toBeInTheDocument();
  await user.click(screen.getByRole('link', { name: 'Business & Layout' }));
  expect(screen.getByLabelText('Row height in lists')).toHaveValue('COMPACT');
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

it('saves only the changed form of the open section with F8 and marks what is not saved', async () => {
  window.history.replaceState(null, '', '#settings-business');
  const user = userEvent.setup();
  const saveBusiness = vi.fn(async (input) => ({ id: 'synthetic', ...input }));
  const savePreferences = vi.fn(async (input) => input);
  const onDirty = vi.fn();
  const { unmount } = render(
    <Settings
      api={makeApi({ saveBusiness, savePreferences })}
      business={{
        id: 'synthetic',
        name: 'Synthetic Shop',
        address: '',
        phone: '',
      }}
      onBusiness={vi.fn()}
      onDirty={onDirty}
    />,
  );
  await user.keyboard('{F8}');
  expect(saveBusiness).not.toHaveBeenCalled();

  const link = screen.getByRole('link', { name: 'Business & Layout' });
  await user.type(screen.getByLabelText('Business phone'), '0000000000');
  expect(link).toHaveAccessibleDescription('Not saved yet');
  expect(onDirty).toHaveBeenLastCalledWith(true);

  // Another section is open: F8 leaves the hidden form alone.
  await user.click(screen.getByRole('link', { name: 'Bills' }));
  await user.keyboard('{F8}');
  expect(saveBusiness).not.toHaveBeenCalled();
  await user.click(link);
  expect(screen.getByLabelText('Business phone')).toHaveValue('0000000000');

  await user.keyboard('{F8}');
  expect(await screen.findByText('Business details saved')).toBeVisible();
  expect(saveBusiness).toHaveBeenCalledExactlyOnceWith({
    name: 'Synthetic Shop',
    address: '',
    phone: '0000000000',
  });
  expect(savePreferences).not.toHaveBeenCalled();
  expect(onDirty).toHaveBeenLastCalledWith(false);
  expect(link).not.toHaveAccessibleDescription('Not saved yet');

  await user.selectOptions(
    screen.getByLabelText('Row height in lists'),
    'COMPACT',
  );
  expect(onDirty).toHaveBeenLastCalledWith(true);
  unmount();
  expect(onDirty).toHaveBeenLastCalledWith(false);
});

it('keeps the app locked until every form saved with one F8 is done', async () => {
  window.history.replaceState(null, '', '#settings-business');
  const user = userEvent.setup();
  let finish!: (value: {
    density: 'COMPACT';
    salesColumns: 'DETAILED';
  }) => void;
  const savePreferences = vi.fn(
    () =>
      new Promise<{ density: 'COMPACT'; salesColumns: 'DETAILED' }>(
        (resolve) => {
          finish = resolve;
        },
      ),
  );
  const saveBusiness = vi.fn(async (input) => ({ id: 'synthetic', ...input }));
  const onSaving = vi.fn();
  render(
    <Settings
      api={makeApi({ saveBusiness, savePreferences })}
      business={{ id: 'synthetic', name: 'Shop', address: '', phone: '' }}
      onBusiness={vi.fn()}
      onSaving={onSaving}
    />,
  );
  await user.type(screen.getByLabelText('Business phone'), '1');
  await user.selectOptions(
    screen.getByLabelText('Row height in lists'),
    'COMPACT',
  );
  await user.keyboard('{F8}');
  expect(await screen.findByText('Business details saved')).toBeVisible();
  expect(onSaving).toHaveBeenLastCalledWith(true);
  await act(async () =>
    finish({ density: 'COMPACT', salesColumns: 'DETAILED' }),
  );
  expect(onSaving).toHaveBeenLastCalledWith(false);
});

it('shows and keeps the size of words of this PC', async () => {
  const user = userEvent.setup();
  const save = vi.fn().mockResolvedValue(undefined);
  const api = makeApi();
  api.savePreferences = vi.fn(async (value) => value);
  const view = (wordSize?: Parameters<typeof Settings>[0]['wordSize']) => (
    <Settings
      api={api}
      wordSize={wordSize}
      preferences={{ density: 'COMFORTABLE', salesColumns: 'STANDARD' }}
      business={{ id: 'synthetic', name: 'Shop', address: '', phone: '' }}
      onBusiness={vi.fn()}
    />
  );
  // Not in a browser: there the page has its own zoom.
  const page = render(view());
  expect(screen.queryByLabelText(/Size of words/)).not.toBeInTheDocument();
  page.unmount();

  render(view({ start: vi.fn(), current: () => 'NORMAL', save }));
  await user.click(screen.getByRole('link', { name: 'Business & Layout' }));
  const size = screen.getByLabelText(/Size of words and buttons/);
  expect(size).toHaveValue('NORMAL');
  await user.selectOptions(size, 'BIG');
  await user.click(screen.getByRole('button', { name: /Save screen layout/ }));
  expect(await screen.findByText('Screen layout saved')).toBeVisible();
  expect(save).toHaveBeenCalledExactlyOnceWith('BIG');
  // Only the rows change: the size is not saved again.
  await user.selectOptions(
    screen.getByLabelText('Row height in lists'),
    'COMPACT',
  );
  await user.click(screen.getByRole('button', { name: /Save screen layout/ }));
  await waitFor(() => expect(api.savePreferences).toHaveBeenCalledTimes(2));
  expect(save).toHaveBeenCalledOnce();
});
