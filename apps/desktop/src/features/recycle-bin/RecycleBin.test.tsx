import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { RecycleBin, type RecycleBinEntry } from './RecycleBin';

// Synthetic presentation fixtures only; never seeded into application storage.
const entries: readonly RecycleBinEntry[] = Object.freeze([
  Object.freeze({
    id: 'synthetic-sale',
    transactionDate: '2026-10-01',
    reference: 'SYN-SALE-001',
    partyName: 'Synthetic दुकान',
    transactionType: 'Sale',
    paymentMethod: null,
    amountPaise: '9223372036854775807',
    deletedOn: '2026-11-03',
  }),
  Object.freeze({
    id: 'synthetic-payment',
    transactionDate: '2026-10-02',
    reference: 'SYN-PAY-002',
    partyName: 'Synthetic Café',
    transactionType: 'Payment-In',
    paymentMethod: 'UPI',
    amountPaise: '10501',
    deletedOn: '2026-11-04',
  }),
  Object.freeze({
    id: 'synthetic-sale-later',
    transactionDate: '2026-10-03',
    reference: 'SYN-SALE-003',
    partyName: 'Synthetic Later Party',
    transactionType: 'Sale',
    paymentMethod: 'Cash',
    amountPaise: '0',
    deletedOn: '2026-11-05',
  }),
]);

function date(label: 'From' | 'To', value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

describe('Recycle Bin presentation', () => {
  it('opens honestly empty with useful labels and disabled financial actions', async () => {
    const user = userEvent.setup();
    render(<RecycleBin entries={[]} />);
    expect(screen.getByRole('heading', { name: 'Recycle Bin' })).toBeVisible();
    expect(screen.getByRole('status')).toHaveTextContent(
      'No deleted transactions yet',
    );
    expect(screen.getByRole('status')).toHaveTextContent(
      'Move to Recycle Bin is not enabled',
    );
    expect(
      screen.getByRole('table', { name: 'Deleted transactions' }),
    ).toBeVisible();
    expect(screen.getAllByRole('columnheader')).toHaveLength(8);
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Restore' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Restore' })).toHaveAttribute(
      'title',
      expect.stringContaining('HOLD'),
    );
    expect(
      screen.getByRole('button', { name: 'Delete Permanently' }),
    ).toBeDisabled();
    expect(
      screen.getByRole('button', { name: 'Delete Permanently' }),
    ).toHaveAttribute('title', expect.stringContaining('not permitted'));
    expect(screen.queryByRole('tab')).not.toBeInTheDocument();
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Empty Trash|Bulk/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('option', { name: 'All Firms' }),
    ).not.toBeInTheDocument();
    await user.type(
      screen.getByRole('textbox', { name: 'Search party or reference' }),
      'anything',
    );
    date('From', '2026-11-01');
    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Transaction type' }),
      'Sale',
    );
    expect(screen.getByRole('status')).toHaveTextContent(
      'No deleted transactions yet',
    );
    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(
      screen.getByRole('button', { name: 'Clear filters' }),
    ).toBeDisabled();
  });

  it('renders only the supplied rows with exact paise, dates, Unicode and payment methods', () => {
    render(<RecycleBin entries={entries} />);
    expect(screen.getAllByRole('radio')).toHaveLength(3);
    expect(
      screen.getByRole('cell', { name: '₹92,23,37,20,36,85,47,758.07' }),
    ).toBeVisible();
    expect(screen.getByRole('cell', { name: '₹105.01' })).toBeVisible();
    expect(screen.getByRole('cell', { name: '₹0.00' })).toBeVisible();
    expect(screen.getByRole('cell', { name: 'Synthetic दुकान' })).toBeVisible();
    expect(screen.getByRole('cell', { name: 'Synthetic Café' })).toBeVisible();
    expect(screen.getByRole('cell', { name: '01/10/2026' })).toBeVisible();
    expect(screen.getByRole('cell', { name: '03/11/2026' })).toBeVisible();
    expect(screen.getByRole('cell', { name: 'UPI' })).toBeVisible();
    expect(screen.getByRole('cell', { name: '—' })).toBeVisible();
  });

  it('filters by deleted-on dates inclusively, independently of transaction dates', () => {
    render(<RecycleBin entries={entries} />);
    date('From', '2026-11-04');
    expect(screen.getAllByRole('radio')).toHaveLength(2);
    date('To', '2026-11-04');
    expect(screen.getAllByRole('radio')).toHaveLength(1);
    expect(screen.getByRole('cell', { name: 'SYN-PAY-002' })).toBeVisible();
    date('From', '');
    expect(screen.getAllByRole('radio')).toHaveLength(2);
    date('To', '');
    expect(screen.getAllByRole('radio')).toHaveLength(3);
  });

  it('filters real supported transaction types and combines date, type and search', async () => {
    const user = userEvent.setup();
    render(<RecycleBin entries={entries} />);
    const type = screen.getByRole('combobox', { name: 'Transaction type' });
    await user.selectOptions(type, 'Sale');
    expect(screen.getAllByRole('radio')).toHaveLength(2);
    expect(
      screen.queryByRole('cell', { name: 'SYN-PAY-002' }),
    ).not.toBeInTheDocument();
    await user.selectOptions(type, 'Payment-In');
    expect(screen.getAllByRole('radio')).toHaveLength(1);
    await user.type(
      screen.getByRole('textbox', { name: 'Search party or reference' }),
      'CAFÉ',
    );
    date('From', '2026-11-04');
    date('To', '2026-11-04');
    expect(screen.getByRole('cell', { name: 'SYN-PAY-002' })).toBeVisible();
    await user.selectOptions(type, 'Sale');
    expect(screen.getByRole('status')).toHaveTextContent(
      'No matching transactions',
    );
    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(type).toHaveValue('ALL');
    expect(screen.getByLabelText('From')).toHaveValue('');
    expect(screen.getByLabelText('To')).toHaveValue('');
    expect(screen.getByRole('textbox')).toHaveValue('');
    expect(screen.getAllByRole('radio')).toHaveLength(3);
  });

  it('searches party and reference case-insensitively, preserving Unicode', async () => {
    const user = userEvent.setup();
    render(<RecycleBin entries={entries} />);
    const search = screen.getByRole('textbox', {
      name: 'Search party or reference',
    });
    await user.type(search, '  syn-pay-002  ');
    expect(screen.getAllByRole('radio')).toHaveLength(1);
    expect(screen.getByRole('cell', { name: 'SYN-PAY-002' })).toBeVisible();
    await user.clear(search);
    await user.type(search, 'दुकान');
    expect(screen.getAllByRole('radio')).toHaveLength(1);
    expect(screen.getByRole('cell', { name: 'SYN-SALE-001' })).toBeVisible();
  });

  it('reports an inverted date range accessibly and recovers without changing entries', async () => {
    const user = userEvent.setup();
    render(<RecycleBin entries={entries} />);
    date('From', '2026-11-05');
    date('To', '2026-11-03');
    expect(screen.getByRole('alert')).toHaveTextContent(
      'From date must be on or before To date',
    );
    expect(screen.getByLabelText('From')).toHaveAttribute(
      'aria-invalid',
      'true',
    );
    expect(screen.getByLabelText('To')).toHaveAccessibleDescription(
      'From date must be on or before To date.',
    );
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getAllByRole('radio')).toHaveLength(3);
  });

  it('selects a single row by click, while both actions remain disabled', async () => {
    const user = userEvent.setup();
    render(<RecycleBin entries={entries} />);
    const radios = screen.getAllByRole('radio');
    await user.click(screen.getByRole('cell', { name: 'SYN-PAY-002' }));
    expect(radios[1]).toBeChecked();
    expect(radios[1]).toHaveFocus();
    await user.click(radios[0]);
    expect(radios[0]).toBeChecked();
    expect(radios[1]).not.toBeChecked();
    expect(screen.getByRole('button', { name: 'Restore' })).toBeDisabled();
    expect(
      screen.getByRole('button', { name: 'Delete Permanently' }),
    ).toBeDisabled();
  });

  it('supports Tab, Enter, arrows and Escape selection without trapping focus', async () => {
    const user = userEvent.setup();
    render(<RecycleBin entries={entries} />);
    const tableRegion = screen.getByRole('region', {
      name: 'Deleted transactions table',
    });
    tableRegion.focus();
    await user.tab();
    const radios = within(tableRegion).getAllByRole('radio');
    expect(radios[0]).toHaveFocus();
    await user.keyboard('{Enter}{ArrowDown}');
    expect(radios[1]).toHaveFocus();
    expect(radios[1]).toBeChecked();
    await user.keyboard('{ArrowDown}{ArrowDown}');
    expect(radios[2]).toHaveFocus();
    expect(radios[2]).toBeChecked();
    await user.keyboard('{ArrowUp}{ArrowUp}{ArrowUp}');
    expect(radios[0]).toHaveFocus();
    expect(radios[0]).toBeChecked();
    await user.keyboard('{Escape}');
    expect(radios.every((radio) => !(radio as HTMLInputElement).checked)).toBe(
      true,
    );
    expect(radios[0]).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(radios[0]).toBeChecked();
    await user.tab({ shift: true });
    expect(tableRegion).toHaveFocus();
  });

  it('clears selection when filters change and selects only visible rows with the keyboard', async () => {
    const user = userEvent.setup();
    render(<RecycleBin entries={entries} />);
    await user.click(screen.getByRole('radio', { name: /SYN-PAY-002/ }));
    await user.selectOptions(screen.getByRole('combobox'), 'Sale');
    const radios = screen.getAllByRole('radio');
    expect(radios.every((radio) => !(radio as HTMLInputElement).checked)).toBe(
      true,
    );
    radios[0].focus();
    await user.keyboard('{ArrowDown}');
    expect(radios[1]).toBeChecked();
    expect(radios[1]).toHaveAccessibleName(/SYN-SALE-003/);
    await user.type(screen.getByRole('textbox'), 'no such party');
    expect(screen.getByRole('status')).toHaveTextContent(
      'No matching transactions',
    );
    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(
      screen
        .getAllByRole('radio')
        .every((radio) => !(radio as HTMLInputElement).checked),
    ).toBe(true);
  });

  it('drops visible selection when its supplied entry disappears', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<RecycleBin entries={entries} />);
    await user.click(screen.getByRole('radio', { name: /SYN-PAY-002/ }));
    rerender(
      <RecycleBin
        entries={entries.filter((entry) => entry.id !== 'synthetic-payment')}
      />,
    );
    expect(
      screen
        .getAllByRole('radio')
        .every((radio) => !(radio as HTMLInputElement).checked),
    ).toBe(true);
    expect(entries).toHaveLength(3);
    expect(entries[1].amountPaise).toBe('10501');
  });
});
