import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { AppUpdates } from './AppUpdates';

function renderUpdates(
  service: Parameters<typeof AppUpdates>[0]['service'],
  blocked = false,
) {
  const onBusy = vi.fn();
  const onOpenBackupSettings = vi.fn();
  render(
    <AppUpdates
      service={service}
      blocked={blocked}
      onBusy={onBusy}
      onOpenBackupSettings={onOpenBackupSettings}
    />,
  );
  return { onBusy, onOpenBackupSettings };
}

describe('AppUpdates', () => {
  it('says when the app is up to date', async () => {
    const user = userEvent.setup();
    renderUpdates({ check: vi.fn(async () => null), install: vi.fn() });
    await user.click(
      screen.getByRole('button', { name: /check for updates/i }),
    );
    expect(
      await screen.findByText('You have the latest version.'),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /install/i }),
    ).not.toBeInTheDocument();
  });

  it('offers backup and install for a newer version', async () => {
    const user = userEvent.setup();
    const install = vi.fn(async (onStep: (step: string) => void) => {
      onStep('Saving a backup first…');
    });
    renderUpdates({
      check: vi.fn(async () => ({
        version: '0.1.16',
        notes: 'Faster reports',
      })),
      install,
    });
    await user.click(
      screen.getByRole('button', { name: /check for updates/i }),
    );
    await user.click(
      await screen.findByRole('button', { name: 'Back up and install 0.1.16' }),
    );
    expect(install).toHaveBeenCalledTimes(1);
    expect(
      await screen.findByText('Saving a backup first…'),
    ).toBeInTheDocument();
  });

  it('shows that data is unchanged when install fails', async () => {
    const user = userEvent.setup();
    renderUpdates({
      check: vi.fn(async () => ({ version: '0.1.16', notes: null })),
      install: vi.fn(async () => {
        throw new Error('Disk full');
      }),
    });
    await user.click(
      screen.getByRole('button', { name: /check for updates/i }),
    );
    await user.click(
      await screen.findByRole('button', { name: 'Back up and install 0.1.16' }),
    );
    expect(
      await screen.findByText(
        'The update was not installed. Your data is unchanged.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByText('Disk full')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Open Backup Settings' }),
    ).not.toBeInTheDocument();
  });

  it('names a missing backup folder and opens Backup settings', async () => {
    const user = userEvent.setup();
    const missing =
      'Backup folder not found: E:\\Pendrive. Choose a folder in Settings → Backup & Restore, then try again.';
    const { onOpenBackupSettings } = renderUpdates({
      check: vi.fn(async () => ({ version: '0.1.18', notes: null })),
      install: vi.fn(async () => {
        throw missing;
      }),
    });
    await user.click(
      screen.getByRole('button', { name: /check for updates/i }),
    );
    await user.click(
      await screen.findByRole('button', { name: 'Back up and install 0.1.18' }),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent(missing);
    expect(
      screen.getByText('The update was not installed. Your data is unchanged.'),
    ).toBeInTheDocument();
    await user.click(
      screen.getByRole('button', { name: 'Open Backup Settings' }),
    );
    expect(onOpenBackupSettings).toHaveBeenCalledTimes(1);
  });

  it('is disabled while other work is open', () => {
    const check = vi.fn();
    renderUpdates({ check, install: vi.fn() }, true);
    expect(
      screen.getByRole('button', { name: /check for updates/i }),
    ).toBeDisabled();
    expect(
      screen.getByText('Finish your work before updating.'),
    ).toBeInTheDocument();
  });
});
