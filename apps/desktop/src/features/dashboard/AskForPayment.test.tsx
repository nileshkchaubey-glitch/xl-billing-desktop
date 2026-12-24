import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ComponentProps } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type {
  FinancialReport,
  Party,
  ReportRow,
} from '../../../../../packages/contracts';
import { makeApi, party } from '../invoice-entry/InvoiceEditor.fixtures';
import { ToastProvider } from '../../components/SaveMessages';
import { PageMemoryProvider } from '../../components/pageMemory';
import { Dashboard } from './Dashboard';
import { Home } from './Home';
import { homeActions } from './Home.fixtures';
import { reminderText } from './reminder';
import { presetPeriod } from './dashboardPeriod';
import { todayInIndia } from '../../lib/money';

const selection = presetPeriod('This month', '2026-10-29');
const parties: Party[] = ['a', 'b', 'c', 'd'].map((id) => ({
  ...party,
  id,
  name: `Party ${id}`,
}));
const rows: ReportRow[] = parties.map((p) => ({
  id: p.id,
  partyId: p.id,
  partyName: p.name,
  date: '2026-10-01',
  kind: 'INVOICE',
  reference: p.id,
  debitPaise: '1000',
  creditPaise: '500',
  balancePaise: '500',
  dueDate: '2000-01-01',
  agingBucket: '',
}));
function report(rows: ReportRow[]): FinancialReport {
  return {
    rows,
    totalRows: rows.length,
    datasetToken: 'snapshot',
    debitPaise: '0',
    creditPaise: '0',
    balancePaise: '0',
    openingBalancePaise: '0',
    closingBalancePaise: '0',
  };
}
async function props() {
  const api = makeApi({
    financialReport: vi.fn().mockResolvedValue(report(rows)),
  });
  return {
    ...homeActions(),
    api,
    parties,
  };
}
type HomeProps = ComponentProps<typeof Home>;
/** Home with only this part, so the read and its errors are the real ones. */
function Subject(p: Partial<HomeProps> & Awaited<ReturnType<typeof props>>) {
  return (
    <ToastProvider>
      <PageMemoryProvider>
        <Home
          selection={selection}
          comparisonSelection={{ mode: 'Off', custom: null }}
          onComparison={vi.fn()}
          onSelection={vi.fn()}
          presentation={{
            format: 'Line',
            trend: false,
            plan: false,
            recent: false,
            stock: false,
            insights: true,
          }}
          {...p}
        />
      </PageMemoryProvider>
    </ToastProvider>
  );
}
const ask = () => screen.getByRole('region', { name: 'Ask for payment' });

describe('Ask for payment', () => {
  it('lists up to five parties and opens the statement, Payment-In and Pending Payments', async () => {
    const p = await props();
    const more = ['e', 'f'];
    p.parties = [
      ...parties,
      ...more.map((id) => ({ ...party, id, name: `Party ${id}` })),
    ];
    vi.mocked(p.api.financialReport).mockResolvedValue(
      report([...rows, ...more.map((id) => ({ ...rows[0], id, partyId: id }))]),
    );
    const user = userEvent.setup();
    render(<Subject {...p} />);
    await within(ask()).findByText('Party a');
    expect(within(ask()).getAllByRole('listitem')).toHaveLength(5);
    expect(screen.queryByText('Party f')).not.toBeInTheDocument();
    expect(ask()).toHaveTextContent('Late ₹30.00');
    expect(screen.getByText('6 parties late')).toBeVisible();
    await user.click(
      screen.getByRole('button', { name: 'Receive payment from Party a' }),
    );
    await user.click(
      screen.getByRole('button', { name: 'View statement for Party b' }),
    );
    await user.click(
      screen.getByRole('button', { name: 'See all pending payments' }),
    );
    expect(p.onPartyPayment).toHaveBeenCalledWith('a');
    expect(p.onViewStatement).toHaveBeenCalledWith('b');
    expect(p.onPendingPayments).toHaveBeenCalledOnce();
    expect(p.api.createPayment).not.toHaveBeenCalled();
  });
  it('keeps full Unicode names and exact totals, and never labels bills of today, future or paid balances late', async () => {
    const p = await props();
    const name = 'Synthetic Long Party व्यापार नाम '.repeat(4);
    p.parties = [{ ...parties[0], name }];
    vi.mocked(p.api.financialReport).mockResolvedValue(
      report([
        {
          ...rows[0],
          id: 'today',
          balancePaise: '17000000',
          date: todayInIndia(),
          dueDate: null,
        },
        {
          ...rows[0],
          id: 'future',
          balancePaise: '250720',
          dueDate: '9999-12-31',
        },
        { ...rows[0], id: 'paid', balancePaise: '0', dueDate: null },
      ]),
    );
    render(<Subject {...p} />);
    const row = await within(ask()).findByRole('listitem');
    expect(within(row).getByText(name.trim(), { exact: true })).toHaveAttribute(
      'title',
      name,
    );
    expect(row).toHaveTextContent('₹1,72,507.20');
    expect(row).toHaveTextContent('Big due2 open dues');
    expect(screen.queryByText(/late/i)).not.toBeInTheDocument();
  });
  it('shows loading blocks, then plain words when nothing is due', async () => {
    const p = await props();
    let finish!: (value: FinancialReport) => void;
    vi.mocked(p.api.financialReport).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    render(<Subject {...p} />);
    expect(within(ask()).getByRole('status')).toHaveTextContent('Loading dues');
    await waitFor(() => expect(p.api.financialReport).toHaveBeenCalled());
    await act(async () => finish(report([])));
    expect(within(ask()).getByText('Nothing is due.')).toBeVisible();
    expect(within(ask()).queryByRole('listitem')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'See all pending payments' }),
    ).not.toBeInTheDocument();
  });
  it('retries failed reads, clears old rows when the parties change and ignores late answers', async () => {
    const p = await props();
    let late!: (report: FinancialReport) => void;
    vi.mocked(p.api.financialReport).mockRejectedValueOnce(
      new Error('Synthetic read failed'),
    );
    const view = render(<Subject {...p} />);
    expect(await within(ask()).findByRole('alert')).toHaveTextContent(
      'Could not load the dues. Synthetic read failed',
    );
    expect(await screen.findByTestId('home-sale-today')).toHaveTextContent('₹');
    await userEvent.click(
      screen.getByRole('button', { name: 'Load dues again' }),
    );
    await within(ask()).findByText('Party a');
    vi.mocked(p.api.financialReport).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          late = resolve;
        }),
    );
    view.rerender(<Subject {...p} parties={[...parties]} />);
    expect(screen.queryByText('Party a')).not.toBeInTheDocument();
    await waitFor(() => expect(p.api.financialReport).toHaveBeenCalledTimes(3));
    view.rerender(<Subject {...p} api={makeApi()} />);
    await within(ask()).findByText('Nothing is due.');
    await act(async () => late(report(rows)));
    expect(screen.queryByText('Party a')).not.toBeInTheDocument();
  });
});
describe('Payment reminder', () => {
  const open = async (over: Partial<Party> = {}) => {
    const p = await props();
    p.parties = [{ ...parties[0], phone: '90000 00000', ...over }];
    vi.mocked(p.api.financialReport).mockResolvedValue(report([rows[0]]));
    const user = userEvent.setup();
    render(<Subject {...p} />);
    await user.click(
      await screen.findByRole('button', {
        name: 'Payment reminder for Party a',
      }),
    );
    return { user, ...p };
  };
  it('copies the words as they stand, marks the party and saves nothing', async () => {
    const { user, api, onNewSale } = await open();
    const copy = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
    const message = screen.getByLabelText('Message');
    expect(message).toHaveValue(
      reminderText(
        'Synthetic Shop',
        {
          id: 'a',
          name: 'Party a',
          phone: '',
          duePaise: '500',
          askPaise: '500',
          latePaise: 500n,
          lateDays: 1,
          bills: [
            {
              reference: 'a',
              billDate: '2026-10-01',
              dueDate: '2000-01-01',
              balancePaise: '500',
            },
          ],
        },
        'English',
      ),
    );
    await user.keyboard('{F2}');
    expect(onNewSale).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Hinglish' }));
    expect(message).toHaveDisplayValue(/^Namaste Party a,/);
    await user.type(message, ' Shukriya!');
    await user.click(screen.getByRole('button', { name: 'Copy phone' }));
    expect(copy).toHaveBeenLastCalledWith('90000 00000');
    await user.click(screen.getByRole('button', { name: 'Copy message' }));
    expect(copy).toHaveBeenLastCalledWith(
      expect.stringMatching(/^Namaste Party a,[^]*Dhanyavaad\. Shukriya!$/),
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(ask()).toHaveTextContent('Reminder copied');
    expect(api.createPayment).not.toHaveBeenCalled();
  });
  it('says what to do when copying is refused, and Esc closes it without a mark', async () => {
    const { user } = await open({ phone: '' });
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(
      new Error('refused'),
    );
    expect(
      screen.getByText('No phone number is saved for this party.'),
    ).toBeVisible();
    expect(
      screen.queryByRole('button', { name: 'Copy phone' }),
    ).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Copy message' }));
    const message = screen.getByLabelText<HTMLTextAreaElement>('Message');
    expect(message).toHaveAccessibleDescription(/press Ctrl\+C/);
    expect(message.selectionEnd).toBe(message.value.length);
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(ask()).not.toHaveTextContent('Reminder copied');
  });
});
describe('Last bills', () => {
  it('shows a part paid bill as on the Sale list (#232)', async () => {
    const p = await props();
    vi.mocked(p.api.dashboard).mockResolvedValue({
      ...(await p.api.dashboard(selection, null)),
      invoiceCount: 3,
      recentInvoices: [
        { ...rows[0], reference: 'PART' },
        { ...rows[1], reference: 'UNPAID', balancePaise: '1000' },
        { ...rows[2], reference: 'PAID', balancePaise: '0' },
      ],
    });
    render(
      <Dashboard
        api={p.api}
        selection={selection}
        onSelection={vi.fn()}
        comparisonSelection={{ mode: 'Off', custom: null }}
        onComparison={vi.fn()}
        onViewInvoices={vi.fn()}
        onOpenInvoice={vi.fn()}
        onQuickPayInvoice={vi.fn()}
      >
        {({ recent }) => recent}
      </Dashboard>,
    );
    for (const [bill, status, due] of [
      ['PART', 'Partially paid', '₹5.00'],
      ['UNPAID', 'Due', '₹10.00'],
      ['PAID', 'Paid', '₹0.00'],
    ]) {
      const cells = within(
        (await screen.findByRole('button', { name: bill })).closest('tr')!,
      ).getAllByRole('cell');
      expect(cells[4]).toHaveTextContent(new RegExp(`^${status}$`));
      expect(cells[5]).toHaveTextContent(due);
    }
  });
  it('blocks duplicate quick-pay requests and hides Receive for zero/negative balances and opening records', async () => {
    const p = await props();
    const data = {
      ...(await p.api.dashboard(selection, null)),
      invoiceCount: 1,
      recentInvoices: [
        rows[0],
        { ...rows[1], balancePaise: '0' },
        { ...rows[2], balancePaise: '-1' },
        { ...rows[3], kind: 'OPENING' },
      ],
    };
    vi.mocked(p.api.dashboard).mockResolvedValue(data);
    let done!: () => void;
    const pay = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          done = resolve;
        }),
    );
    const open = vi.fn();
    render(
      <Dashboard
        api={p.api}
        selection={selection}
        onSelection={vi.fn()}
        comparisonSelection={{ mode: 'Off', custom: null }}
        onComparison={vi.fn()}
        onViewInvoices={vi.fn()}
        onOpenInvoice={open}
        onQuickPayInvoice={pay}
      >
        {({ recent }) => recent}
      </Dashboard>,
    );
    const receive = await screen.findByRole('button', {
      name: 'Receive payment for bill a',
    });
    expect(
      screen.getAllByRole('button', { name: /Receive payment for bill/ }),
    ).toHaveLength(1);
    await userEvent.dblClick(receive);
    expect(pay).toHaveBeenCalledExactlyOnceWith('a');
    expect(receive).toBeDisabled();
    await act(async () => done());
    await waitFor(() => expect(receive).toBeEnabled());
    await userEvent.click(screen.getByRole('button', { name: 'a' }));
    expect(open).toHaveBeenCalledExactlyOnceWith('a');
  });
});
