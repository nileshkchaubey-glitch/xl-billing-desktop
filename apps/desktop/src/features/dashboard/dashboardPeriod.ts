import type { DashboardPeriod } from '../../../../../packages/contracts';
import { todayInIndia } from '../../lib/money';

export const periodPresets = [
  'Today',
  'Yesterday',
  'This week',
  'This month',
  'Previous month',
  'This year',
  'Previous year',
  'Financial year',
  'Custom range',
] as const;
export type PeriodPreset = (typeof periodPresets)[number];
export interface PeriodSelection extends DashboardPeriod {
  preset: PeriodPreset;
}

function date(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const parsed = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === value
    ? parsed
    : null;
}
function iso(value: Date): string {
  return value.toISOString().slice(0, 10);
}
function day(year: number, month: number, n: number): string {
  return iso(new Date(Date.UTC(year, month, n)));
}

export function periodError(period: DashboardPeriod): string | null {
  const from = date(period.fromDate),
    to = date(period.toDate);
  if (!from || !to) return 'Enter real From and To dates.';
  if (from.getUTCFullYear() < 1900 || to.getUTCFullYear() > 9998)
    return 'Dates must be between 1900 and 9998.';
  if (from > to) return 'From date must be on or before To date.';
  if ((to.getTime() - from.getTime()) / 86400000 > 365)
    return 'Choose a range of at most 366 days.';
  return null;
}

export function presetPeriod(
  preset: Exclude<PeriodPreset, 'Custom range'>,
  today = todayInIndia(),
): PeriodSelection {
  const current = date(today);
  if (!current) throw new Error('Current India date is invalid');
  const year = current.getUTCFullYear(),
    month = current.getUTCMonth();
  let fromDate = today,
    toDate = today;
  switch (preset) {
    case 'Yesterday':
      fromDate = toDate = day(year, month, current.getUTCDate() - 1);
      break;
    case 'This week':
      fromDate = day(
        year,
        month,
        current.getUTCDate() - ((current.getUTCDay() + 6) % 7),
      );
      break;
    case 'This month':
      fromDate = day(year, month, 1);
      break;
    case 'Previous month':
      fromDate = day(year, month - 1, 1);
      toDate = day(year, month, 0);
      break;
    case 'This year':
      fromDate = day(year, 0, 1);
      break;
    case 'Previous year':
      fromDate = day(year - 1, 0, 1);
      toDate = day(year - 1, 11, 31);
      break;
    case 'Financial year':
      fromDate = day(month < 3 ? year - 1 : year, 3, 1);
      break;
  }
  return { preset, fromDate, toDate };
}

export function periodDate(value: string): string {
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${value}T00:00:00Z`));
}
export function periodLabel(period: DashboardPeriod): string {
  return `${periodDate(period.fromDate)} – ${periodDate(period.toDate)}`;
}

export const comparisonModes = [
  'Off',
  'Previous period',
  'Same period last year',
  'Custom range',
] as const;
export type ComparisonMode = (typeof comparisonModes)[number];
export interface ComparisonSelection {
  mode: ComparisonMode;
  custom: DashboardPeriod | null;
}
export const defaultComparison: ComparisonSelection = {
  mode: 'Previous period',
  custom: null,
};

export function periodDays(period: DashboardPeriod): number {
  return (
    Math.round(
      (new Date(`${period.toDate}T00:00:00Z`).getTime() -
        new Date(`${period.fromDate}T00:00:00Z`).getTime()) /
        86400000,
    ) + 1
  );
}
export function shiftDays(value: string, count: number): string {
  const parsed = date(value);
  if (!parsed) throw new Error('Invalid period date');
  parsed.setUTCDate(parsed.getUTCDate() + count);
  return iso(parsed);
}
function previousYear(value: string): string {
  const parsed = date(value);
  if (!parsed) throw new Error('Invalid period date');
  const year = parsed.getUTCFullYear() - 1,
    month = parsed.getUTCMonth();
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return day(year, month, Math.min(parsed.getUTCDate(), lastDay));
}

export function comparisonPeriod(
  selection: PeriodSelection,
  comparison: ComparisonSelection,
): DashboardPeriod | null {
  if (comparison.mode === 'Off') return null;
  if (comparison.mode === 'Custom range') return comparison.custom;
  if (comparison.mode === 'Same period last year')
    return {
      fromDate: previousYear(selection.fromDate),
      toDate: previousYear(selection.toDate),
    };
  const from = date(selection.fromDate);
  if (!from) throw new Error('Invalid period date');
  const year = from.getUTCFullYear(),
    month = from.getUTCMonth();
  switch (selection.preset) {
    case 'This week':
      return {
        fromDate: shiftDays(selection.fromDate, -7),
        toDate: shiftDays(selection.fromDate, -1),
      };
    case 'This month':
    case 'Previous month':
      return { fromDate: day(year, month - 1, 1), toDate: day(year, month, 0) };
    case 'This year':
    case 'Previous year':
      return { fromDate: day(year - 1, 0, 1), toDate: day(year - 1, 11, 31) };
    case 'Financial year':
      return { fromDate: day(year - 1, 3, 1), toDate: day(year, 3, 0) };
    default:
      return {
        fromDate: shiftDays(selection.fromDate, -periodDays(selection)),
        toDate: shiftDays(selection.fromDate, -1),
      };
  }
}

/** What Home calls the chosen period and the time it is compared with. */
export type PeriodNames = { now: string; before: string };
const previousNames: Record<PeriodPreset, string> = {
  Today: 'Yesterday',
  Yesterday: 'The day before',
  'This week': 'Last week',
  'This month': 'Last month',
  'Previous month': 'The month before',
  'This year': 'Last year',
  'Previous year': 'The year before',
  'Financial year': 'Last financial year',
  'Custom range': 'The time before',
};
export function periodNames(
  preset: PeriodPreset,
  mode: ComparisonMode,
): PeriodNames {
  return {
    now: preset === 'Custom range' ? 'Chosen dates' : preset,
    before:
      mode === 'Previous period'
        ? previousNames[preset]
        : mode === 'Same period last year'
          ? 'The same dates last year'
          : 'The other dates',
  };
}

export function benchmarkTitle(
  preset: PeriodPreset,
  mode: ComparisonMode,
): string {
  if (mode !== 'Previous period')
    return mode === 'Same period last year'
      ? "Last year's selected sales benchmark"
      : 'Selected comparison sales benchmark';
  switch (preset) {
    case 'This week':
      return "Last week's sales benchmark";
    case 'This month':
      return "Last month's sales benchmark";
    case 'This year':
      return "Last year's sales benchmark";
    case 'Financial year':
      return 'Previous financial year sales benchmark';
    default:
      return 'Previous period sales benchmark';
  }
}
export function comparisonCaption(
  selection: PeriodSelection,
  mode: ComparisonMode,
  baseline: DashboardPeriod,
): string {
  const scope =
    mode === 'Previous period' && selection.preset === 'This week'
      ? 'This week so far vs full last week'
      : mode === 'Previous period' &&
          ['This month', 'This year', 'Financial year'].includes(
            selection.preset,
          )
        ? `${selection.preset} so far vs full previous period`
        : 'Selected period vs comparison period';
  return `${scope} · ${periodDays(selection)} days vs ${periodDays(baseline)} days`;
}
