/** "1 bill", "2 bills". */
export const countText = (count: number, word: string) =>
  `${count} ${word}${count === 1 ? '' : 's'}`;

export const trendFormats = ['Bar', 'Line', 'Table'] as const;
export type TrendFormat = (typeof trendFormats)[number];

/** Parts of Home that can be off, with the same names and order as on Home. */
export const optionalSections = [
  { key: 'trend', label: 'Sales trend', text: 'The chart of each day' },
  { key: 'recent', label: 'Last bills', text: 'The newest 5 bills' },
  { key: 'plan', label: 'Planner', text: 'Your jobs to tick and short notes' },
  {
    key: 'insights',
    label: 'Ask for payment',
    text: 'Late parties and big dues, with a reminder to copy',
  },
  { key: 'stock', label: 'Stock', text: 'Short and low items' },
] as const;

export type DashboardPresentation = {
  format: TrendFormat;
} & Record<(typeof optionalSections)[number]['key'], boolean>;

export const defaultPresentation: DashboardPresentation = {
  format: 'Bar',
  trend: true,
  plan: true,
  insights: true,
  recent: true,
  stock: true,
};
