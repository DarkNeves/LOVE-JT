import { CalendarDays, Heart } from 'lucide-react';

import { getRelationshipDetails } from '../../utils/date';

export function RelationshipCard({ relationshipStartDate }: { relationshipStartDate?: string | null }) {
  const relationship = getRelationshipDetails(relationshipStartDate);
  return (
    <section className="relationship-card" aria-labelledby="relationship-title">
      <div className="relationship-card__glow" aria-hidden="true" />
      <header>
        <div>
          <p className="eyebrow">NOSSA HISTÓRIA</p>
          <h2 id="relationship-title">Nosso tempo</h2>
        </div>
        <span className="relationship-card__heart" aria-hidden="true">
          <Heart size={18} fill="currentColor" />
        </span>
      </header>
      {relationship ? (
        <div className="relationship-card__content">
          <p>{relationship.isFuture ? 'Nossa história começa em' : 'Juntos há'}</p>
          <strong>{relationship.duration}</strong>
          <span className="relationship-card__date">
            <CalendarDays size={14} aria-hidden="true" />
            {relationship.isFuture ? 'Começa em' : 'Desde'} {relationship.formattedDate}
          </span>
        </div>
      ) : (
        <div className="relationship-card__empty">
          <strong>Nossa história começa aqui</strong>
          <p>Quando a data do relacionamento for salva, o tempo de vocês aparecerá aqui.</p>
        </div>
      )}
    </section>
  );
}
