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
