import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { makeApi } from '../invoice-entry/InvoiceEditor.fixtures';
import { GoogleDriveConnection } from './GoogleDriveConnection';

const disconnected = {
  connected: false,
  email: null,
  name: null,
  scope: 'https://www.googleapis.com/auth/drive.file',
  onlineVerified: false,
  clientConfigured: false,
};
const connected = {
  ...disconnected,
  connected: true,
  email: 'demo@example.org',
  name: 'Synthetic Demo',
  onlineVerified: true,
};

describe('C01 Google Drive optional secure connection UI', () => {
  it('never contacts Google merely by opening Settings', async () => {
    const api = makeApi();
    render(<GoogleDriveConnection api={api} />);
    expect(await screen.findByText('Not connected')).toBeVisible();
    expect(api.googleDriveStatus).toHaveBeenCalledOnce();
    expect(api.googleDriveConnect).not.toHaveBeenCalled();
    expect(api.googleDriveCheck).not.toHaveBeenCalled();
    expect(api.googleDriveDisconnect).not.toHaveBeenCalled();
    expect(screen.getByText(/Billing works without Google/)).toBeVisible();
  });

  it('connects only after explicit click and omits secrets from displayed status', async () => {
    const user = userEvent.setup();
    const googleDriveConnect = vi.fn().mockResolvedValue(connected);
    render(<GoogleDriveConnection api={makeApi({ googleDriveConnect })} />);
    await screen.findByText('Not connected');
    const connect = screen.getByRole('button', {
      name: 'Connect Google Drive',
    });
    expect(connect).toBeDisabled();
    await user.type(
      screen.getByLabelText('Google Desktop OAuth Client ID'),
      '123456789012345678901.apps.googleusercontent.com',
    );
    await user.type(
      screen.getByLabelText(/Desktop OAuth Client Secret/),
      'synthetic_secret',
    );
    expect(googleDriveConnect).not.toHaveBeenCalled();
    await user.click(connect);
    await waitFor(() =>
      expect(googleDriveConnect).toHaveBeenCalledWith(
        '123456789012345678901.apps.googleusercontent.com',
        'synthetic_secret',
      ),
    );
    expect(await screen.findByText('demo@example.org')).toBeVisible();
    expect(
      screen.queryByDisplayValue('synthetic_secret'),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/synthetic_secret/)).not.toBeInTheDocument();
    expect(screen.getByText(/No files have been uploaded/)).toBeVisible();
  });

  it('handles offline verification without disconnecting or exposing tokens', async () => {
    const user = userEvent.setup();
    const googleDriveCheck = vi
      .fn()
      .mockRejectedValue(new Error('Google is unreachable or offline'));
    render(
      <GoogleDriveConnection
        api={makeApi({
          googleDriveStatus: vi
            .fn()
            .mockResolvedValue({ ...connected, onlineVerified: false }),
          googleDriveCheck,
        })}
      />,
    );
    await screen.findByText('demo@example.org');
    await user.click(screen.getByRole('button', { name: 'Check Connection' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('offline');
    expect(screen.getByText('Connected locally')).toBeVisible();
    expect(screen.getByText('demo@example.org')).toBeVisible();
  });

  it('requires a separate checkbox before deleting local authorization', async () => {
    const user = userEvent.setup();
    const googleDriveDisconnect = vi.fn().mockResolvedValue({
      locallyRemoved: true,
      remoteRevoked: false,
    });
    render(
      <GoogleDriveConnection
        api={makeApi({
          googleDriveStatus: vi.fn().mockResolvedValue(connected),
          googleDriveDisconnect,
        })}
      />,
    );
    const checkbox = await screen.findByRole('checkbox', {
      name: /Disconnect this Google account/,
    });
    const button = screen.getByRole('button', { name: 'Disconnect Google' });
    expect(button).toBeDisabled();
    expect(googleDriveDisconnect).not.toHaveBeenCalled();
    await user.click(checkbox);
    await user.click(button);
    await waitFor(() => expect(googleDriveDisconnect).toHaveBeenCalledOnce());
    expect(screen.getByText('Not connected')).toBeVisible();
    expect(
      screen.getByText(/Removed from Windows Credential Manager/),
    ).toBeVisible();
  });
});

it('lets customers connect in one click when the owner has configured OAuth for the app', async () => {
  const user = userEvent.setup();
  const googleDriveConnect = vi.fn().mockResolvedValue({
    ...connected,
    clientConfigured: true,
  });
  render(
    <GoogleDriveConnection
      api={makeApi({
        googleDriveStatus: vi.fn().mockResolvedValue({
          ...disconnected,
          clientConfigured: true,
        }),
        googleDriveConnect,
      })}
    />,
  );
  expect(await screen.findByText(/Ready to connect/)).toBeVisible();
  expect(
    screen.queryByLabelText('Google Desktop OAuth Client ID'),
  ).not.toBeInTheDocument();
  const connect = screen.getByRole('button', { name: 'Connect Google Drive' });
  expect(connect).toBeEnabled();
  await user.click(connect);
  await waitFor(() => expect(googleDriveConnect).toHaveBeenCalledWith('', ''));
  expect(await screen.findByText('demo@example.org')).toBeVisible();
});

it('distinguishes an online verified connection from a verified backup', async () => {
  const user = userEvent.setup();
  const api = makeApi({
    googleDriveStatus: vi
      .fn()
      .mockResolvedValue({ ...connected, onlineVerified: false }),
    googleDriveCheck: vi.fn().mockResolvedValue(connected),
  });
  render(<GoogleDriveConnection api={api} />);
  await screen.findByText('Connected locally');
  await user.click(screen.getByRole('button', { name: 'Check Connection' }));
  expect(await screen.findByText('Connection verified online')).toBeVisible();
  expect(screen.getByRole('status')).toHaveTextContent(
    'No backup has been uploaded',
  );
  expect(api.googleDriveBackup).not.toHaveBeenCalled();
});
