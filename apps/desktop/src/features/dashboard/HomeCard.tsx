import type { ReactNode } from 'react';

/** One card of Home: every card has the same size and one big number. */
export function HomeCard({
  label,
  value,
  testId,
  children,
}: {
  label: string;
  value: string;
  testId: string;
  /** Short text, status labels or the change against the time before. */
  children?: ReactNode;
}) {
  return (
    <div className="home-card">
      <span>{label}</span>
      <strong data-testid={testId}>{value}</strong>
      <div className="home-card-notes">{children}</div>
    </div>
  );
}
