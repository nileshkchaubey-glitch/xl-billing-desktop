import { usePageMemory } from '../../app/pageMemory';
import { todayInIndia } from '../../lib/money';

export const CUSTOM_DATES = 'Custom dates';

/** Date presets shared by every register: [label, from, to] as YYYY-MM-DD, '' means open. */
export function registerDatePresets(
  today = todayInIndia(),
): [string, string, string][] {
  const previous = new Date(`${today}T12:00:00Z`);
  previous.setUTCDate(previous.getUTCDate() - 1);
  const yesterday = previous.toISOString().slice(0, 10);
  const monthStart = `${today.slice(0, 7)}-01`;
  return [
    ['All dates', '', ''],
    ['Today', today, today],
    ['Yesterday', yesterday, yesterday],
    ['This month', monthStart, today],
  ];
}

/** Date range state for a register: preset label, From and To. */
export function useRegisterDateRange(onChange?: () => void, page?: string) {
  // With a page name the range is remembered while the app is open (#77).
  const [preset, setPreset] = usePageMemory(page, 'datePreset', 'All dates');
  const [from, setFrom] = usePageMemory(page, 'dateFrom', '');
  const [to, setTo] = usePageMemory(page, 'dateTo', '');
  const presets = registerDatePresets();
  return {
    preset,
    from,
    to,
    presets,
    invalid: Boolean(from && to && from > to),
    /** Chooses a preset by label; returns false for an unknown label (custom dates). */
    choose(label: string) {
      const match = presets.find(([name]) => name === label);
      if (!match) {
        setPreset(CUSTOM_DATES);
        return false;
      }
      setPreset(match[0]);
      setFrom(match[1]);
      setTo(match[2]);
      onChange?.();
      return true;
    },
    setFrom(value: string) {
      setPreset(CUSTOM_DATES);
      setFrom(value);
      onChange?.();
    },
    setTo(value: string) {
      setPreset(CUSTOM_DATES);
      setTo(value);
      onChange?.();
    },
    clear() {
      setPreset('All dates');
      setFrom('');
      setTo('');
    },
    contains(date: string) {
      return (!from || date >= from) && (!to || date <= to);
    },
  };
}
