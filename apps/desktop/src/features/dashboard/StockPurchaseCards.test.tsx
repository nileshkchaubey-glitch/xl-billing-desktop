import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { StockValueCard } from './StockPurchaseCards';

const overview = {
  stockStarted: true,
  stockValuePaise: '6710000',
  shortCount: 1,
  lowCount: 2,
  costMissingCount: 0,
  toPayPaise: '8000000',
  suppliersToPay: 2,
};

it('shows Stock value from Rust with text labels', () => {
  const { container } = render(<StockValueCard overview={overview} />);
  expect(screen.getByTestId('dashboard-stock-value')).toHaveTextContent(
    '₹67,100.00',
  );
  expect(screen.getByText('1 short')).toHaveClass('status-label--due');
  expect(screen.getByText('2 low')).toHaveClass('status-label--part');
  expect(container).not.toHaveTextContent('cost missing');
});

it('says Not started before opening stock', () => {
  render(<StockValueCard overview={{ ...overview, stockStarted: false }} />);
  expect(screen.getByTestId('dashboard-stock-value')).toHaveTextContent(
    'Not started',
  );
  expect(screen.getByText('Save Opening stock to start')).toBeVisible();
});

it('stays hidden when the read fails, so the rest of Home is unchanged', () => {
  render(<StockValueCard overview={null} />);
  expect(screen.queryByTestId('dashboard-stock-value')).not.toBeInTheDocument();
});
