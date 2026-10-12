import { localDateInputValue, parseDateOnly } from '../../utils/date';

/** Local date-only values, including adjacent days. Never round-trip a selected day through UTC. */
export function financeCalendarDays(month: string) {
  const parsed = parseDateOnly(month);
  if (!parsed) return [];
  const first = new Date(parsed.year, parsed.month - 1, 1, 12);
  const offset = first.getDay();
  return Array.from({ length: 42 }, (_, index) => {
    const date = new Date(parsed.year, parsed.month - 1, index - offset + 1, 12);
    return { value: localDateInputValue(date), day: date.getDate(), inMonth: date.getMonth() === parsed.month - 1 };
  });
}
