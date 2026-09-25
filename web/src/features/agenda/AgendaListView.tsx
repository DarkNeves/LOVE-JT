import { CalendarDays } from 'lucide-react';
import { memo, useMemo } from 'react';

import type { CalendarEventOccurrence } from '../../utils/eventRecurrence';
import { AgendaEventCard } from './AgendaEventCard';
import { bucketAgendaOccurrences } from './agendaFilters';
import { groupUpcomingAgendaOccurrences } from './agendaOccurrenceSelectors';
import type { AgendaFilterId } from './AgendaShell';

interface AgendaListViewProps {
  events: CalendarEventOccurrence[];
  referenceTime: Date;
  activeFilter: AgendaFilterId;
  userId: string | null;
  requestedEventId: string | null;
  onOpenEvent: (event: CalendarEventOccurrence) => void;
}

export const AgendaListView = memo(function AgendaListView({
  events,
  referenceTime,
  activeFilter,
  userId,
  requestedEventId,
  onOpenEvent
}: AgendaListViewProps) {
  const groups = useMemo(() => {
    const grouped = groupUpcomingAgendaOccurrences(events, referenceTime);

    return [
      { id: 'today', title: 'Hoje', empty: 'Nenhum evento para hoje.', buckets: bucketAgendaOccurrences(grouped.today, userId) },
      { id: 'tomorrow', title: 'Amanhã', empty: '', buckets: bucketAgendaOccurrences(grouped.tomorrow, userId) },
      { id: 'week', title: 'Esta semana', empty: '', buckets: bucketAgendaOccurrences(grouped.week, userId) },
      { id: 'next', title: 'Próximos', empty: '', buckets: bucketAgendaOccurrences(grouped.next, userId) }
    ];
  }, [events, referenceTime, userId]);

  const visibleGroups = useMemo(() => groups.map((group) => ({
    ...group,
    events: group.buckets[activeFilter]
  })), [activeFilter, groups]);

  const total = visibleGroups.reduce((sum, group) => sum + group.events.length, 0);
  if (total === 0) {
    return (
      <div className="agenda-list-view__empty" role="status">
        <CalendarDays size={22} aria-hidden="true" />
        <strong>{activeFilter !== 'all' ? 'Nenhum evento neste filtro' : 'Nenhum próximo evento'}</strong>
        <span>{activeFilter !== 'all' ? 'Tente outro filtro para ver mais momentos.' : 'Os próximos planos aparecerão aqui.'}</span>
      </div>
    );
  }

  return (
    <div className="agenda-list-view">
      {visibleGroups.map((group) => {
        if (group.events.length === 0 && group.id !== 'today') return null;
        return (
          <section className="agenda-list-group" key={group.id} aria-labelledby={`agenda-list-${group.id}`}>
            <header>
              <h2 id={`agenda-list-${group.id}`}>{group.title}</h2>
              <span>{group.events.length}</span>
            </header>
            {group.events.length === 0 ? (
              <p className="agenda-list-group__empty">{group.empty}</p>
            ) : (
              <div className="agenda-event-list">
                {group.events.map((event) => (
                  <AgendaEventCard
                    key={event.occurrence_id}
                    event={event}
                    highlighted={String(event.id) === requestedEventId}
                    onOpen={onOpenEvent}
                  />
                ))}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
});
