import type { ReactNode } from 'react';

// Screens move from the first group to the second one by one (#122).
type OldTone = 'neutral' | 'success' | 'warning' | 'info';
type StatusTone = 'paid' | 'part' | 'due' | 'off';
const statusTones: readonly string[] = ['paid', 'part', 'due', 'off'];

export function StatusBadge({
  tone = 'neutral',
  children,
}: {
  tone?: OldTone | StatusTone;
  children: ReactNode;
}) {
  const style = statusTones.includes(tone) ? 'status-label' : 'status-badge';
  return <span className={`${style} ${style}--${tone}`}>{children}</span>;
}
