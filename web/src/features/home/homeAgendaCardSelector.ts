import { SPECIAL_DATE_CATEGORY_IDS } from '../agenda/AgendaEventVisual';
import {
  groupUpcomingAgendaOccurrences,
  isUpcomingAgendaOccurrence
} from '../agenda/agendaOccurrenceSelectors';
import { eventBlocksCoupleAvailability } from '../../utils/coupleAvailability';
import { getEventCategory } from '../../utils/calendarEvent';
import { dateKeyInTimeZone, formatDateOnly, formatEventDate } from '../../utils/date';
import type { CoupleAvailabilityResult, SharedFreeWindow } from '../../utils/coupleAvailability';
import type { CalendarEventOccurrence } from '../../utils/eventRecurrence';
import type { AgendaSpecialDate } from '../agenda/agendaDomainSelectors';

const IMMINENT_COUPLE_EVENT_MS = 6 * 60 * 60 * 1000;

export type HomeAgendaSmartCardKind =
  | 'next-moment'
  | 'free-now'
  | 'free-later'
  | 'no-free-window'
  | 'outside-useful-hours'
  | 'today'
  | 'week'
  | 'special-date'
  | 'plan-together';

export type HomeAgendaSmartCardTarget =
  | { kind: 'event'; event: CalendarEventOccurrence }
  | { kind: 'special-date'; item: AgendaSpecialDate }
  | { kind: 'day' | 'week'; localDate: string };

export interface HomeAgendaSmartCard {
  id: string;
  kind: HomeAgendaSmartCardKind;
  priority: number;
  eyebrow: string;
  title: string;
  detail: string;
  support?: string;
  target: HomeAgendaSmartCardTarget;
  representedOccurrenceIds: readonly string[];
}

export interface HomeAgendaSmartCardInput {
  occurrences: readonly CalendarEventOccurrence[];
  availability: CoupleAvailabilityResult;
  referenceTime: Date;
  timezone: string;
  maximumCards?: number;
  specialDates?: readonly AgendaSpecialDate[];
}

function formatTime(value: string, timezone: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  try {
    return new Intl.DateTimeFormat('pt-BR', {
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
      timeZone: timezone
    }).format(date);
  } catch {
    return date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  }
}

function formatDuration(minutes: number) {
  const safeMinutes = Math.max(0, Math.floor(minutes));
  const hours = Math.floor(safeMinutes / 60);
  const remainingMinutes = safeMinutes % 60;
  if (!hours) return `${remainingMinutes} min`;
  if (!remainingMinutes) return `${hours}h`;
  return `${hours}h${String(remainingMinutes).padStart(2, '0')}`;
}

function windowDetail(window: SharedFreeWindow, timezone: string) {
  return `${formatTime(window.start, timezone)}–${formatTime(window.end, timezone)} · ${formatDuration(window.durationMinutes)}`;
}

function uniqueOccurrences(events: readonly CalendarEventOccurrence[]) {
  return [...new Map(events.map((event) => [event.occurrence_id, event])).values()];
}

function availabilityCard(
  availability: CoupleAvailabilityResult,
  timezone: string,
  today: string
): HomeAgendaSmartCard | null {
  if (availability.state === 'invalid-input') return null;

  if (availability.isUsefulFreeNow && availability.currentFreeWindow) {
    const window = availability.currentFreeWindow;
    return {
      id: `availability-now:${window.start}`,
      kind: 'free-now',
      priority: 96,
      eyebrow: 'OS DOIS LIVRES AGORA',
      title: 'Vocês estão livres agora',
      detail: `Até ${formatTime(window.end, timezone)} · ${formatDuration(window.remainingDurationMinutes)} disponíveis`,
      support: 'Uma janela útil para ficarem juntos.',
      target: { kind: 'day', localDate: window.localDate },
      representedOccurrenceIds: []
    };
  }

  if (availability.state === 'outside-useful-hours') {
    const next = availability.nextFreeWindow;
    return {
      id: `availability-outside:${today}`,
      kind: 'outside-useful-hours',
      priority: 94,
      eyebrow: 'DISPONIBILIDADE DE HOJE',
      title: 'Agora está fora do horário útil',
      detail: next
        ? `Próxima janela: ${windowDetail(next, timezone)}`
        : `As sugestões consideram ${availability.calculationRange.usefulDayStart}–${availability.calculationRange.usefulDayEnd}.`,
      support: 'Isso não significa que vocês estejam ocupados.',
      target: { kind: 'day', localDate: next?.localDate ?? today },
      representedOccurrenceIds: []
    };
  }

  if (availability.nextFreeWindow) {
    const window = availability.nextFreeWindow;
    return {
      id: `availability-next:${window.start}`,
      kind: 'free-later',
      priority: 93,
      eyebrow: 'PRÓXIMA JANELA LIVRE',
      title: `Vocês estarão livres às ${formatTime(window.start, timezone)}`,
      detail: windowDetail(window, timezone),
      support: 'Horário calculado pela agenda dos dois.',
      target: { kind: 'day', localDate: window.localDate },
      representedOccurrenceIds: []
    };
  }

  const onlyShortWindows = availability.state === 'only-short-windows';
  return {
    id: `availability-none:${today}`,
    kind: 'no-free-window',
    priority: 92,
    eyebrow: 'DISPONIBILIDADE DE HOJE',
    title: 'Sem tempo livre em comum hoje',
    detail: onlyShortWindows
      ? `Há somente intervalos menores que ${availability.calculationRange.minimumUsefulDurationMinutes} min.`
      : 'Não há outra janela útil no período considerado.',
    support: 'Abra o dia para conferir os compromissos.',
    target: { kind: 'day', localDate: today },
    representedOccurrenceIds: []
  };
}

function eventCard(
  event: CalendarEventOccurrence,
  referenceTime: Date
): HomeAgendaSmartCard {
  const formatted = formatEventDate(event.start_time, event.start_timezone);
  const start = new Date(event.start_time).getTime();
  const isHappening = start <= referenceTime.getTime()
    && Boolean(event.end_time && new Date(event.end_time).getTime() > referenceTime.getTime());
  const isImminent = start - referenceTime.getTime() <= IMMINENT_COUPLE_EVENT_MS;
  return {
    id: `next-moment:${event.occurrence_id}`,
    kind: 'next-moment',
    priority: isHappening ? 100 : isImminent ? 99 : 84,
    eyebrow: isHappening ? 'MOMENTO DO CASAL AGORA' : 'PRÓXIMO MOMENTO',
    title: event.title,
    detail: `${formatted.dateLabel} · ${event.all_day ? 'Dia inteiro' : formatted.timeLabel}`,
    support: getEventCategory(event.category_id).label,
    target: { kind: 'event', event },
    representedOccurrenceIds: [event.occurrence_id]
  };
}

/** Selects ranked contextual cards from canonical data. */
export function selectHomeAgendaSmartCards({
  occurrences,
  availability,
  referenceTime,
  timezone,
  specialDates = [],
  maximumCards = 3
}: HomeAgendaSmartCardInput): HomeAgendaSmartCard[] {
  const today = dateKeyInTimeZone(referenceTime.toISOString(), timezone);
  const upcoming = uniqueOccurrences(occurrences)
    .filter((event) => eventBlocksCoupleAvailability(event))
    .filter((event) => isUpcomingAgendaOccurrence(event, referenceTime))
    .sort((left, right) => (
      new Date(left.start_time).getTime() - new Date(right.start_time).getTime()
      || left.occurrence_id.localeCompare(right.occurrence_id)
    ));
  const grouped = groupUpcomingAgendaOccurrences(upcoming, referenceTime);
  const currentWeek = uniqueOccurrences([...grouped.today, ...grouped.tomorrow, ...grouped.week]);
  const nextCoupleEvent = upcoming.find((event) => event.scope === 'couple') ?? null;
  const candidates: HomeAgendaSmartCard[] = [];

  if (nextCoupleEvent) candidates.push(eventCard(nextCoupleEvent, referenceTime));
  const currentAvailabilityCard = availabilityCard(availability, timezone, today);
  if (currentAvailabilityCard) candidates.push(currentAvailabilityCard);

  const todayWithoutPrimary = grouped.today.filter(
    (event) => event.occurrence_id !== nextCoupleEvent?.occurrence_id
  );
  if (todayWithoutPrimary.length) {
    const shown = todayWithoutPrimary.slice(0, 3);
    candidates.push({
      id: `today:${today}`,
      kind: 'today',
      priority: 76,
      eyebrow: 'HOJE NA AGENDA',
      title: 'Hoje na agenda',
      detail: shown.map((event) => event.title).join(' · '),
      support: todayWithoutPrimary.length > shown.length
        ? `Mais ${todayWithoutPrimary.length - shown.length} na Agenda`
        : `${shown.length} ${shown.length === 1 ? 'item relevante' : 'itens relevantes'}.`,
      target: { kind: 'day', localDate: today },
      representedOccurrenceIds: shown.map((event) => event.occurrence_id)
    });
  }

  const nextSpecialDate = uniqueOccurrences(occurrences).filter((event) => (
    event.status !== 'cancelled' && event.status !== 'completed'
    && isUpcomingAgendaOccurrence(event, referenceTime)
  )).sort((left, right) => left.start_time.localeCompare(right.start_time)).find((event) => (
    SPECIAL_DATE_CATEGORY_IDS.has(event.category_id)
    && event.occurrence_id !== nextCoupleEvent?.occurrence_id
    && !grouped.today.some((todayEvent) => todayEvent.occurrence_id === event.occurrence_id)
  ));
  const nextDerivedSpecialDate = specialDates.find((item) => item.date >= today);
  const realSpecialDateKey = nextSpecialDate ? dateKeyInTimeZone(nextSpecialDate.start_time, nextSpecialDate.start_timezone) : null;
  const useDerivedSpecialDate = Boolean(nextDerivedSpecialDate && (!realSpecialDateKey || nextDerivedSpecialDate.date < realSpecialDateKey));
  if (useDerivedSpecialDate && nextDerivedSpecialDate) {
    candidates.push({
      id: `special:${nextDerivedSpecialDate.id}`, kind: 'special-date', priority: 70,
      eyebrow: 'PRÓXIMA DATA ESPECIAL', title: nextDerivedSpecialDate.title,
      detail: formatDateOnly(nextDerivedSpecialDate.date) ?? nextDerivedSpecialDate.date,
      support: getEventCategory(nextDerivedSpecialDate.categoryId).label,
      target: { kind: 'special-date', item: nextDerivedSpecialDate }, representedOccurrenceIds: []
    });
  } else if (nextSpecialDate) {
    const formatted = formatEventDate(nextSpecialDate.start_time, nextSpecialDate.start_timezone);
    candidates.push({
      id: `special:${nextSpecialDate.occurrence_id}`,
      kind: 'special-date',
      priority: 70,
      eyebrow: 'PRÓXIMA DATA ESPECIAL',
      title: nextSpecialDate.title,
      detail: `${formatted.dateLabel} · ${nextSpecialDate.all_day ? 'Dia inteiro' : formatted.timeLabel}`,
      support: getEventCategory(nextSpecialDate.category_id).label,
      target: { kind: 'event', event: nextSpecialDate },
      representedOccurrenceIds: [nextSpecialDate.occurrence_id]
    });
  }

  const laterThisWeek = uniqueOccurrences([...grouped.tomorrow, ...grouped.week])
    .filter((event) => (
      event.occurrence_id !== nextCoupleEvent?.occurrence_id
      && event.occurrence_id !== nextSpecialDate?.occurrence_id
    ));
  if (laterThisWeek.length >= 2) {
    candidates.push({
      id: `week:${today}`,
      kind: 'week',
      priority: 62,
      eyebrow: 'ESTA SEMANA',
      title: `${laterThisWeek.length} momentos nos próximos dias`,
      detail: laterThisWeek.slice(0, 2).map((event) => event.title).join(' · '),
      support: 'Veja a semana completa na Agenda.',
      target: { kind: 'week', localDate: today },
      representedOccurrenceIds: laterThisWeek.slice(0, 2).map((event) => event.occurrence_id)
    });
  }

  const planningWindow = availability.isUsefulFreeNow
    ? availability.currentFreeWindow
    : availability.nextFreeWindow;
  const planningDuration = availability.isUsefulFreeNow && availability.currentFreeWindow
    ? availability.currentFreeWindow.remainingDurationMinutes
    : planningWindow?.durationMinutes ?? 0;
  if (planningWindow && planningDuration >= 60 && currentWeek.length === 0) {
    candidates.push({
      id: `plan:${planningWindow.start}`,
      kind: 'plan-together',
      priority: 40,
      eyebrow: 'PLANEJEM ALGO JUNTOS',
      title: `Vocês têm ${formatDuration(planningDuration)} livres hoje`,
      detail: 'Que tal reservar esse tempo para vocês?',
      support: availability.isUsefulFreeNow
        ? `Até ${formatTime(planningWindow.end, timezone)}`
        : windowDetail(planningWindow, timezone),
      target: { kind: 'day', localDate: planningWindow.localDate },
      representedOccurrenceIds: []
    });
  }

  const limit = Math.min(4, Math.max(1, Math.floor(maximumCards)));
  return candidates
    .sort((left, right) => right.priority - left.priority || left.id.localeCompare(right.id))
    .slice(0, limit);
}
