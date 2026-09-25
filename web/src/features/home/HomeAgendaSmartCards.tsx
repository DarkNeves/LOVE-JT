import {
  CalendarDays,
  ChevronRight,
  Clock,
  Heart,
  HeartHandshake,
  Sparkles,
  type LucideIcon
} from 'lucide-react';
import { memo, type CSSProperties, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';

import type { CalendarEvent } from '../../types/domain';
import {
  calculateCoupleAvailability,
  createLocalDayAvailabilityRange
} from '../../utils/coupleAvailability';
import { dateKeyInTimeZone } from '../../utils/date';
import { deriveBoundedAgendaOccurrenceDataset } from '../agenda/agendaOccurrenceSelectors';
import { eventCategoryDetails } from '../agenda/AgendaEventVisual';
import { useSessionBootstrap } from '../auth/SessionBootstrapProvider';
import {
  selectHomeAgendaSmartCards,
  type HomeAgendaSmartCard,
  type HomeAgendaSmartCardTarget
} from './homeAgendaCardSelector';

interface HomeAgendaSmartCardsProps {
  events?: CalendarEvent[] | null;
  eventsWindowEnd: string;
}

const EMPTY_EVENTS: CalendarEvent[] = [];

function useMinuteReferenceTime() {
  const [referenceTime, setReferenceTime] = useState(() => new Date());

  useEffect(() => {
    let timer = 0;
    const schedule = () => {
      const delay = 60_000 - (Date.now() % 60_000) + 50;
      timer = window.setTimeout(() => {
        setReferenceTime(new Date());
        schedule();
      }, delay);
    };
    const refreshWhenVisible = () => {
      if (document.visibilityState === 'visible') setReferenceTime(new Date());
    };
    schedule();
    document.addEventListener('visibilitychange', refreshWhenVisible);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', refreshWhenVisible);
    };
  }, []);

  return referenceTime;
}

function cardIcon(card: HomeAgendaSmartCard): { Icon: LucideIcon; color?: string } {
  if (card.target.kind === 'event') {
    const category = eventCategoryDetails(card.target.event.category_id);
    return { Icon: category.Icon, color: category.color };
  }
  if (card.kind === 'free-now') return { Icon: HeartHandshake };
  if (card.kind === 'free-later' || card.kind === 'outside-useful-hours') return { Icon: Clock };
  if (card.kind === 'special-date') return { Icon: Sparkles };
  if (card.kind === 'plan-together') return { Icon: Heart };
  return { Icon: CalendarDays };
}

function cardNavigation(target: HomeAgendaSmartCardTarget) {
  if (target.kind === 'event') {
    const eventDate = dateKeyInTimeZone(target.event.start_time, target.event.start_timezone);
    return {
      to: `/app/agenda?event=${encodeURIComponent(target.event.source_event_id || target.event.id)}`,
      state: {
        openAgendaEvent: target.event,
        agendaDate: eventDate,
        agendaMode: 'day'
      }
    };
  }
  return {
    to: '/app/agenda',
    state: {
      agendaDate: target.localDate,
      agendaMode: target.kind
    }
  };
}

export const HomeAgendaSmartCards = memo(function HomeAgendaSmartCards({
  events,
  eventsWindowEnd
}: HomeAgendaSmartCardsProps) {
  const { room, user } = useSessionBootstrap();
  const referenceTime = useMinuteReferenceTime();
  const timezone = user?.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  const today = dateKeyInTimeZone(referenceTime.toISOString(), timezone);
  const dayRange = useMemo(
    () => createLocalDayAvailabilityRange(today, timezone),
    [timezone, today]
  );
  const memberUserIds = useMemo(
    () => [room?.user_1, room?.user_2].filter((value): value is string => Boolean(value)),
    [room?.user_1, room?.user_2]
  );
  const safeEvents = Array.isArray(events) ? events : EMPTY_EVENTS;
  const occurrenceDataset = useMemo(() => {
    try {
      if (!dayRange) return null;
      const rangeStart = new Date(dayRange.start).getTime();
      const rangeEnd = new Date(dayRange.end).getTime();
      const derivationReference = new Date(rangeStart + (rangeEnd - rangeStart) / 2);
      const boundedEnd = new Date(eventsWindowEnd);
      if (Number.isNaN(boundedEnd.getTime())) return null;
      return deriveBoundedAgendaOccurrenceDataset(safeEvents, derivationReference, boundedEnd);
    } catch {
      return null;
    }
  }, [dayRange, eventsWindowEnd, safeEvents]);
  const availability = useMemo(() => {
    try {
      if (!dayRange || !occurrenceDataset) return null;
      return calculateCoupleAvailability({
        dataset: { kind: 'occurrences', occurrences: occurrenceDataset.periodOccurrences },
        memberUserIds,
        range: dayRange,
        referenceTime: referenceTime.toISOString()
      });
    } catch {
      return null;
    }
  }, [dayRange, memberUserIds, occurrenceDataset, referenceTime]);
  const cards = useMemo(() => {
    try {
      if (!availability || !occurrenceDataset) return [];
      return selectHomeAgendaSmartCards({
        occurrences: occurrenceDataset.candidateOccurrences,
        availability,
        referenceTime,
        timezone
      });
    } catch {
      return [];
    }
  }, [availability, occurrenceDataset, referenceTime, timezone]);

  if (!cards.length) {
    return (
      <div className="home-agenda-smart-empty" role="status">
        <CalendarDays size={19} aria-hidden="true" />
        <span>Resumo da Agenda indisponível neste momento.</span>
      </div>
    );
  }

  return (
    <div className="home-agenda-smart-list">
      {cards.map((card) => {
        const { Icon, color } = cardIcon(card);
        const navigation = cardNavigation(card.target);
        const style = color ? { '--home-agenda-card-accent': color } as CSSProperties : undefined;
        return (
          <Link
            key={card.id}
            className={`home-agenda-smart-card is-${card.kind}`}
            to={navigation.to}
            state={navigation.state}
            style={style}
            aria-label={`${card.eyebrow}: ${card.title}`}
          >
            <span className="home-agenda-smart-card__icon" aria-hidden="true"><Icon size={18} /></span>
            <span className="home-agenda-smart-card__content">
              <small>{card.eyebrow}</small>
              <strong>{card.title}</strong>
              <span>{card.detail}</span>
              {card.support ? <em>{card.support}</em> : null}
            </span>
            <ChevronRight size={17} aria-hidden="true" />
          </Link>
        );
      })}
    </div>
  );
});
