/** "1 bill", "2 bills". */
export const countText = (count: number, word: string) =>
  `${count} ${word}${count === 1 ? '' : 's'}`;

export const trendFormats = ['Line', 'Bar', 'Table'] as const;
export type TrendFormat = (typeof trendFormats)[number];

export const optionalSections = [
  { key: 'trend', label: 'Show Sales trend' },
  { key: 'insights', label: 'Show dues to follow up' },
  { key: 'recent', label: 'Show last bills' },
] as const;

export type DashboardPresentation = {
  format: TrendFormat;
} & Record<(typeof optionalSections)[number]['key'], boolean>;

export const defaultPresentation: DashboardPresentation = {
  format: 'Line',
  trend: true,
  insights: true,
  recent: true,
};
