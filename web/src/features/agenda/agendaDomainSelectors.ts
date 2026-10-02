import type { AppUser, CalendarEvent, CouplePost, Room } from '../../types/domain';
import { dateKeyInTimeZone, dateTimeInTimeZone, parseDateOnly } from '../../utils/date';
import { expandCalendarEventOccurrences, type CalendarEventOccurrence } from '../../utils/eventRecurrence';
import type { AgendaFilterId } from './AgendaShell';

/** Read-only presentation reference, never saved or sent to availability. */
export interface AgendaSpecialDate {
  kind: 'special-date';
  id: string;
  date: string;
  title: string;
  categoryId: 'anniversary' | 'birthday';
  source: { kind: 'relationship'; roomId: string } | { kind: 'profile'; userId: string };
}

interface SpecialDateInput {
  room: Room | null;
  user: AppUser | null;
  partner: AppUser | null;
  start: Date;
  end: Date;
  timezone: string;
  events: readonly CalendarEventOccurrence[];
}

export function deriveAgendaSpecialDates({ room, user, partner, start, end, timezone, events }: SpecialDateInput) {
  if (!room || !Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || end <= start) return [];
  // All callers use bounded month/week/day or the existing 366-day List window.
  if (end.getTime() - start.getTime() > 375 * 86_400_000) return [];
  const sources: Array<{ value: string | null | undefined; item: Omit<AgendaSpecialDate, 'date'> }> = [{
    value: room.relationship_start_date,
    item: {
      kind: 'special-date', id: `relationship:${room.room_id}`, title: 'Aniversário do relacionamento',
      categoryId: 'anniversary', source: { kind: 'relationship', roomId: room.room_id }
    }
  }];
  const members = new Map([user, partner].filter((member): member is AppUser => Boolean(
    member && (member.user_id === room.user_1 || member.user_id === room.user_2)
  )).map((member) => [member.user_id, member]));
  for (const member of members.values()) {
    sources.push({
      value: member.birthdate,
      item: {
        kind: 'special-date', id: `birthday:${member.user_id}`,
        title: member.user_id === user?.user_id ? 'Seu aniversário' : `Aniversário de ${member.username || 'seu amor'}`,
        categoryId: 'birthday', source: { kind: 'profile', userId: member.user_id }
      }
    });
  }
  const result: AgendaSpecialDate[] = [];
  for (const { value, item } of sources) {
    const parsed = parseDateOnly(value);
    if (!parsed) continue;
    const date = `${parsed.year}-${String(parsed.month).padStart(2, '0')}-${String(parsed.day).padStart(2, '0')}`;
    // Noon keeps date-only origins valid through historical midnight DST gaps.
    const instant = dateTimeInTimeZone(date, '12:00', timezone);
    if (!instant) continue;
    // Only a transient seed for the EXISTING annual recurrence helper.
    // Consumers receive AgendaSpecialDate, never a CalendarEvent copy.
    const seed: CalendarEvent = {
      id: item.id, room_id: room.room_id, user_1: room.user_1, user_2: room.user_2 ?? null,
      scope: 'couple', owner_user_id: null, title: item.title,
      start_time: instant.toISOString(), start_timezone: timezone, end_time: null, end_timezone: null,
      all_day: true, category_id: item.categoryId, status: 'scheduled',
      recurrence: { frequency: 'yearly', interval: 1, weekdays: [], until: null, count: null, rule: null }
    };
    for (const occurrence of expandCalendarEventOccurrences([seed], start, end, { maxOccurrences: 4 })) {
      const occurrenceDate = dateKeyInTimeZone(occurrence.start_time, timezone);
      // No persisted source link exists. Prefer a real, visible celebration
      // in the same category/date over adding a second visual marker.
      const represented = events.some((event) => (
        event.status !== 'cancelled' && event.category_id === item.categoryId
        && dateKeyInTimeZone(event.start_time, event.start_timezone) === occurrenceDate
        && (event.scope === 'couple' || (item.source.kind === 'profile' && event.owner_user_id === item.source.userId))
      ));
      if (!represented) result.push({ ...item, id: `${item.id}:${occurrenceDate}`, date: occurrenceDate });
    }
  }
  return result.sort((left, right) => left.date.localeCompare(right.date) || left.id.localeCompare(right.id));
}

export function filterAgendaSpecialDates(items: readonly AgendaSpecialDate[], filter: AgendaFilterId) {
  return filter === 'all' || filter === 'couple' || filter === 'special' ? items : [];
}

export function agendaSpecialDatePath(item: AgendaSpecialDate) {
  return item.source.kind === 'relationship'
    ? '/app/profile?section=relationship'
    : `/app/profile?person=${encodeURIComponent(item.source.userId)}`;
}

export function groupAgendaMemories(items: readonly CouplePost[], today: string) {
  const grouped = new Map<string, CouplePost[]>();
  for (const post of items) {
    // Legacy undated posts stay in Memories; created_at is not a moment date.
    const date = post.moment_date;
    if (!date || !parseDateOnly(date) || date >= today) continue;
    const day = grouped.get(date) ?? [];
    day.push(post);
    grouped.set(date, day);
  }
  return grouped;
}
