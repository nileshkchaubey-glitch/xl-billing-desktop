import {
  act,
  fireEvent,
  render as renderPlain,
  screen,
  waitFor,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { Business } from '../../../../../packages/contracts';
import { ToastProvider } from '../../components/SaveMessages';
import { nativeBillingApi } from '../../services/billing-api';
import { BusinessForm } from './BusinessForm';

// Saves show the app's toast, so every render needs its provider.
const render = (ui: ReactElement) =>
  renderPlain(ui, { wrapper: ToastProvider });

describe('business profile saves', () => {
  it('retains Unicode input after failure and saves trimmed values on retry', async () => {
    const user = userEvent.setup();
    const record: Business = {
      id: 'synthetic-business',
      name: 'Demo नमूना વેપારી',
      address: '42 Example Road',
      phone: '0000000000',
    };
    let finishSave!: (business: Business) => void;
    const saveBusiness = vi
      .fn()
      .mockRejectedValueOnce(new Error('Synthetic database is locked'))
      .mockImplementationOnce(
        () =>
          new Promise<Business>((resolve) => {
            finishSave = resolve;
          }),
      );
    const onSaved = vi.fn();
    render(
      <BusinessForm
        api={{ ...nativeBillingApi, saveBusiness }}
        onSaved={onSaved}
      />,
    );
    fireEvent.change(screen.getByLabelText('Business name'), {
      target: { value: ` ${record.name} ` },
    });
    fireEvent.change(screen.getByLabelText('Business address'), {
      target: { value: ` ${record.address} ` },
    });
    fireEvent.change(screen.getByLabelText('Business phone'), {
      target: { value: ` ${record.phone} ` },
    });
    await user.click(
      screen.getByRole('button', { name: 'Save business & start' }),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Synthetic database is locked',
    );
    expect(screen.getByLabelText('Business name')).toHaveValue(
      ` ${record.name} `,
    );
    expect(onSaved).not.toHaveBeenCalled();

    await user.click(
      screen.getByRole('button', { name: 'Save business & start' }),
    );
    expect(screen.getByRole('button', { name: 'Saving…' })).toBeDisabled();
    fireEvent.submit(screen.getByLabelText('Business name').closest('form')!);
    expect(saveBusiness).toHaveBeenCalledTimes(2);
    expect(saveBusiness).toHaveBeenLastCalledWith({
      name: record.name,
      address: record.address,
      phone: record.phone,
    });
    await act(async () => finishSave(record));
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(record));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByText('Business details saved')).toBeVisible();
    expect(screen.getByText(/^Last saved: /)).toBeVisible();
    expect(screen.getByLabelText('Business name')).toHaveValue(record.name);
  });

  it('rejects whitespace-only names before invoking persistence', async () => {
    const user = userEvent.setup();
    const saveBusiness = vi.fn();
    render(
      <BusinessForm
        api={{ ...nativeBillingApi, saveBusiness }}
        onSaved={vi.fn()}
      />,
    );
    await user.type(screen.getByLabelText('Business name'), '   ');
    await user.click(
      screen.getByRole('button', { name: 'Save business & start' }),
    );
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Not saved. Check the fields in red.',
    );
    const name = screen.getByRole('textbox', { name: 'Business name' });
    expect(name).toHaveFocus();
    expect(name).toHaveAccessibleDescription('Enter the business name.');
    expect(saveBusiness).not.toHaveBeenCalled();
  });
});
