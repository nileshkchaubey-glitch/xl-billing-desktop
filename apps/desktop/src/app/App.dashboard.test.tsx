import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import App from './App';
import {
  business,
  draft,
  item,
  makeApi,
  party,
} from '../features/invoice-entry/InvoiceEditor.fixtures';

describe('Dashboard workspace navigation', () => {
  it('keeps the session period and opens an actual report with the same scope', async () => {
    const api = makeApi();
    const user = userEvent.setup();
    render(<App api={api} />);
    await user.click(await screen.findByRole('button', { name: 'Dashboard' }));
    await user.selectOptions(screen.getByLabelText('Period'), 'Previous month');
    await waitFor(() =>
      expect(screen.queryByRole('status')).not.toBeInTheDocument(),
    );
    const selected = vi.mocked(api.dashboard).mock.calls.at(-1)?.[0];
    expect(selected).toBeDefined();
    await user.click(screen.getByRole('button', { name: 'View invoices →' }));
    await waitFor(() =>
      expect(api.financialReport).toHaveBeenCalledWith({
        kind: 'SALES',
        partyId: null,
        ...selected,
        asOfDate: selected?.toDate,
        offset: 0,
        limit: 50,
      }),
    );
    await user.click(screen.getByRole('button', { name: 'Dashboard' }));
    expect(screen.getByLabelText('Period')).toHaveValue('Previous month');
    await user.keyboard('{F2}');
    expect(
      screen.getByRole('heading', { name: 'New Sale' }),
    ).toBeInTheDocument();
  });
  it('preserves draft resume and guards leaving an edited invoice for Dashboard', async () => {
    const api = makeApi({
      bootstrap: vi.fn().mockResolvedValue({
        business,
        parties: [party],
        items: [item],
        invoices: [],
        draft,
      }),
    });
    const user = userEvent.setup();
    render(<App api={api} />);
    await user.click(
      await screen.findByRole('button', { name: 'Resume draft' }),
    );
    fireEvent.change(screen.getByLabelText('Qty 1', { exact: true }), {
      target: { value: '26' },
    });
    await user.click(screen.getByRole('button', { name: 'Dashboard' }));
    expect(
      screen.getByRole('dialog', { name: 'Discard unsaved invoice?' }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Continue editing' }));
    expect(screen.getByLabelText('Qty 1', { exact: true })).toHaveValue('26');
    expect(api.clearDraft).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Dashboard' }));
    await user.click(screen.getByRole('button', { name: 'Discard invoice' }));
    await screen.findByRole('heading', { name: 'Dashboard' });
    expect(api.clearDraft).toHaveBeenCalledOnce();
  });
});
