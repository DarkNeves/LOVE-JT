import {
  CalendarDays,
  ChevronRight,
  Clock,
  Heart,
  Sparkles,
  type LucideIcon
} from 'lucide-react';
import {
  memo,
  type CSSProperties,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState
} from 'react';
import { Link } from 'react-router-dom';

import { Modal } from '../../components/common/Modal';
import type { CalendarEvent } from '../../types/domain';
import {
  calculateCoupleAvailability,
  createLocalDayAvailabilityRange
} from '../../utils/coupleAvailability';
import { dateKeyInTimeZone } from '../../utils/date';
import {
  clearSessionDataByPrefix,
  loadSessionData,
  readSessionData
} from '../../utils/sessionDataCache';
import { useAppServices } from '../../services/AppServicesProvider';
import type { SharedAvailabilityBusyInterval } from '../../services/calendar';
import { deriveBoundedAgendaOccurrenceDataset } from '../agenda/agendaOccurrenceSelectors';
import { eventCategoryDetails } from '../agenda/AgendaEventVisual';
import { useSessionBootstrap } from '../auth/SessionBootstrapProvider';
import { agendaSpecialDatePath, deriveAgendaSpecialDates } from '../agenda/agendaDomainSelectors';
import {
  selectHomeAgendaSmartCards,
  type HomeAgendaSmartCard,
  type HomeAgendaSmartCardTarget
} from './homeAgendaCardSelector';

interface HomeAgendaSmartCardsProps {
  events?: CalendarEvent[] | null;
  eventsWindowEnd: string;
}

const HIDDEN_AVAILABILITY_KINDS = new Set<HomeAgendaSmartCard['kind']>([
  'free-now',
  'free-later',
  'no-free-window',
  'outside-useful-hours'
]);

const EMPTY_EVENTS: CalendarEvent[] = [];
type SharedAvailabilityState =
  | { status: 'loading'; intervals: null }
  | { status: 'ready'; intervals: SharedAvailabilityBusyInterval[] }
  | { status: 'error'; intervals: null };

function sharedAvailabilityCacheKey(
  roomId: string,
  range: { start: string; end: string; timezone: string }
) {
  return `agenda:shared-availability:${roomId}:${range.start}:${range.end}:${range.timezone}`;
}

function useSharedAvailabilityBusyIntervals(
  roomId: string | undefined,
  range: { start: string; end: string; timezone: string } | null
) {
  const { calendar } = useAppServices();
  const cacheKey = roomId && range ? sharedAvailabilityCacheKey(roomId, range) : '';
  const [result, setResult] = useState<SharedAvailabilityState>({ status: 'loading', intervals: null });
  const requestVersion = useRef(0);
  const load = useCallback(async (force: boolean) => {
    if (!roomId || !range || !cacheKey) return;
    const version = ++requestVersion.current;
    setResult((current) => current.status === 'ready'
      ? current
      : { status: 'loading', intervals: null });
    try {
      const next = await loadSessionData(
        cacheKey,
        () => calendar.listSharedAvailability(roomId, range),
        force
      );
      if (version === requestVersion.current) setResult({ status: 'ready', intervals: next });
    } catch {
      if (version === requestVersion.current) {
        setResult((current) => current.status === 'ready'
          ? current
          : { status: 'error', intervals: null });
      }
    }
  }, [cacheKey, calendar, range, roomId]);

  useEffect(() => {
    requestVersion.current += 1;
    if (!cacheKey) {
      setResult({ status: 'error', intervals: null });
      return;
    }
    const cached = readSessionData<SharedAvailabilityBusyInterval[]>(cacheKey);
    setResult(cached.hit
      ? { status: 'ready', intervals: cached.value }
      : { status: 'loading', intervals: null });
    void load(false);
    return () => {
      requestVersion.current += 1;
    };
  }, [cacheKey, load]);

  useEffect(() => {
    if (!roomId || !cacheKey) return;
    return calendar.subscribeToAvailabilityInvalidation(roomId, () => {
      clearSessionDataByPrefix(cacheKey);
      void load(true);
    });
  }, [cacheKey, calendar, load, roomId]);

  useEffect(() => {
    if (!cacheKey) return;
    const refreshOnFocus = () => {
      clearSessionDataByPrefix(cacheKey);
      void load(true);
    };
    window.addEventListener('focus', refreshOnFocus);
    return () => window.removeEventListener('focus', refreshOnFocus);
  }, [cacheKey, load]);

  return result;
}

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
  if (card.target.kind === 'special-date') {
    const category = eventCategoryDetails(card.target.item.categoryId);
    return { Icon: category.Icon, color: category.color };
  }
  if (card.target.kind === 'event') {
    const category = eventCategoryDetails(card.target.event.category_id);
    return { Icon: category.Icon, color: category.color };
  }
  if (card.kind === 'special-date') return { Icon: Sparkles };
  if (card.kind === 'plan-together') return { Icon: Heart };
  return { Icon: CalendarDays };
}

function cardNavigation(target: HomeAgendaSmartCardTarget) {
  if (target.kind === 'special-date') return { to: agendaSpecialDatePath(target.item), state: undefined };
  if (target.kind === 'event') {
    const eventDate = dateKeyInTimeZone(target.event.start_time, target.event.start_timezone);
    return {
      to: `/app/agenda?event=${encodeURIComponent(target.event.source_event_id || target.event.id)}`,
      state: {
        agendaOrigin: 'home',
        openAgendaEvent: target.event,
        agendaDate: eventDate,
        agendaMode: 'day'
      }
    };
  }
  return {
    to: '/app/agenda',
    state: {
      agendaOrigin: 'home',
      agendaDate: target.localDate,
      agendaMode: target.kind
    }
  };
}

export function specialDatePopupDetails(card: HomeAgendaSmartCard, today: string) {
  const target = card.target;
  const date = target.kind === 'special-date' ? target.item.date
    : target.kind === 'event' ? dateKeyInTimeZone(target.event.start_time, target.event.start_timezone) : null;
  if (!date) return null;
  const days = Math.max(0, Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000));
  const description = target.kind === 'special-date' && target.item.categoryId === 'anniversary'
      ? 'Mais um capítulo da história de vocês. Uma data para celebrar esse amor.'
      : 'Uma data cheia de carinho para celebrar e guardar no coração.';
  return {
    date, days, description,
    dateLabel: new Date(`${date}T12:00:00Z`).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }),
  };
}

export const HomeAgendaSmartCards = memo(function HomeAgendaSmartCards({
  events,
  eventsWindowEnd
}: HomeAgendaSmartCardsProps) {
  const { room, user, partner } = useSessionBootstrap();
  const referenceTime = useMinuteReferenceTime();
  const [specialDateCard, setSpecialDateCard] = useState<HomeAgendaSmartCard | null>(null);
  const timezone = user?.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  const today = dateKeyInTimeZone(referenceTime.toISOString(), timezone);
  const dayRange = useMemo(
    () => createLocalDayAvailabilityRange(today, timezone),
    [timezone, today]
  );
  const sharedAvailability = useSharedAvailabilityBusyIntervals(room?.room_id, dayRange);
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
      if (!dayRange || sharedAvailability.status !== 'ready') return null;
      return calculateCoupleAvailability({
        dataset: { kind: 'opaque-busy-intervals', intervals: sharedAvailability.intervals },
        memberUserIds,
        range: dayRange,
        referenceTime: referenceTime.toISOString()
      });
    } catch {
      return null;
    }
  }, [dayRange, memberUserIds, referenceTime, sharedAvailability]);
  const specialDates = useMemo(() => deriveAgendaSpecialDates({
    room, user, partner,
    start: new Date(dayRange?.start ?? referenceTime.toISOString()),
    end: new Date(eventsWindowEnd), timezone,
    events: occurrenceDataset?.candidateOccurrences ?? []
  }), [dayRange, eventsWindowEnd, occurrenceDataset, partner, referenceTime, room, timezone, user]);
  const rankedCards = useMemo(() => {
    try {
      if (!availability) return [];
      return selectHomeAgendaSmartCards({
        occurrences: occurrenceDataset?.candidateOccurrences ?? [],
        availability,
        referenceTime,
        timezone,
        specialDates,
        maximumCards: 4
      });
    } catch {
      return [];
    }
  }, [availability, occurrenceDataset, referenceTime, specialDates, timezone]);
  const cards = useMemo(
    () => rankedCards.filter((card) => !HIDDEN_AVAILABILITY_KINDS.has(card.kind)).slice(0, 3),
    [rankedCards]
  );

  if (sharedAvailability.status === 'loading') {
    return (
      <div className="home-agenda-smart-empty" role="status">
        <Clock size={19} aria-hidden="true" />
        <span>Preparando o resumo inteligente…</span>
      </div>
    );
  }

  if (!rankedCards.length) {
    return (
      <div className="home-agenda-smart-empty" role="status">
        <Sparkles size={19} aria-hidden="true" />
        <span>Resumo inteligente indisponível neste momento.</span>
      </div>
    );
  }

  if (!cards.length) {
    return (
      <div className="home-agenda-smart-empty" role="status">
        <Sparkles size={19} aria-hidden="true" />
        <span>Outros insights aparecerão aqui quando estiverem disponíveis.</span>
      </div>
    );
  }

  const specialDateDetails = specialDateCard ? specialDatePopupDetails(specialDateCard, today) : null;
  return (<>
    <div className="home-agenda-smart-list">
      {cards.map((card) => {
        const { Icon, color } = cardIcon(card);
        const navigation = cardNavigation(card.target);
        const style = color ? { '--home-agenda-card-accent': color } as CSSProperties : undefined;
        const content = <>
          <span className="home-agenda-smart-card__icon" aria-hidden="true"><Icon size={18} /></span>
          <span className="home-agenda-smart-card__content">
            <small>{card.eyebrow}</small><strong>{card.title}</strong><span>{card.detail}</span>
            {card.support ? <em>{card.support}</em> : null}
          </span>
          <ChevronRight size={17} aria-hidden="true" />
        </>;
        if (card.kind === 'special-date') return (
          <button key={card.id} type="button" className={`home-agenda-smart-card is-${card.kind}`}
            style={style} aria-label={`${card.eyebrow}: ${card.title}`} aria-haspopup="dialog"
            onClick={() => setSpecialDateCard(card)}>{content}</button>
        );
        return (
          <Link
            key={card.id}
            className={`home-agenda-smart-card is-${card.kind}`}
            to={navigation.to}
            state={navigation.state}
            style={style}
            aria-label={`${card.eyebrow}: ${card.title}`}
          >
            {content}
          </Link>
        );
      })}
    </div>
    <Modal isOpen={Boolean(specialDateCard && specialDateDetails)} onClose={() => setSpecialDateCard(null)}
      title={specialDateCard?.title ?? 'Nossa próxima data especial'} size="sm" motionPreset="fast"
      className="home-special-date-popup">
      {specialDateDetails ? <div className="home-special-date-popup__content">
        <span className="home-special-date-popup__heart" aria-hidden="true"><Heart size={25} /></span>
        <time dateTime={specialDateDetails.date}>{specialDateDetails.dateLabel}</time>
        <p>{specialDateDetails.description}</p>
        {Number.isFinite(specialDateDetails.days) ? <strong>{specialDateDetails.days === 0 ? 'É hoje! 💙' : `Faltam ${specialDateDetails.days} ${specialDateDetails.days === 1 ? 'dia' : 'dias'} 💙`}</strong> : null}
      </div> : null}
    </Modal>
  </>);
});
