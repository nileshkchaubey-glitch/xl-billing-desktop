import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import type { Health } from '../../../../../packages/contracts';
import { nativeBillingApi } from '../../services/billing-api';
import { Settings } from './Settings';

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
      api={{ ...nativeBillingApi, health }}
      business={{
        id: 'synthetic-business',
        name: 'Demo Workspace',
        address: '',
        phone: '',
      }}
      onBusiness={vi.fn()}
    />,
  );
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
