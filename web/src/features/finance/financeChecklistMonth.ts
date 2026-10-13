import { dateKeyInTimeZone, formatDateOnly } from '../../utils/date';
export function currentChecklistMonth(now = new Date()) {
  return `${dateKeyInTimeZone(now.toISOString(), 'America/Manaus').slice(0, 7)}-01`;
}
export function shiftChecklistMonth(month: string, offset: number) {
  const [year, value] = month.split('-').map(Number);
  const index = year * 12 + value - 1 + offset;
  const nextYear = Math.floor(index / 12);
  if (nextYear < 1000 || nextYear > 9999) return month;
  return `${nextYear}-${String(index % 12 + 1).padStart(2, '0')}-01`;
}
export function checklistMonthLabel(month: string) { return formatDateOnly(month, { day: undefined, month: 'long', year: 'numeric' }); }
