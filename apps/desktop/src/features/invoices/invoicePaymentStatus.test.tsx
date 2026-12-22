import { render, screen, within } from '@testing-library/react';
import { expect, it } from 'vitest';
import { record } from '../invoice-entry/InvoiceEditor.fixtures';
import { ToastProvider } from '../../components/SaveMessages';
import { InvoiceDetail } from './InvoiceDetail';
import { InvoiceDocument } from './InvoiceDocument';
import { invoicePaymentStatus } from './invoicePaymentStatus';
import { makeApi, item } from '../invoice-entry/InvoiceEditor.fixtures';

it.each([
  ['Unpaid', '10500', '0', 'ISSUED'],
  ['Partially paid', '5000', '5500', 'ISSUED'],
  ['Paid', '0', '10500', 'ISSUED'],
  ['Cancelled', '0', '0', 'CANCELLED'],
] as const)(
  'renders the saved %s payment state without guessing from payment method',
  (expected, balancePaise, receivedPaise, status) => {
    const invoice = { ...record, balancePaise, receivedPaise, status };
    expect(invoicePaymentStatus(invoice)).toBe(expected);
    const { unmount } = render(<InvoiceDocument invoice={invoice} />);
    const print = screen.getByTestId('invoice-print');
    expect(print).toHaveTextContent('Invoice date:');
    expect(print).toHaveTextContent(
      `Payment status: ${expected === 'Partially paid' ? 'Part paid' : expected}`,
    );
    expect(print).toHaveTextContent('Grand total');
    expect(print).toHaveTextContent(
      status === 'CANCELLED' ? 'Original balance' : 'Balance due',
    );
    expect(print).not.toHaveTextContent('Payment method: Cash');
    unmount();
    render(
      <InvoiceDetail
        api={makeApi()}
        invoice={invoice}
        items={[item]}
        onChanged={() => {}}
        autoPrint={false}
        onNew={() => {}}
        onSales={() => {}}
        onPrintDone={() => {}}
      />,
      { wrapper: ToastProvider },
    );
    const heading = screen.getByRole('heading', { name: record.invoiceNumber });
    const header = heading.parentElement!;
    expect(header).toHaveTextContent('Invoice date:');
    expect(
      within(header).getByText(
        expected === 'Partially paid' ? 'Part paid' : expected,
      ),
    ).toBeVisible();
  },
);
