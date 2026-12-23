import { useState } from 'react';
import type { DashboardPeriod } from '../../../../../packages/contracts';
import { DateInput } from '../../components/DateInput';
import { Button } from '../../components/FormControls';
import { Field } from '../../components/ui';
import { periodError } from './dashboardPeriod';

/** From and To for "Choose dates". Nothing changes on Home before Apply. */
export function DateRange({
  start,
  comparison = false,
  onApply,
  onCancel,
}: {
  start: DashboardPeriod;
  /** The dates of "Compare with", not of the period itself. */
  comparison?: boolean;
  onApply: (period: DashboardPeriod) => void;
  onCancel: () => void;
}) {
  const [range, setRange] = useState<DashboardPeriod>({
    fromDate: start.fromDate,
    toDate: start.toDate,
  });
  const [problem, setProblem] = useState<string | null>(null);
  const change = (next: Partial<DashboardPeriod>) => {
    setRange({ ...range, ...next });
    setProblem(null);
  };
  return (
    <form
      className="home-range"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        const wrong = periodError(range);
        setProblem(wrong);
        if (!wrong) onApply(range);
      }}
    >
      <Field label={comparison ? 'Comparison From' : 'From'} error={problem}>
        <DateInput
          min="1900-01-01"
          max="9998-12-31"
          value={range.fromDate}
          onChange={(fromDate) => change({ fromDate })}
        />
      </Field>
      <Field label={comparison ? 'Comparison To' : 'To'}>
        <DateInput
          min="1900-01-01"
          max="9998-12-31"
          value={range.toDate}
          onChange={(toDate) => change({ toDate })}
        />
      </Field>
      <Button kind="main" type="submit">
        {comparison ? 'Apply comparison' : 'Apply'}
      </Button>
      <Button onClick={onCancel}>
        {comparison ? 'Cancel comparison' : 'Cancel'}
      </Button>
    </form>
  );
}
