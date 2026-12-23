import type { ReactNode } from 'react';
import { Icon, type IconName } from '../../components/Icon';

type Work = 'sale' | 'payment-in' | 'payment-out';

/** One number of now. The colour is the one of the page that the card opens. */
export function NowCard({
  work,
  icon,
  label,
  value,
  testId,
  opens,
  onOpen,
  children,
}: {
  work: Work;
  icon: IconName;
  label: string;
  value: string | null;
  testId: string;
  opens: string;
  onOpen: () => void;
  children?: ReactNode;
}) {
  return (
    <div className={`home-now-card home-now-card--${work}`}>
      <div className="home-now-head">
        <span className="home-now-icon">
          <Icon name={icon} />
        </span>
        <button
          type="button"
          className="home-now-open"
          title={opens}
          onClick={onOpen}
        >
          {label}
          <span className="sr-only">. {opens}</span>
        </button>
      </div>
      <strong data-testid={testId}>{value ?? '—'}</strong>
      <div className="home-small">{children}</div>
    </div>
  );
}
