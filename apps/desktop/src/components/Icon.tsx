export type IconName =
  | 'dashboard'
  | 'plus'
  | 'sales'
  | 'payments'
  | 'reports'
  | 'parties'
  | 'items'
  | 'settings'
  | 'import'
  | 'archive'
  | 'trash'
  | 'search'
  | 'columns'
  | 'more'
  | 'arrow-up'
  | 'grip'
  | 'arrow-down'
  | 'sort'
  | 'calendar'
  | 'chevron-down'
  | 'sidebar'
  | 'expand'
  | 'check'
  | 'download'
  | 'print'
  | 'filter'
  | 'eye'
  | 'eye-off';

const paths: Record<IconName, string> = {
  dashboard: 'M3 3h7v7H3V3Zm11 0h7v7h-7V3ZM3 14h7v7H3v-7Zm11 0h7v7h-7v-7Z',
  plus: 'M12 5v14M5 12h14',
  sales: 'M5 3h14v18l-3-2-4 2-4-2-3 2V3Zm4 5h6M9 12h6',
  payments: 'M3 6h18v13H3V6Zm0 4h18M7 15h3',
  reports: 'M4 3v18h17M9 16v-5M14 16V7M19 16V4',
  parties:
    'M16 21v-3a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v3M20 21v-3a4 4 0 0 0-3-3.87M9 10a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm8-7.87a4 4 0 0 1 0 7.75',
  items: 'm12 3 9 5-9 5-9-5 9-5Zm-9 5v9l9 5 9-5V8M12 13v9M7.5 5.5l9 5',
  settings: 'M4 6h16M4 12h16M4 18h16M8 3v6M16 9v6M9 15v6',
  import: 'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',
  archive: 'M3 3h18v5H3V3Zm2 5v13h14V8M9 12h6',
  trash: 'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7',
  search: 'M21 21l-5-5M10.5 18a7.5 7.5 0 1 0 0-15 7.5 7.5 0 0 0 0 15Z',
  columns: 'M3 4h18v16H3V4Zm6 0v16M15 4v16',
  more: 'M5 11v2M12 11v2M19 11v2',
  download: 'M12 3v12m-5-5 5 5 5-5M5 21h14',
  print: 'M7 8V3h10v5M7 17H4v-7h16v7h-3M7 14h10v7H7v-7Z',
  filter: 'M4 5h16l-6 7v6l-4 2v-8L4 5Z',
  grip: 'M6 9h.01M12 9h.01M18 9h.01M6 15h.01M12 15h.01M18 15h.01',
  'arrow-up': 'm7 10 5-5 5 5M12 5v14',
  'arrow-down': 'm7 14 5 5 5-5M12 5v14',
  sort: 'm8 9 4-4 4 4m-8 6 4 4 4-4',
  calendar: 'M4 6h16v14H4V6Zm0 4h16M8 3v6m8-6v6',
  'chevron-down': 'm6 9 6 6 6-6',
  sidebar: 'M3 4h18v16H3V4Zm6 0v16',
  expand: 'M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5',
  check: 'm5 12 4 4L19 6',
  eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Zm10 3a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z',
  'eye-off':
    'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Zm10 3a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM4 4l16 16',
};

export function Icon({
  name,
  className = '',
}: {
  name: IconName;
  className?: string;
}) {
  return (
    <svg
      className={`ui-icon ${className}`}
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d={paths[name]} />
    </svg>
  );
}
