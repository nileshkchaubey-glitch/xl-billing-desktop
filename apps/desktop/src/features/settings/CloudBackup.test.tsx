import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import type {
  BillingApi,
  CloudBackupStatus,
  CloudBackupState,
  CloudProgress,
} from '../../../../../packages/contracts';
import { makeApi } from '../invoice-entry/InvoiceEditor.fixtures';
import { CloudBackup, CloudBackupChip } from './CloudBackup';
import { useCloudBackupStatus } from './useCloudBackupStatus';

function view(
  state: CloudBackupState,
  options: Partial<CloudBackupStatus> = {},
): CloudBackupStatus {
  return {
    state,
    provider: 'onedrive',
    folder: null,
    accountLabel: null,
    lastSafeAt: null,
    lastAttemptAt: null,
    newest: null,
    problem: null,
    schedule: 'daily',
    nextDueAt: null,
    syncSignal: 'unavailable',
    history: [],
    totalBytes: 0,
    attention: false,
    progress: null,
    userConfirmedAt: null,
    ...options,
  };
}

function renderCloud(api: BillingApi) {
  const open = vi.fn();
  function Dashboard() {
    const model = useCloudBackupStatus(api, true);
    return (
      <>
        <CloudBackupChip model={model} onOpen={open} disabled={false} />
        <CloudBackup model={model} api={api} onLocal={vi.fn()} />
      </>
    );
  }
  render(<Dashboard />);
  return open;
}

it.each([
  ['notSetUp', 'Cloud backup is not set up', 'Set up'],
  ['oneDriveMissing', 'OneDrive is not signed in on this PC', 'Check again'],
  ['backingUp', 'Making your backup…', null],
  ['uploading', 'Saved. Uploading to OneDrive…', 'Check again'],
  ['safe', 'Your data is safe in OneDrive', 'Back up now'],
  [
    'savedUnconfirmed',
    'Saved in your OneDrive folder. We could not confirm the upload.',
    'How to check',
  ],
  ['old', 'Your last safe backup is old', 'Back up now'],
  ['problem', 'Backup needs attention', 'Try again'],
] as const)(
  'displays the backend %s state and its action',
  async (state, heading, action) => {
    const problem =
      state === 'problem'
        ? { code: 'diskSpace', message: 'Free disk space.', action: 'retry' }
        : null;
    renderCloud(
      makeApi({
        cloudBackupStatus: vi.fn().mockResolvedValue(view(state, { problem })),
      }),
    );
    const banner = screen.getByRole('status');
    expect(banner).toHaveAttribute('aria-live', 'polite');
    expect(
      await within(banner).findByRole('heading', { name: heading }),
    ).toBeVisible();
    if (action)
      expect(screen.getByRole('button', { name: action })).toBeEnabled();
  },
);

it('returns keyboard focus when setup closes and requires an account and privacy acknowledgement', async () => {
  const user = userEvent.setup();
  const roots = [
    { id: 'personal', folder: 'C:\\Cloud', label: 'Personal · निलेश' },
    { id: 'work', folder: 'C:\\Work', label: 'Work · પરીક્ષણ' },
  ];
  const cloudBackupSetup = vi
    .fn()
    .mockResolvedValue(view('notSetUp', { folder: roots[1].folder }));
  const api = makeApi({
    cloudBackupStatus: vi.fn().mockResolvedValue(view('notSetUp')),
    cloudBackupDetect: vi.fn().mockResolvedValue(roots),
    cloudBackupSetup,
  });
  renderCloud(api);
  const start = await screen.findByRole('button', { name: 'Set up' });
  start.focus();
  await user.keyboard('{Enter}');
  expect(
    screen.getByRole('heading', { name: 'Set up cloud backup' }),
  ).toHaveFocus();
  await user.click(screen.getByRole('button', { name: 'Not now' }));
  expect(start).toHaveFocus();
  await user.keyboard('{Enter}');
  await user.click(screen.getByRole('button', { name: 'Start' }));
  const useAccount = await screen.findByRole('button', {
    name: 'Use this OneDrive',
  });
  expect(useAccount).toBeDisabled();
  await user.click(screen.getByRole('radio', { name: 'Work · પરીક્ષણ' }));
  await user.click(useAccount);
  const useFolder = screen.getByRole('button', { name: 'Use this folder' });
  expect(useFolder).toBeDisabled();
  await user.click(
    screen.getByRole('checkbox', { name: /not password-protected/ }),
  );
  await user.click(useFolder);
  expect(
    await screen.findByRole('button', { name: 'Make my first backup' }),
  ).toBeEnabled();
  expect(cloudBackupSetup).toHaveBeenCalledExactlyOnceWith('work', null, true);
});

it('shows the sign-in message when Windows finds no OneDrive account', async () => {
  const user = userEvent.setup();
  const cloudBackupDetect = vi.fn().mockResolvedValue([]);
  renderCloud(
    makeApi({
      cloudBackupStatus: vi.fn().mockResolvedValue(view('notSetUp')),
      cloudBackupDetect,
    }),
  );

  await user.click(await screen.findByRole('button', { name: 'Set up' }));
  await user.click(screen.getByRole('button', { name: 'Start' }));
  expect(
    await screen.findByText('OneDrive is not signed in on this PC'),
  ).toBeVisible();
  expect(screen.getByRole('button', { name: 'Check again' })).toBeEnabled();
  expect(cloudBackupDetect).toHaveBeenCalledOnce();
});

it('marks only native stages and credits manual confirmation separately from Safe', async () => {
  const user = userEvent.setup();
  const folder = 'C:\\Cloud\\XL Billing Backups';
  const now = new Date().toISOString();
  const saved = view('savedUnconfirmed', {
    folder,
    newest: {
      name: 'synthetic-generation',
      directory: folder,
      publishedAt: now,
      createdAt: now,
      databaseBytes: 1500,
      state: 'savedUnconfirmed',
    },
  });
  let progress!: (id: string, stage: CloudProgress) => void;
  let complete!: (status: CloudBackupStatus) => void;
  const cloudBackupRun = vi.fn<(id: string) => Promise<CloudBackupStatus>>(
    () =>
      new Promise((resolve) => {
        complete = resolve;
      }),
  );
  const confirm = vi.fn().mockResolvedValue({ ...saved, userConfirmedAt: now });
  renderCloud(
    makeApi({
      cloudBackupStatus: vi
        .fn()
        .mockResolvedValue(view('safe', { folder, lastSafeAt: now })),
      cloudBackupRun,
      cloudBackupConfirm: confirm,
      cloudBackupSubscribe: async (callback) => {
        progress = callback;
        return vi.fn<() => void>();
      },
    }),
  );
  await user.click(await screen.findByRole('button', { name: 'Back up now' }));
  const id = cloudBackupRun.mock.calls[0][0];
  act(() => progress('another-run', 'saving'));
  expect(screen.queryByRole('list', { name: 'Backup progress' })).toBeNull();
  act(() => progress(id, 'checking'));
  expect(
    within(screen.getByRole('list', { name: 'Backup progress' })).getByText(
      'Checking the copy',
    ),
  ).toHaveAttribute('aria-current', 'step');
  await act(async () => complete(saved));
  expect(
    screen.getByText(
      'Open onedrive.com and check that both files of the newest backup are there.',
    ),
  ).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'How to check' }));
  await user.click(screen.getByRole('button', { name: 'I checked it' }));
  expect(await screen.findByText(/You checked this backup on/)).toBeVisible();
  expect(confirm).toHaveBeenCalledExactlyOnceWith('synthetic-generation');
  expect(
    screen.queryByRole('heading', { name: 'Your data is safe in OneDrive' }),
  ).toBeNull();
});
