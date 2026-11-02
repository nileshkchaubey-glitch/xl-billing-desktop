import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { makeApi } from '../invoice-entry/InvoiceEditor.fixtures';
import { EncryptedRestore } from './EncryptedRestore';

const result = {
  directory: 'C:\\Synthetic\\restored-copy',
  manifest: {
    formatVersion: 1,
    schemaVersion: 9,
    createdAt: '2026-10-29T00:00:00Z',
    databaseSha256: 'a'.repeat(64),
    databaseBytes: 1234,
  },
};
const entry = () =>
  screen.getByRole('button', { name: 'Restore from encrypted file…' });
const restoreButton = () =>
  screen.getByRole('button', { name: 'Decrypt and restore copy' });

it('cancels the native picker without decrypting or opening a workspace', async () => {
  const api = makeApi();
  render(<EncryptedRestore api={api} />);
  await userEvent.click(entry());
  expect(api.selectEncryptedBackup).toHaveBeenCalledOnce();
  expect(api.restoreEncryptedBackup).not.toHaveBeenCalled();
  expect(api.openRestoredCopy).not.toHaveBeenCalled();
  expect(
    screen.queryByLabelText('Backup recovery passphrase'),
  ).not.toBeInTheDocument();
});

it('requires separate restore and activation consent, masks and clears words, and blocks duplicate submission', async () => {
  const user = userEvent.setup();
  let finish!: (value: typeof result) => void;
  const api = makeApi({
    selectEncryptedBackup: vi
      .fn()
      .mockResolvedValue('C:\\Synthetic\\backup.xlbenc'),
    restoreEncryptedBackup: vi.fn().mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    ),
    openRestoredCopy: vi.fn().mockResolvedValue(undefined),
  });
  const onWorkspaceOpened = vi.fn();
  render(<EncryptedRestore api={api} onWorkspaceOpened={onWorkspaceOpened} />);
  await user.click(entry());
  const input = screen.getByLabelText('Backup recovery passphrase');
  expect(input).toHaveAttribute('type', 'password');
  await user.type(input, 'Synthetic recovery words');
  expect(restoreButton()).toBeDisabled();
  await user.click(screen.getByRole('checkbox', { name: /Create a separate/ }));
  fireEvent.click(restoreButton());
  fireEvent.click(restoreButton());
  expect(api.restoreEncryptedBackup).toHaveBeenCalledExactlyOnceWith(
    'C:\\Synthetic\\backup.xlbenc',
    'Synthetic recovery words',
    true,
  );
  finish(result);
  await screen.findByText('Backup restored and verified');
  expect(api.openRestoredCopy).not.toHaveBeenCalled();
  expect(
    screen.queryByDisplayValue('Synthetic recovery words'),
  ).not.toBeInTheDocument();
  const open = screen.getByRole('button', {
    name: 'Open verified restored data',
  });
  expect(open).toBeDisabled();
  await user.click(
    screen.getByRole('checkbox', { name: /I confirm switching/ }),
  );
  await user.click(open);
  expect(api.openRestoredCopy).toHaveBeenCalledExactlyOnceWith(
    result.directory,
  );
  expect(onWorkspaceOpened).toHaveBeenCalledOnce();
});

it.each(['Incorrect recovery passphrase', 'Corrupt encrypted backup'])(
  'fails safely for %s and permits an explicit retry',
  async (message) => {
    const user = userEvent.setup();
    const api = makeApi({
      selectEncryptedBackup: vi
        .fn()
        .mockResolvedValue('C:\\Synthetic\\backup.xlbenc'),
      restoreEncryptedBackup: vi
        .fn()
        .mockRejectedValueOnce(new Error(message))
        .mockResolvedValueOnce(result),
    });
    render(<EncryptedRestore api={api} />);
    await user.click(entry());
    for (let attempt = 0; attempt < 2; attempt++) {
      await user.type(
        screen.getByLabelText('Backup recovery passphrase'),
        'Synthetic words',
      );
      await user.click(
        screen.getByRole('checkbox', { name: /Create a separate/ }),
      );
      await user.click(restoreButton());
      if (attempt === 0) {
        expect(await screen.findByRole('alert')).toHaveTextContent(message);
        await waitFor(() =>
          expect(
            screen.getByLabelText('Backup recovery passphrase'),
          ).toHaveValue(''),
        );
        expect(restoreButton()).toBeDisabled();
        expect(api.openRestoredCopy).not.toHaveBeenCalled();
      }
    }
    await screen.findByText('Backup restored and verified');
    expect(api.restoreEncryptedBackup).toHaveBeenCalledTimes(2);
  },
);
