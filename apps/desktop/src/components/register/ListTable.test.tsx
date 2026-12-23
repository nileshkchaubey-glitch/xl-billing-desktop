import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { fillWidths, growColumn, shrinkWidths } from './columnResize';
import { ListTable } from './ListTable';

const keys = ['date', 'party', 'total'];
const widths = { date: 100, party: 200, total: 120 };

it('gives the room that is left to one column and never makes one narrower', () => {
  expect(fillWidths(keys, widths, 1000, 'party')).toEqual({
    ...widths,
    party: 780,
  });
  expect(fillWidths(keys, widths, 300, 'party')).toBe(widths);
  // Before the first measure there is no room to give.
  expect(fillWidths(keys, widths, 0, 'party')).toBe(widths);
  expect(fillWidths([], widths, 1000, undefined)).toBe(widths);
});

it('makes the given columns narrower on a small screen, and no other', () => {
  const smallest = { date: 90, party: 140, total: 120 };
  expect(shrinkWidths(keys, widths, smallest, 400, ['party', 'date'])).toEqual({
    ...widths,
    party: 180,
  });
  expect(shrinkWidths(keys, widths, smallest, 100, ['party', 'date'])).toEqual(
    smallest,
  );
  expect(shrinkWidths(keys, widths, smallest, 900, ['party'])).toEqual(widths);
  expect(shrinkWidths(keys, widths, smallest, 0, ['party'])).toEqual(widths);
});

it('gives the room to the widest column on the right of the moved one', () => {
  expect(growColumn(keys, widths, 'date')).toBe('party');
  expect(growColumn(keys, widths, 'party')).toBe('total');
  expect(growColumn(keys, widths, 'total')).toBe('party');
  expect(growColumn(keys, widths, undefined)).toBe('party');
  expect(growColumn(['date'], widths, 'date')).toBeUndefined();
});

function List({ money = false }) {
  return (
    <div>
      <ListTable name="Test list" className="bill-table" aria-label="Test list">
        <thead>
          <tr>
            <th>Date</th>
            <th>Party</th>
            {money && <th className="text-right">Total</th>}
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>23/12/2026</td>
            <td>
              <strong>Synthetic Party</strong>
              <small>Surat</small>
            </td>
            {money && <td className="text-right">₹100.00</td>}
          </tr>
        </tbody>
      </ListTable>
    </div>
  );
}

beforeEach(() => {
  // Every heading is 100 px wide and stands in a box of 500 px.
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(500);
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(
    function (this: HTMLElement) {
      const index = this instanceof HTMLTableCellElement ? this.cellIndex : 0;
      return new DOMRect(index * 100, 0, 100, 30);
    },
  );
  HTMLElement.prototype.setPointerCapture = vi.fn();
});
afterEach(() => vi.restoreAllMocks());

const cols = () =>
  [...document.querySelectorAll('col')].map((col) => col.style.width);

it('drags the line between two headings, keeps the widths and sets them back', () => {
  const view = render(<List />);
  const table = screen.getByRole('table', { name: 'Test list' });
  const date = screen.getByRole('columnheader', { name: 'Date' });
  expect(table).toHaveClass('list-table', 'bill-table');
  expect(table.style.width).toBe('');

  // Not on the line: nothing moves.
  fireEvent.pointerDown(date, { pointerId: 1, button: 0, clientX: 50 });
  fireEvent.pointerMove(date, { pointerId: 1, clientX: 150 });
  expect(cols()).toEqual([]);

  fireEvent.pointerDown(date, { pointerId: 1, button: 0, clientX: 97 });
  fireEvent.pointerMove(date, { pointerId: 1, clientX: 157 });
  // Party takes the rest, so the table still fills its box.
  expect(cols()).toEqual(['160px', '340px']);
  expect(table.style.width).toBe('500px');
  fireEvent.pointerMove(date, { pointerId: 1, clientX: -900 });
  expect(cols()).toEqual(['48px', '452px']);
  fireEvent.pointerMove(date, { pointerId: 1, clientX: 137 });
  fireEvent.pointerUp(date, { pointerId: 1, clientX: 137 });
  fireEvent.pointerMove(date, { pointerId: 1, clientX: 300 });
  expect(cols()).toEqual(['140px', '360px']);

  // Another page and back: the widths are still there.
  view.unmount();
  render(<List />);
  expect(cols()).toEqual(['140px', '360px']);

  // The line of Date is now at 100 again in this fake layout.
  fireEvent.doubleClick(screen.getByRole('columnheader', { name: 'Date' }), {
    clientX: 97,
  });
  expect(cols()).toEqual([]);
});

it('goes back to the normal layout when a column appears', () => {
  const view = render(<List />);
  const date = screen.getByRole('columnheader', { name: 'Date' });
  fireEvent.pointerDown(date, { pointerId: 1, button: 0, clientX: 97 });
  fireEvent.pointerMove(date, { pointerId: 1, clientX: 157 });
  fireEvent.pointerUp(date, { pointerId: 1 });
  view.rerender(<List money />);
  expect(cols()).toEqual([]);
  view.rerender(<List />);
  fireEvent.doubleClick(date, { clientX: 97 });
});

it('keeps room for the longest amount, also when it comes later', () => {
  let amount = 40;
  Range.prototype.getBoundingClientRect = () => new DOMRect(0, 0, amount, 20);
  try {
    const view = render(<List money />);
    const total = screen.getByRole('columnheader', { name: 'Total' });
    fireEvent.pointerDown(total, { pointerId: 1, button: 0, clientX: 297 });
    fireEvent.pointerMove(total, { pointerId: 1, clientX: 100 });
    fireEvent.pointerUp(total, { pointerId: 1 });
    expect(cols()[2]).toBe('48px');
    amount = 150;
    view.rerender(<List money />);
    expect(cols()[2]).toBe('153px'); // with 1 px padding on each side and 1 to spare
    fireEvent.doubleClick(total, { clientX: 297 });
  } finally {
    Reflect.deleteProperty(Range.prototype, 'getBoundingClientRect');
  }
});

it('shows the full text of a cut cell when the mouse rests on it', () => {
  render(<List />);
  const cell = screen.getByRole('cell', { name: /Synthetic Party/ });
  cell.style.textOverflow = 'ellipsis';
  const width = vi.spyOn(cell, 'scrollWidth', 'get').mockReturnValue(900);
  fireEvent.mouseOver(screen.getByText('Synthetic Party'));
  expect(cell).toHaveAttribute('title', 'Synthetic Party Surat');
  // Wide enough now.
  width.mockReturnValue(400);
  fireEvent.mouseOver(cell);
  expect(cell).not.toHaveAttribute('title');
});
