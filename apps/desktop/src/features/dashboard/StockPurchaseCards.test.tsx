import { render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { makeApi } from '../invoice-entry/InvoiceEditor.fixtures';
import { StockPurchaseCards } from './StockPurchaseCards';

it('shows To pay and Stock value from Rust with text labels', async () => {
  const stockPurchaseOverview = vi.fn().mockResolvedValue({
    stockStarted: true,
    stockValuePaise: '6710000',
    shortCount: 1,
    lowCount: 2,
    costMissingCount: 0,
    toPayPaise: '8000000',
    suppliersToPay: 2,
  });
  render(<StockPurchaseCards api={makeApi({ stockPurchaseOverview })} />);
  expect(await screen.findByTestId('dashboard-to-pay')).toHaveTextContent(
    '₹80,000.00',
  );
  expect(screen.getByTestId('dashboard-stock-value')).toHaveTextContent(
    '₹67,100.00',
  );
  const cards = screen.getByRole('region', { name: 'To pay and stock' });
  expect(cards).toHaveTextContent('PAYMENT-OUT');
  expect(cards).toHaveTextContent('STOCK');
  expect(cards).toHaveTextContent('2 suppliers · now');
  expect(cards).toHaveTextContent('1 short · 2 low · 0 cost missing · now');
});

it('says Not started before opening stock', async () => {
  const stockPurchaseOverview = vi.fn().mockResolvedValue({
    stockStarted: false,
    stockValuePaise: '0',
    shortCount: 0,
    lowCount: 0,
    costMissingCount: 0,
    toPayPaise: '0',
    suppliersToPay: 0,
  });
  render(<StockPurchaseCards api={makeApi({ stockPurchaseOverview })} />);
  expect(await screen.findByTestId('dashboard-stock-value')).toHaveTextContent(
    'Not started',
  );
  expect(screen.getByText('Save Opening stock to start')).toBeVisible();
});

it('stays hidden when the read fails, so the Dashboard is unchanged', async () => {
  const stockPurchaseOverview = vi
    .fn()
    .mockRejectedValue(new Error('Database busy'));
  render(<StockPurchaseCards api={makeApi({ stockPurchaseOverview })} />);
  await Promise.resolve();
  expect(stockPurchaseOverview).toHaveBeenCalledOnce();
  expect(
    screen.queryByRole('region', { name: 'To pay and stock' }),
  ).not.toBeInTheDocument();
});
