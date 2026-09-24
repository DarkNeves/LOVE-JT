interface DateOnly {
  year: number;
  month: number;
  day: number;
}

export function daysInMonth(year: number, month: number) {
  if (month === 2) {
    const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
    return leap ? 29 : 28;
  }
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

export function parseDateOnly(value?: string | null): DateOnly | null {
  const match = value?.trim().match(/^(\d{4})-(\d{2})-(\d{2})(?:T.*)?$/);
  if (!match) return null;
  const parsed = { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) };
  if (
    parsed.year < 1000 ||
    parsed.month < 1 ||
    parsed.month > 12 ||
    parsed.day < 1 ||
    parsed.day > daysInMonth(parsed.year, parsed.month)
  ) {
    return null;
  }
  return parsed;
}

function compareDates(left: DateOnly, right: DateOnly) {
  return left.year - right.year || left.month - right.month || left.day - right.day;
}

function addMonthsClamped(value: DateOnly, monthsToAdd: number): DateOnly {
  const monthIndex = value.year * 12 + value.month - 1 + monthsToAdd;
  const year = Math.floor(monthIndex / 12);
  const month = ((monthIndex % 12) + 12) % 12 + 1;
  return { year, month, day: Math.min(value.day, daysInMonth(year, month)) };
}

function epochDay(value: DateOnly) {
  return Math.floor(Date.UTC(value.year, value.month - 1, value.day) / 86_400_000);
}

function calendarDifference(start: DateOnly, end: DateOnly) {
  let months = (end.year - start.year) * 12 + end.month - start.month;
  let anchor = addMonthsClamped(start, months);
  if (compareDates(anchor, end) > 0) {
    months -= 1;
    anchor = addMonthsClamped(start, months);
  }
  return { months, days: epochDay(end) - epochDay(anchor) };
}

function formatDuration(months: number, days: number) {
  const parts: string[] = [];
  if (months > 0) parts.push(`${months.toLocaleString('pt-BR')} ${months === 1 ? 'mês' : 'meses'}`);
  if (days > 0 || months === 0) parts.push(`${days.toLocaleString('pt-BR')} ${days === 1 ? 'dia' : 'dias'}`);
  return parts.join(' e ');
}

export function getRelationshipDetails(value?: string | null) {
  const startDate = parseDateOnly(value);
  if (!startDate) return null;
  const now = new Date();
  const today = { year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate() };
  const isFuture = compareDates(startDate, today) > 0;
  const start = isFuture ? today : startDate;
  const end = isFuture ? startDate : today;
  const { months, days } = calendarDifference(start, end);
  const formattedDate = new Intl.DateTimeFormat('pt-BR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC'
  }).format(new Date(Date.UTC(startDate.year, startDate.month - 1, startDate.day)));
  return { duration: formatDuration(months, days), formattedDate, isFuture };
}

export function formatDateOnly(value?: string | null, options?: Intl.DateTimeFormatOptions) {
  const parsed = parseDateOnly(value);
  if (!parsed) return null;
  return new Intl.DateTimeFormat('pt-BR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
    ...options
  }).format(new Date(Date.UTC(parsed.year, parsed.month - 1, parsed.day)));
}

export function formatDateOnlyNumeric(value?: string | null) {
  const parsed = parseDateOnly(value);
  if (!parsed) return null;
  return `${String(parsed.day).padStart(2, '0')}/${String(parsed.month).padStart(2, '0')}/${parsed.year}`;
}

export function formatEventDate(value: string, timezone?: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return { dateLabel: 'Data indisponível', timeLabel: '' };
  const dateOptions: Intl.DateTimeFormatOptions = {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    ...(date.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}),
    ...(timezone ? { timeZone: timezone } : {})
  };
  const timeOptions: Intl.DateTimeFormatOptions = {
    hour: '2-digit',
    minute: '2-digit',
    ...(timezone ? { timeZone: timezone } : {})
  };
  try {
    return {
      dateLabel: new Intl.DateTimeFormat('pt-BR', dateOptions).format(date),
      timeLabel: new Intl.DateTimeFormat('pt-BR', timeOptions).format(date)
    };
  } catch {
    delete dateOptions.timeZone;
    delete timeOptions.timeZone;
    return {
      dateLabel: new Intl.DateTimeFormat('pt-BR', dateOptions).format(date),
      timeLabel: new Intl.DateTimeFormat('pt-BR', timeOptions).format(date)
    };
  }
}

export function localDateInputValue(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function localTimeInputValue(date: Date) {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

export function combineLocalDateTime(dateValue: string, timeValue: string) {
  const date = new Date(`${dateValue}T${timeValue}:00`);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function dateTimeInputValuesInTimeZone(value: string, timezone?: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
      ...(timezone ? { timeZone: timezone } : {})
    }).formatToParts(date);
    const part = (type: Intl.DateTimeFormatPartTypes) =>
      parts.find((item) => item.type === type)?.value ?? '';
    const inputDate = `${part('year')}-${part('month')}-${part('day')}`;
    const inputTime = `${part('hour')}:${part('minute')}`;
    return parseDateOnly(inputDate) && /^\d{2}:\d{2}$/.test(inputTime)
      ? { date: inputDate, time: inputTime }
      : null;
  } catch {
    return { date: localDateInputValue(date), time: localTimeInputValue(date) };
  }
}

function timeZoneOffset(value: Date, timezone: string) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
    timeZone: timezone
  }).formatToParts(value);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((item) => item.type === type)?.value ?? 0);
  const represented = Date.UTC(
    part('year'),
    part('month') - 1,
    part('day'),
    part('hour'),
    part('minute'),
    part('second')
  );
  return represented - value.getTime();
}

/** Converts a wall-clock value in an IANA timezone into its canonical instant. */
export function dateTimeInTimeZone(dateValue: string, timeValue: string, timezone: string) {
  const date = parseDateOnly(dateValue);
  const timeMatch = timeValue.match(/^(\d{2}):(\d{2})$/);
  if (!date || !timeMatch) return null;
  const hour = Number(timeMatch[1]);
  const minute = Number(timeMatch[2]);
  if (hour > 23 || minute > 59) return null;

  try {
    const wallClock = Date.UTC(date.year, date.month - 1, date.day, hour, minute, 0);
    let instant = new Date(wallClock);
    instant = new Date(wallClock - timeZoneOffset(instant, timezone));
    instant = new Date(wallClock - timeZoneOffset(instant, timezone));
    const roundTrip = dateTimeInputValuesInTimeZone(instant.toISOString(), timezone);
    return roundTrip?.date === dateValue && roundTrip.time === timeValue ? instant : null;
  } catch {
    return null;
  }
}

export function dateKeyInTimeZone(value: string, timezone?: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  try {
    const parts = new Intl.DateTimeFormat('en', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      ...(timezone ? { timeZone: timezone } : {})
    }).formatToParts(date);
    const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? '';
    return `${get('year')}-${get('month')}-${get('day')}`;
  } catch {
    return localDateInputValue(date);
  }
}
