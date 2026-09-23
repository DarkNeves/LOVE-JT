import { Heart } from 'lucide-react';
import { memo } from 'react';

import { Avatar } from '../../components/common/Avatar';
import type { AppUser } from '../../types/domain';
import { getRelationshipDetails } from '../../utils/date';
import { profileAge } from './PartnerProfileSheet';

interface CoupleSummaryCardProps {
  user?: AppUser | null;
  partner?: AppUser | null;
  relationshipStartDate?: string | null;
  onSelectProfile: (target: 'self' | 'partner') => void;
  titleId?: string;
}

export const CoupleSummaryCard = memo(function CoupleSummaryCard({
  user,
  partner,
  relationshipStartDate,
  onSelectProfile,
  titleId = 'couple-summary-title'
}: CoupleSummaryCardProps) {
  const age = profileAge(user?.birthdate);
  const partnerAge = profileAge(partner?.birthdate);
  const relationship = getRelationshipDetails(relationshipStartDate);

  return (
    <section className="couple-summary-card" aria-labelledby={titleId}>
      <div className="couple-summary-card__hearts" aria-hidden="true">
        <Heart fill="currentColor" /><Heart fill="currentColor" /><Heart fill="currentColor" /><Heart fill="currentColor" /><Heart fill="currentColor" />
      </div>
      <span className="eyebrow">CASAL</span>
      <div className="couple-summary-card__avatars">
        <div className="couple-summary-card__person couple-summary-card__person--self">
          {age !== null ? <span>{age} {age === 1 ? 'ano' : 'anos'}</span> : null}
          <button type="button" onClick={() => onSelectProfile('self')} aria-label={`Abrir perfil de ${user?.username ?? 'você'}`}>
            <Avatar src={user?.photo_url} name={user?.username} size="lg" />
          </button>
        </div>
        <span aria-hidden="true"><Heart size={17} fill="currentColor" /></span>
        <div className="couple-summary-card__person couple-summary-card__person--partner">
          <button type="button" onClick={() => onSelectProfile('partner')} aria-label={`Abrir perfil de ${partner?.username ?? 'seu amor'}`} disabled={!partner}>
            <Avatar src={partner?.photo_url} name={partner?.username} size="lg" />
          </button>
          {partnerAge !== null ? <span>{partnerAge} {partnerAge === 1 ? 'ano' : 'anos'}</span> : null}
        </div>
      </div>
      <div className="couple-summary-card__details">
        <h2 id={titleId}>{user?.username ?? 'Você'} &amp; {partner?.username ?? 'seu amor'}</h2>
        {relationship ? (
          <div className="couple-summary-card__relationship">
            <strong>{relationship.isFuture ? `Começa em ${relationship.duration}` : `Juntos há ${relationship.duration}`}</strong>
            <span>{relationship.isFuture ? 'A partir de' : 'Desde'} {relationship.formattedDate}</span>
          </div>
        ) : <p>A história de vocês, reunida em um só lugar.</p>}
      </div>
    </section>
  );
});
