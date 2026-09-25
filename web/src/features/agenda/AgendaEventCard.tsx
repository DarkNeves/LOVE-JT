import { ChevronRight, Repeat2, UserRound, Users } from 'lucide-react';
import { memo, type CSSProperties } from 'react';

import { formatEventDate } from '../../utils/date';
import type { CalendarEventOccurrence } from '../../utils/eventRecurrence';
import { eventCategoryDetails } from './AgendaEventVisual';

const STATUS_LABELS = {
  completed: 'Concluído',
  cancelled: 'Cancelado'
} as const;

interface AgendaEventCardProps {
  event: CalendarEventOccurrence;
  highlighted?: boolean;
  onOpen: (event: CalendarEventOccurrence) => void;
}

export const AgendaEventCard = memo(function AgendaEventCard({
  event,
  highlighted = false,
  onOpen
}: AgendaEventCardProps) {
  const date = new Date(event.start_time);
  const formatted = formatEventDate(event.start_time, event.start_timezone);
  const category = eventCategoryDetails(event.category_id);
  const CategoryIcon = category.Icon;
  const ScopeIcon = event.scope === 'personal' ? UserRound : Users;
  const statusLabel = event.status === 'completed' || event.status === 'cancelled'
    ? STATUS_LABELS[event.status]
    : null;
  let month = '';
  let day = '';

  try {
    const parts = new Intl.DateTimeFormat('pt-BR', {
      month: 'short', day: '2-digit', timeZone: event.start_timezone || undefined
    }).formatToParts(date);
    month = parts.find((part) => part.type === 'month')?.value ?? '';
    day = parts.find((part) => part.type === 'day')?.value ?? '';
  } catch {
    month = date.toLocaleDateString('pt-BR', { month: 'short' });
    day = String(date.getDate()).padStart(2, '0');
  }

  const categoryStyle = { '--agenda-event-category': category.color } as CSSProperties;

  return (
    <button
      className={`agenda-event-card${highlighted ? ' is-highlighted' : ''}`}
      id={event.is_derived_occurrence
        ? `agenda-event-${event.occurrence_id.replace(/[^a-zA-Z0-9_-]/g, '-')}`
        : `agenda-event-${event.id}`}
      type="button"
      onClick={() => onOpen(event)}
      aria-label={`Abrir evento ${event.title}`}
      style={categoryStyle}
    >
      <time dateTime={event.start_time} className="agenda-event-card__date">
        <span>{month.replace('.', '').toUpperCase()}</span>
        <strong>{day}</strong>
      </time>
      <span className="agenda-event-card__category" title={category.label} aria-hidden="true">
        <CategoryIcon size={17} />
      </span>
      <span className="agenda-event-card__details">
        <strong className="agenda-event-card__title">{event.title}</strong>
        <span className="agenda-event-card__when">
          {formatted.dateLabel} · {event.all_day ? 'Dia inteiro' : formatted.timeLabel}
        </span>
        <span className="agenda-event-card__meta">
          <span><ScopeIcon size={12} aria-hidden="true" />{event.scope === 'personal' ? 'Pessoal' : 'Casal'}</span>
          <span>{category.label}</span>
          {event.recurrence ? <span><Repeat2 size={12} aria-hidden="true" />Recorrente</span> : null}
          {statusLabel ? <span className={`is-${event.status}`}>{statusLabel}</span> : null}
        </span>
      </span>
      <ChevronRight className="agenda-event-card__chevron" size={17} aria-hidden="true" />
    </button>
  );
});
