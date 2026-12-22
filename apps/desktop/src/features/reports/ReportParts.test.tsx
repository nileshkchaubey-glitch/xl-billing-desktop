import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { expect, it, vi } from 'vitest';
import { party } from '../invoice-entry/InvoiceEditor.fixtures';
import { dateRange } from './reportFilters';
import { todayInIndia } from '../../lib/money';
import { ReportDates, ReportPages, ReportPartyField } from './ReportParts';

const second = {
  ...party,
  id: 'second',
  name: 'Synthetic Cafe',
  city: 'Surat',
  phone: '9876543210',
};

function Party({
  onlyOne,
  extra = [],
}: {
  onlyOne?: boolean;
  extra?: (typeof party)[];
}) {
  const [value, setValue] = useState(party.id);
  return (
    <>
      <ReportPartyField
        parties={[party, second, ...extra]}
        value={value}
        onChange={setValue}
        onlyOne={onlyOne}
      />
      <output>{value || 'ALL'}</output>
    </>
  );
}

it('keeps the chosen Party while typing and changes it only from the list', async () => {
  const user = userEvent.setup();
  render(<Party />);
  const box = screen.getByRole('combobox', { name: 'Party' });
  expect(box).toHaveValue(party.name);
  await user.type(box, 'surat 98765');
  expect(screen.getAllByRole('option')).toHaveLength(1);
  expect(screen.getByRole('status')).toHaveTextContent(party.id);
  await user.keyboard('{Escape}');
  expect(box).toHaveValue(party.name);
  await user.type(box, 'surat 98765{Enter}');
  expect(box).toHaveValue(second.name);
  expect(screen.getByRole('status')).toHaveTextContent('second');
  await user.keyboard('{ArrowDown}');
  await user.click(screen.getByRole('option', { name: 'All parties' }));
  expect(box).toHaveValue('All parties');
  expect(screen.getByRole('status')).toHaveTextContent('ALL');
});

it('keeps the current choice on Down and Enter, and finds "All parties" for "all"', async () => {
  const user = userEvent.setup();
  render(<Party extra={[{ ...second, id: 'ball', name: 'Ball Traders' }]} />);
  const box = screen.getByRole('combobox', { name: 'Party' });
  box.focus();
  await user.keyboard('{ArrowDown}{Enter}');
  expect(box).toHaveValue(party.name);
  await user.type(box, 'all{Enter}');
  expect(box).toHaveValue('All parties');
  await user.type(box, 'ball{Enter}');
  expect(box).toHaveValue('Ball Traders');
});

it('does not offer all Parties when the report needs one', async () => {
  const user = userEvent.setup();
  render(<Party onlyOne />);
  await user.click(screen.getByRole('combobox', { name: 'Party' }));
  expect(screen.getAllByRole('option')).toHaveLength(2);
  expect(
    screen.queryByRole('option', { name: 'All parties' }),
  ).not.toBeInTheDocument();
});

function Dates({ from = '', to = '' }: { from?: string; to?: string }) {
  const [range, setRange] = useState({ fromDate: from, toDate: to });
  return (
    <>
      <ReportDates
        from={range.fromDate}
        to={range.toDate}
        onChange={setRange}
      />
      <output>{`${range.fromDate}|${range.toDate}`}</output>
    </>
  );
}

it('gives the same dates as the old quick date buttons', async () => {
  const user = userEvent.setup();
  render(<Dates />);
  const dates = screen.getByLabelText('Dates');
  expect(dates).toHaveValue('all');
  for (const preset of ['yesterday', 'last-month', 'financial-year'] as const) {
    await user.selectOptions(dates, preset);
    const range = dateRange(preset, todayInIndia());
    expect(screen.getByRole('status')).toHaveTextContent(
      `${range.fromDate}|${range.toDate}`,
    );
    expect(screen.queryByLabelText('From date')).not.toBeInTheDocument();
  }
  await user.selectOptions(dates, 'all');
  expect(screen.getByRole('status')).toHaveTextContent(/^\|$/);
});

it('shows From and To for given dates and keeps them open while they change', async () => {
  const user = userEvent.setup();
  render(<Dates from="2020-01-01" to="2020-01-31" />);
  expect(screen.getByLabelText('Dates')).toHaveValue('choose');
  const from = screen.getByLabelText('From date');
  await user.clear(from);
  await user.clear(screen.getByLabelText('To date'));
  // Both empty means all dates, but the boxes stay for the next date.
  expect(screen.getByLabelText('From date')).toBe(from);
  expect(screen.getByLabelText('Dates')).toHaveValue('choose');
});

it('locks the page buttons while the filters are different', async () => {
  const onOffset = vi.fn();
  const page = (disabled: boolean) => (
    <ReportPages
      offset={50}
      total={120}
      noun="rows"
      disabled={disabled}
      onOffset={onOffset}
    />
  );
  const { rerender } = render(page(true));
  expect(screen.getByText('Showing 51–100 of 120 rows')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled();
  rerender(page(false));
  await userEvent.click(screen.getByRole('button', { name: 'Next' }));
  expect(onOffset).toHaveBeenLastCalledWith(100);
  await userEvent.click(screen.getByRole('button', { name: 'Previous' }));
  expect(onOffset).toHaveBeenLastCalledWith(0);
});
