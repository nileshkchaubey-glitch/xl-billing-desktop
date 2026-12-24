import { useRef } from 'react';
import { render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useAutocompletePopup } from './useAutocompletePopup';

afterEach(() => vi.restoreAllMocks());

function Choices() {
  const anchor = useRef<HTMLDivElement>(null);
  const { popup, style } = useAutocompletePopup(anchor, true, 'choices', 440);
  return (
    <>
      <div ref={anchor}>
        <input aria-label="Rate" />
      </div>
      <div ref={popup} style={style} data-testid="choices">
        Saved prices
      </div>
    </>
  );
}

it('keeps portalled choices inside usable width when Windows page scrollbars occupy space', () => {
  vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(1024);
  vi.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(
    1009,
  );
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(
    new DOMRect(900, 200, 80, 36),
  );
  render(<Choices />);
  const popup = screen.getByTestId('choices');
  expect(popup).toHaveStyle({
    width: '440px',
    left: '561px',
    visibility: 'visible',
  });
  expect(
    parseFloat(popup.style.left) + parseFloat(popup.style.width),
  ).toBeLessThanOrEqual(1009 - 8);
});

it('retains the innerWidth fallback when document layout width is unavailable', () => {
  vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(1024);
  vi.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(0);
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(
    new DOMRect(900, 200, 80, 36),
  );
  render(<Choices />);
  expect(screen.getByTestId('choices')).toHaveStyle({
    width: '440px',
    left: '576px',
  });
});

it('positions choices inside a transformed scrolling modal using modal coordinates', () => {
  vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(1024);
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(
    function (this: HTMLElement) {
      return this.getAttribute('role') === 'dialog'
        ? new DOMRect(100, 50, 700, 600)
        : new DOMRect(200, 200, 200, 36);
    },
  );
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(700);
  vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(150);
  vi.spyOn(HTMLElement.prototype, 'scrollTop', 'get').mockReturnValue(40);
  vi.spyOn(HTMLElement.prototype, 'clientTop', 'get').mockReturnValue(1);
  render(
    <div role="dialog" aria-label="Edit">
      <Choices />
    </div>,
  );
  expect(screen.getByTestId('choices')).toHaveStyle({
    position: 'absolute',
    top: '229px',
    left: '100px',
    width: '440px',
    maxHeight: '250px',
    visibility: 'visible',
  });
});

it.each([
  { inputTop: 440, expectedTop: 480, usableBelow: 240 },
  { inputTop: 680, expectedTop: 426, usableBelow: 0 },
])(
  'prefers useful space below but opens above near the footer (input y$inputTop)',
  ({ inputTop, expectedTop, usableBelow }) => {
    vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(900);
    vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(300);
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(
      function (this: HTMLElement) {
        return this.classList.contains('line-table-wrap')
          ? new DOMRect(0, 400, 900, 300)
          : this.classList.contains('invoice-actions')
            ? new DOMRect(0, 720, 900, 60)
            : new DOMRect(100, inputTop, 200, 36);
      },
    );
    render(
      <>
        <div className="line-table-wrap">
          <Choices />
        </div>
        <div className="invoice-actions" />
      </>,
    );
    const popup = screen.getByTestId('choices');
    expect(popup).toHaveStyle({ top: `${expectedTop}px` });
    if (usableBelow > 0) {
      expect(parseFloat(popup.style.maxHeight)).toBeGreaterThan(0);
      expect(parseFloat(popup.style.maxHeight)).toBeLessThanOrEqual(
        usableBelow,
      );
    } else {
      expect(popup).toHaveStyle({ maxHeight: '250px' });
    }
  },
);

/** The first row of a short bill: the table ends right under it (#227). */
function shortBill(totals: DOMRect) {
  vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(1366);
  vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(768);
  vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(300);
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(
    function (this: HTMLElement) {
      return this.classList.contains('line-table-wrap')
        ? new DOMRect(14, 170, 1000, 70)
        : this.classList.contains('invoice-side')
          ? totals
          : this.classList.contains('invoice-actions')
            ? new DOMRect(0, 720, 1366, 48)
            : new DOMRect(760, 200, 110, 28);
    },
  );
  render(
    <>
      <div className="line-table-wrap">
        <Choices />
      </div>
      <div className="invoice-side" />
      <div className="invoice-actions" />
    </>,
  );
  return screen.getByTestId('choices');
}

it('opens down on a short bill and stays left of the totals card', () => {
  const popup = shortBill(new DOMRect(1022, 60, 296, 500));
  // Under the box, not over the Party above it.
  expect(popup).toHaveStyle({ top: '232px', maxHeight: '250px' });
  expect(
    parseFloat(popup.style.left) + parseFloat(popup.style.width),
  ).toBeLessThanOrEqual(1014);
});

it('ends above the totals strip of a small window', () => {
  const popup = shortBill(new DOMRect(0, 420, 1366, 300));
  expect(popup).toHaveStyle({ top: '232px' });
  expect(232 + parseFloat(popup.style.maxHeight)).toBeLessThanOrEqual(420);
});
