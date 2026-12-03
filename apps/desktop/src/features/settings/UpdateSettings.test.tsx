import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import { Settings } from './Settings';
import { makeApi } from '../invoice-entry/InvoiceEditor.fixtures';

beforeEach(() => window.history.replaceState(null, '', '/'));
const business = {
  id: 'synthetic',
  name: 'Synthetic Shop',
  address: '',
  phone: '',
};
function service() {
  return {
    check: vi
      .fn()
      .mockResolvedValue({ id: 'exact-opaque-id', version: '0.1.14' }),
    confirm: vi.fn().mockResolvedValue(undefined),
    dismiss: vi.fn().mockResolvedValue(undefined),
  };
}
function open(
  preview?: ReturnType<typeof service>,
  blocked = false,
  onBusy = vi.fn(),
) {
  render(
    <Settings
      api={makeApi()}
      business={business}
      onBusiness={vi.fn()}
      updatePreview={preview}
      previewBlocked={blocked}
      onBackupBusy={onBusy}
    />,
  );
  return onBusy;
}
it('keeps preview hidden in ordinary Settings even with a preview hash', () => {
  window.history.replaceState(null, '', '/#settings-updates');
  open();
  expect(
    screen.queryByRole('link', { name: 'App Updates' }),
  ).not.toBeInTheDocument();
  expect(
    screen.getByRole('link', { name: 'Backup & Restore' }),
  ).toHaveAttribute('aria-current', 'location');
});
it('checks only on request, discards the exact offer, and never confirms Later', async () => {
  const user = userEvent.setup();
  const preview = service();
  open(preview);
  await user.click(screen.getByRole('link', { name: 'App Updates' }));
  expect(preview.check).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Check for updates' }));
  expect(
    await screen.findByText('Version 0.1.14 — synthetic preview'),
  ).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Later' }));
  expect(
    await screen.findByText('Update deferred. Nothing is scheduled.'),
  ).toBeVisible();
  expect(preview.dismiss).toHaveBeenCalledExactlyOnceWith('exact-opaque-id');
  expect(preview.confirm).not.toHaveBeenCalled();
});
it('holds Settings navigation during exact confirmation and reports preview only', async () => {
  const user = userEvent.setup();
  const preview = service();
  let finish!: () => void;
  preview.confirm.mockImplementation(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
  );
  const onBusy = open(preview);
  await user.click(screen.getByRole('link', { name: 'App Updates' }));
  await user.click(screen.getByRole('button', { name: 'Check for updates' }));
  await user.click(
    await screen.findByRole('button', { name: 'Update now (preview)' }),
  );
  expect(preview.confirm).toHaveBeenCalledExactlyOnceWith('exact-opaque-id');
  expect(onBusy).toHaveBeenLastCalledWith(true);
  const backup = screen.getByRole('link', { name: 'Backup & Restore' });
  await user.click(backup);
  expect(backup).not.toHaveAttribute('aria-current');
  await act(async () => finish());
  expect(
    await screen.findByText(
      'Preview complete: backup and recovery copy verified. Nothing installed.',
    ),
  ).toBeVisible();
  expect(onBusy).toHaveBeenLastCalledWith(false);
});
it('refuses preview when editor state is blocked', async () => {
  const user = userEvent.setup();
  const preview = service();
  open(preview, true);
  await user.click(screen.getByRole('link', { name: 'App Updates' }));
  const check = screen.getByRole('button', { name: 'Check for updates' });
  expect(check).toHaveAttribute('aria-disabled', 'true');
  await user.click(check);
  expect(preview.check).not.toHaveBeenCalled();
});
it('releases busy state and allows a fresh check after native refusal', async () => {
  const user = userEvent.setup();
  const preview = service();
  preview.confirm.mockRejectedValueOnce(
    new Error('Finish the saved invoice draft before updating'),
  );
  const onBusy = open(preview);
  await user.click(screen.getByRole('link', { name: 'App Updates' }));
  await user.click(screen.getByRole('button', { name: 'Check for updates' }));
  await user.click(
    await screen.findByRole('button', { name: 'Update now (preview)' }),
  );
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Finish the saved invoice draft before updating',
  );
  expect(onBusy).toHaveBeenLastCalledWith(false);
  expect(
    screen.queryByRole('button', { name: 'Update now (preview)' }),
  ).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Check for updates' }));
  expect(
    await screen.findByText('Version 0.1.14 — synthetic preview'),
  ).toBeVisible();
});
