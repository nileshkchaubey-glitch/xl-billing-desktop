import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { EditorLine } from '../../lib/money';
import {
  draft,
  item,
  makeApi,
  record,
  renderEditor,
} from './InvoiceEditor.fixtures';
import { findProblems, withoutRow } from './invoiceProblems';

const field = (name: string) => screen.getByRole('textbox', { name });

describe('mistakes on New Sale and Edit bill (#135)', () => {
  it('shows each mistake at its field, puts the focus on the first one and clears it on change', async () => {
    const user = userEvent.setup();
    const api = makeApi();
    renderEditor(api, null);
    await user.keyboard('{F8}');
    const party = screen.getByRole('combobox', { name: 'Party' });
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Not saved. Check the fields in red.',
    );
    expect(party).toHaveFocus();
    expect(party).toHaveAccessibleDescription(/Choose a Party\./);
    expect(
      screen.getByRole('combobox', { name: 'Item 1' }),
    ).toHaveAccessibleDescription(/Add at least one Item\./);

    await user.type(party, 'Synthetic{Enter}');
    expect(party).not.toHaveAttribute('aria-invalid', 'true');
    // One mistake is left, so the message stays.
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Not saved. Add at least one Item.',
    );
    const itemBox = screen.getByRole('combobox', { name: 'Item 1' });
    await user.type(itemBox, 'Synthetic{Enter}');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(itemBox).not.toHaveAttribute('aria-invalid', 'true');
    expect(api.createInvoice).not.toHaveBeenCalled();

    await user.keyboard('{F8}');
    await waitFor(() => expect(api.createInvoice).toHaveBeenCalledOnce());
  });

  it('marks a wrong Qty and a wrong Received, and keeps everything typed', async () => {
    const user = userEvent.setup();
    const api = makeApi();
    renderEditor(api, draft);
    const qty = field('Qty 1');
    await user.clear(qty);
    await user.type(qty, 'abc');
    await user.keyboard('{F8}');
    expect(qty).toHaveFocus();
    expect(qty).toHaveAttribute('aria-invalid', 'true');
    expect(qty).toHaveAccessibleDescription(
      /Qty must be a number, such as 5 or 2\.5/,
    );
    expect(qty).toHaveValue('abc');
    await user.clear(qty);
    await user.type(qty, '25');
    const received = field('Received now (₹)');
    await user.clear(received);
    await user.type(received, '999');
    await user.keyboard('{F8}');
    expect(received).toHaveFocus();
    expect(received).toHaveAccessibleDescription(
      /Received cannot exceed the bill total/,
    );
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(api.createInvoice).not.toHaveBeenCalled();
  });

  it('gives the focus back to the same field when the save itself fails', async () => {
    const user = userEvent.setup();
    const api = makeApi({
      createInvoice: vi
        .fn()
        .mockRejectedValue(new Error('Synthetic save failure')),
    });
    renderEditor(api, draft);
    const rate = field('Rate 1');
    await user.click(rate);
    await user.keyboard('{F8}');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Not saved. Synthetic save failure',
    );
    await waitFor(() => expect(rate).toHaveFocus());
    expect(rate).toHaveValue('4.20');
    expect(rate).not.toHaveAttribute('aria-invalid', 'true');
  });

  it('puts the focus on the mistake after Save & Print too, and back after a second F8', async () => {
    const user = userEvent.setup();
    let fail: (cause: Error) => void = () => undefined;
    const api = makeApi({
      createInvoice: vi.fn(
        () => new Promise<never>((_, reject) => (fail = reject)),
      ),
    });
    renderEditor(api, draft);
    const qty = field('Qty 1');
    const rate = field('Rate 1');
    const printIt = async () => {
      await user.keyboard('{Control>}p{/Control}');
      await user.click(
        within(screen.getByRole('dialog')).getByRole('button', {
          name: 'Save & Print',
        }),
      );
      await waitFor(() =>
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
      );
    };
    await user.clear(qty);
    await user.click(rate);
    await printIt();
    await waitFor(() => expect(qty).toHaveFocus());

    await user.type(qty, '25');
    await user.click(rate);
    await user.keyboard('{F8}');
    await waitFor(() => expect(rate).toBeDisabled());
    await user.keyboard('{F8}');
    fail(new Error('Synthetic save failure'));
    await screen.findByRole('alert');
    await waitFor(() => expect(rate).toHaveFocus());
    expect(api.createInvoice).toHaveBeenCalledOnce();

    await printIt();
    fail(new Error('Synthetic print save failure'));
    await screen.findByText(/Synthetic print save failure/);
    await waitFor(() => expect(rate).toHaveFocus());
  });

  it('still says why the Total is missing while another field is red', async () => {
    const user = userEvent.setup();
    renderEditor(makeApi(), { ...draft, partyId: '' });
    await user.keyboard('{F8}');
    expect(screen.getByRole('alert')).toHaveTextContent('Choose a Party.');
    const discount = field('Discount');
    await user.clear(discount);
    await user.type(discount, '999');
    expect(
      screen.getByText('Discount cannot exceed the subtotal'),
    ).toBeVisible();
  });

  it('asks for the reason on Edit bill at its field', async () => {
    const user = userEvent.setup();
    const api = makeApi();
    renderEditor(api, null, record);
    await user.keyboard('{F8}');
    const reason = field('Reason for changes');
    expect(reason).toHaveFocus();
    expect(reason).toHaveAccessibleDescription(
      /Enter a reason for this change/,
    );
    await user.type(reason, 'Wrong rate');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(api.amendInvoice).not.toHaveBeenCalled();
  });
});

describe('findProblems', () => {
  const line: EditorLine = { itemId: 'i1', packs: '', qty: '5', rate: '4.20' };
  const good = {
    partyId: 'p1',
    invoiceDate: '15/10/2026',
    dueDate: '',
    lines: [line],
    discountKind: 'AMOUNT' as const,
    discount: '0.00',
    received: '0.00',
  };
  it.each([
    ['a good bill', {}, []],
    ['an extra empty row', { lines: [line, blank()] }, []],
    ['no Party', { partyId: '' }, ['party']],
    ['a wrong bill date', { invoiceDate: '31/02/2026' }, ['invoiceDate']],
    ['a wrong due date', { dueDate: '1/1/26' }, ['dueDate']],
    ['a due date before the bill', { dueDate: '14/10/2026' }, ['dueDate']],
    ['only an empty row', { lines: [blank()] }, ['items']],
    ['a deleted Item', { lines: [{ ...line, itemId: 'gone' }] }, ['item-0']],
    [
      'a row without Item',
      { lines: [line, { ...line, itemId: '' }] },
      ['item-1'],
    ],
    ['wrong Packs', { lines: [{ ...line, packs: '0' }] }, ['packs-0']],
    ['wrong Qty', { lines: [{ ...line, qty: '2.5' }] }, ['qty-0']],
    ['a wrong Rate', { lines: [{ ...line, rate: 'x' }] }, ['rate-0']],
    ['too much discount', { discount: '22' }, ['discount']],
    [
      'too much percent',
      { discountKind: 'PERCENT' as const, discount: '101' },
      ['discount'],
    ],
    ['too much received', { received: '21.01' }, ['received']],
    [
      'two mistakes',
      { partyId: '', lines: [{ ...line, qty: '' }] },
      ['party', 'qty-0'],
    ],
  ])('finds %s', (_name, change, fields) => {
    expect(Object.keys(findProblems({ ...good, ...change }, [item]))).toEqual(
      fields,
    );
  });
  it('moves the red text up with its row when a row is removed', () => {
    const found = { party: 'a', 'qty-0': 'b', 'item-1': 'c', 'rate-2': 'd' };
    expect(withoutRow(found, 1)).toEqual({
      party: 'a',
      'qty-0': 'b',
      'rate-1': 'd',
    });
  });
  function blank(): EditorLine {
    return { itemId: '', packs: '', qty: '1', rate: '0.00' };
  }
});
