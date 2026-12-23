import { useState } from 'react';
import { Button } from '../../components/FormControls';
import { usePageMemory } from '../../components/pageMemory';
import { StatusBadge } from '../../components/StatusBadge';
import { ErrorBanner } from '../../components/ui';
import { money, todayInIndia } from '../../lib/money';
import type { DashboardDues } from './dashboardInsights';
import { countText } from './dashboardView';
import type { DueParty } from './reminder';
import { ReminderDialog } from './ReminderDialog';

const SHOWN = 4;

/** Who to ask today: late parties first, then dues of ₹10,000 or more (#186). */
export function AskForPayment({
  shop,
  dues,
  error,
  onAgain,
  onReceive,
  onStatement,
  onAll,
}: {
  shop: string;
  dues: DashboardDues | null;
  error: string | null;
  onAgain: () => void;
  onReceive: (partyId: string) => void;
  onStatement: (partyId: string) => void;
  onAll: () => void;
}) {
  const today = todayInIndia();
  const [open, setOpen] = useState<DueParty | null>(null);
  // Reminders copied today, only until the app closes. Never on disk.
  const [copied, setCopied] = usePageMemory<Record<string, string>>(
    'dashboard',
    'reminders',
    {},
  );
  return (
    <section className="home-panel" aria-labelledby="home-ask-title">
      <div className="home-panel-heading">
        <h2 id="home-ask-title">Ask for payment</h2>
        {!!dues?.overdueCount && (
          <span>
            Late{' '}
            <strong className="home-late">{money(dues.overduePaise)}</strong>
          </span>
        )}
      </div>
      <ErrorBanner message={error && `Could not load the dues. ${error}`} />
      {error && <Button onClick={onAgain}>Load dues again</Button>}
      {!dues && !error && (
        <div className="home-wait" role="status">
          <span className="sr-only">Loading dues…</span>
          <i /> <i /> <i />
        </div>
      )}
      {dues && !error && (
        <>
          <ul className="home-list home-ask">
            {dues.list.slice(0, SHOWN).map((party) => (
              <li key={party.id}>
                <div>
                  <button
                    type="button"
                    className="home-name"
                    title={party.name}
                    aria-label={`View statement for ${party.name}`}
                    onClick={() => onStatement(party.id)}
                  >
                    {party.name}
                  </button>
                  <strong>{money(party.duePaise)}</strong>
                </div>
                <div>
                  <span className="home-small">
                    <StatusBadge tone={party.lateDays ? 'due' : 'part'}>
                      {party.lateDays
                        ? `Late ${countText(party.lateDays, 'day')}`
                        : 'Big due'}
                    </StatusBadge>
                    {copied[party.id] === today
                      ? 'Reminder copied'
                      : countText(
                          party.bills.length,
                          party.lateDays ? 'late bill' : 'open due',
                        )}
                  </span>
                  <span>
                    <Button
                      aria-label={`Payment reminder for ${party.name}`}
                      onClick={() => setOpen(party)}
                    >
                      Reminder
                    </Button>
                    <Button
                      aria-label={`Receive payment from ${party.name}`}
                      onClick={() => onReceive(party.id)}
                    >
                      Receive
                    </Button>
                  </span>
                </div>
              </li>
            ))}
          </ul>
          {!dues.list.length && (
            <p className="home-empty">
              {dues.outstandingCount
                ? 'No due is late, and none is ₹10,000 or more.'
                : 'Nothing is due.'}
            </p>
          )}
          {dues.outstandingCount > 0 && (
            <div className="home-actions">
              <Button onClick={onAll}>See all pending payments</Button>
            </div>
          )}
        </>
      )}
      {open && (
        <ReminderDialog
          shop={shop}
          party={open}
          onClose={() => setOpen(null)}
          onCopied={() => {
            setCopied((before) => ({ ...before, [open.id]: today }));
            setOpen(null);
          }}
        />
      )}
    </section>
  );
}
