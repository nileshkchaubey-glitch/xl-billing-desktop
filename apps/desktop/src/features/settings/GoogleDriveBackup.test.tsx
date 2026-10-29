import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { makeApi } from '../invoice-entry/InvoiceEditor.fixtures';
import { GoogleDriveBackup } from './GoogleDriveBackup';

const google = {
  connected: true,
  email: 'synthetic@example.org',
  name: 'Synthetic Shop',
  onlineVerified: false,
  clientConfigured: true,
  scope: 'https://www.googleapis.com/auth/drive.file',
};
const verified = {
  fileId: 'synthetic-drive-id',
  fileName: 'XL-Billing-Encrypted-2026-10-23-abcdef.xlbenc',
  googleAccount: 'synthetic@example.org',
  encryptedBytes: 2100,
  ciphertextSha256: 'a'.repeat(64),
  databaseSha256: 'b'.repeat(64),
  verified: true,
};
async function fill(user: ReturnType<typeof userEvent.setup>) {
  await user.type(
    screen.getByLabelText(/Recovery passphrase \(14 characters/),
    'Synthetic recovery phrase ABC2026',
  );
  await user.type(
    screen.getByLabelText('Confirm recovery passphrase'),
    'Synthetic recovery phrase ABC2026',
  );
}
it('is inert and makes no upload without a connected account', async () => {
  const api = makeApi();
  render(<GoogleDriveBackup api={api} />);
  expect(await screen.findByText('Connect account first')).toBeVisible();
  expect(api.googleDriveBackup).not.toHaveBeenCalled();
  expect(
    screen.queryByRole('button', { name: 'Backup to Google Drive' }),
  ).not.toBeInTheDocument();
});
it('requires matching strong password plus explicit approval; never uploads on mount', async () => {
  const user = userEvent.setup();
  const googleDriveBackup = vi.fn().mockResolvedValue(verified);
  render(
    <GoogleDriveBackup
      api={makeApi({
        googleDriveStatus: vi.fn().mockResolvedValue(google),
        googleDriveBackup,
      })}
    />,
  );
  await screen.findByText('Account connected locally');
  expect(googleDriveBackup).not.toHaveBeenCalled();
  await fill(user);
  const save = screen.getByRole('button', { name: 'Backup to Google Drive' });
  expect(save).toBeDisabled();
  await user.click(
    screen.getByRole('checkbox', {
      name: /safely recorded the recovery passphrase/,
    }),
  );
  await user.click(save);
  expect(googleDriveBackup).toHaveBeenCalledWith(
    'Synthetic recovery phrase ABC2026',
    true,
  );
  expect(
    await screen.findByText('Encrypted Google Drive backup verified'),
  ).toBeVisible();
  expect(
    screen.queryByDisplayValue('Synthetic recovery phrase ABC2026'),
  ).not.toBeInTheDocument();
  expect(
    await screen.findByText(/XL-Billing-Encrypted-2026-10-23/),
  ).toBeVisible();
  expect(
    screen.getByText(verified.ciphertextSha256, { exact: false }),
  ).not.toBeVisible();
  await user.click(screen.getByText('Technical Details'));
  expect(
    screen.getByText(verified.ciphertextSha256, { exact: false }),
  ).toBeVisible();
});
it('returns error and no fake success when native remote verification fails', async () => {
  const user = userEvent.setup();
  const googleDriveBackup = vi
    .fn()
    .mockRejectedValue(
      new Error('Remote encrypted backup SHA-256 verification failed'),
    );
  render(
    <GoogleDriveBackup
      api={makeApi({
        googleDriveStatus: vi.fn().mockResolvedValue(google),
        googleDriveBackup,
      })}
    />,
  );
  await screen.findByText('Account connected locally');
  await fill(user);
  await user.click(
    screen.getByRole('checkbox', {
      name: /safely recorded the recovery passphrase/,
    }),
  );
  await user.click(
    screen.getByRole('button', { name: 'Backup to Google Drive' }),
  );
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'SHA-256 verification failed',
  );
  expect(
    screen.queryByText('Encrypted Google Drive backup verified'),
  ).not.toBeInTheDocument();
});
it('refuses mismatched recovery words without attempting to upload', async () => {
  const user = userEvent.setup();
  const googleDriveBackup = vi.fn();
  render(
    <GoogleDriveBackup
      api={makeApi({
        googleDriveStatus: vi.fn().mockResolvedValue(google),
        googleDriveBackup,
      })}
    />,
  );
  await screen.findByText('Account connected locally');
  await user.type(
    screen.getByLabelText(/Recovery passphrase \(14 characters/),
    'Synthetic recovery phrase ABC2026',
  );
  await user.type(
    screen.getByLabelText('Confirm recovery passphrase'),
    'Unmatched recovery phrase',
  );
  await user.click(
    screen.getByRole('checkbox', {
      name: /safely recorded the recovery passphrase/,
    }),
  );
  await user.click(
    screen.getByRole('button', { name: 'Backup to Google Drive' }),
  );
  expect(await screen.findByRole('alert')).toHaveTextContent('do not match');
  expect(googleDriveBackup).not.toHaveBeenCalled();
});

it('rejects an unverified native result and permits an explicit verified retry', async () => {
  const user = userEvent.setup();
  const googleDriveBackup = vi
    .fn()
    .mockResolvedValueOnce({ ...verified, verified: false })
    .mockResolvedValueOnce(verified);
  render(
    <GoogleDriveBackup
      api={makeApi({
        googleDriveStatus: vi.fn().mockResolvedValue(google),
        googleDriveBackup,
      })}
    />,
  );
  await screen.findByText('Account connected locally');
  await fill(user);
  await user.click(
    screen.getByRole('checkbox', {
      name: /safely recorded the recovery passphrase/,
    }),
  );
  await user.click(
    screen.getByRole('button', { name: 'Backup to Google Drive' }),
  );
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'was not verified',
  );
  expect(
    screen.queryByText('Encrypted Google Drive backup verified'),
  ).not.toBeInTheDocument();
  expect(googleDriveBackup).toHaveBeenCalledOnce();
  await user.click(
    screen.getByRole('button', { name: 'Backup to Google Drive' }),
  );
  expect(
    await screen.findByText('Encrypted Google Drive backup verified'),
  ).toBeVisible();
  expect(googleDriveBackup).toHaveBeenCalledTimes(2);
});
