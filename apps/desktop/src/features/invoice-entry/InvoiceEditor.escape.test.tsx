import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { ItemRateHistory } from '../../../../../packages/contracts';
import { makeApi, renderEditor } from './InvoiceEditor.fixtures';

// #75: Esc closes what is open first; with nothing open it works like
// the Cancel / Back button. The parent decides whether to ask "Discard?".
const rate: ItemRateHistory = {
  invoiceId: 'invoice-old',
  invoiceNumber: 'OLD-1',
  invoiceDate: '2026-04-01',
  imported: false,
  position: 1,
  quantity: '10',
  unit: 'pcs',
  ratePaise: '12345',
};

describe('Esc on New Sale', () => {
  it('works like Cancel / Back when nothing is open', async () => {
    const user = userEvent.setup();
    const { onCancel } = renderEditor(makeApi());
    await user.click(screen.getByRole('textbox', { name: 'Notes (optional)' }));
    await user.keyboard('{Escape}');
    expect(onCancel).toHaveBeenCalledOnce();
  });

  it('closes an open Party list first, then goes back on the next Esc', async () => {
    const user = userEvent.setup();
    const { onCancel } = renderEditor(makeApi(), null);
    const party = screen.getByRole('combobox', { name: 'Party' });
    await user.type(party, 'Synthetic');
    expect(party).toHaveAttribute('aria-expanded', 'true');
    await user.keyboard('{Escape}');
    expect(party).toHaveAttribute('aria-expanded', 'false');
    expect(onCancel).not.toHaveBeenCalled();
    await user.keyboard('{Escape}');
    expect(onCancel).toHaveBeenCalledOnce();
  });

  it('closes a shown price popup first, then goes back on the next Esc', async () => {
    const user = userEvent.setup();
    const { onCancel } = renderEditor(
      makeApi({ itemRateHistory: vi.fn().mockResolvedValue([rate]) }),
    );
    await user.click(screen.getByRole('textbox', { name: 'Rate 1' }));
    await screen.findByRole('dialog');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Rate 1' })).toHaveFocus();
    expect(onCancel).not.toHaveBeenCalled();
    await user.keyboard('{Escape}');
    expect(onCancel).toHaveBeenCalledOnce();
  });

  it('goes back from Rate when there is no price history to show', async () => {
    const user = userEvent.setup();
    const api = makeApi();
    const { onCancel } = renderEditor(api);
    await user.click(screen.getByRole('textbox', { name: 'Rate 1' }));
    // Empty history: the short loading popup goes away and nothing is shown.
    await waitFor(() => expect(api.itemRateHistory).toHaveBeenCalled());
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    );
    await user.keyboard('{Escape}');
    expect(onCancel).toHaveBeenCalledOnce();
  });

  it('only closes Keyboard help and never goes back while it is open', async () => {
    const user = userEvent.setup();
    const { onCancel } = renderEditor(makeApi());
    await user.click(screen.getByRole('button', { name: /Keyboard help/ }));
    expect(await screen.findByRole('dialog')).toBeVisible();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(onCancel).not.toHaveBeenCalled();
  });

  it('ignores a held-down Esc', async () => {
    const user = userEvent.setup();
    const { onCancel } = renderEditor(makeApi());
    await user.click(screen.getByRole('textbox', { name: 'Notes (optional)' }));
    await user.keyboard('{Escape>3/}');
    expect(onCancel).toHaveBeenCalledOnce();
  });
});
