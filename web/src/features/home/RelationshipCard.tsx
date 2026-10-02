import { CalendarDays, Heart, Send } from 'lucide-react';
import { memo, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';

import { useLoveTheme } from '../../theme/LoveThemeProvider';
import { getRelationshipDetails, parseDateOnly } from '../../utils/date';

interface RelationshipCardProps {
  relationshipStartDate?: string | null;
}

interface CelebrationDetails {
  completedMonths: number;
  durationLabel: string;
}

function formatCelebrationDuration(completedMonths: number) {
  const years = Math.floor(completedMonths / 12);
  const months = completedMonths % 12;
  if (months === 0) return `${years} ${years === 1 ? 'ano' : 'anos'}`;
  if (years === 0) return `${months} ${months === 1 ? 'mês' : 'meses'}`;
  return `${years} ${years === 1 ? 'ano' : 'anos'} e ${months} ${months === 1 ? 'mês' : 'meses'}`;
}

function getAutomaticCelebration(
  relationshipStartDate: string | null | undefined,
  today: Date
): CelebrationDetails | null {
  const start = parseDateOnly(relationshipStartDate);
  if (!start) return null;
  const currentYear = today.getFullYear();
  const currentMonth = today.getMonth() + 1;
  const completedMonths = (currentYear - start.year) * 12 + currentMonth - start.month;
  if (completedMonths <= 0) return null;
  const anniversaryDay = Math.min(start.day, new Date(currentYear, currentMonth, 0).getDate());
  if (today.getDate() !== anniversaryDay) return null;
  return { completedMonths, durationLabel: formatCelebrationDuration(completedMonths) };
}

function useCurrentLocalDay() {
  const [today, setToday] = useState(() => new Date());

  useEffect(() => {
    const nextDay = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
    const timeout = window.setTimeout(() => setToday(new Date()), nextDay.getTime() - Date.now() + 50);
    return () => window.clearTimeout(timeout);
  }, [today]);

  return today;
}

export const RelationshipCard = memo(function RelationshipCard({
  relationshipStartDate
}: RelationshipCardProps) {
  const relationship = getRelationshipDetails(relationshipStartDate);
  const { isHomeCardFilled } = useLoveTheme();
  const today = useCurrentLocalDay();
  const automaticCelebration = useMemo(
    () => getAutomaticCelebration(relationshipStartDate, today),
    [relationshipStartDate, today]
  );
  const celebration = automaticCelebration;
  const celebrationMessages = celebration
    ? [
        celebration.completedMonths % 12 === 0
          ? `Feliz ${celebration.durationLabel} para nós ❤️`
          : `Parabéns pelos nossos ${celebration.durationLabel} ❤️`,
        'Mais um capítulo bonito da nossa história.',
        'Que venham muitos outros meses juntinhos.',
        `${celebration.durationLabel} de carinho, parceria e amor.`
      ]
    : [];
  return (
    <>
      <section
        className={`relationship-card${isHomeCardFilled ? ' is-filled' : ''}${celebration ? ' is-celebrating' : ''}${relationship && !celebration ? ' has-standard-content' : ''}`}
        aria-labelledby="relationship-title"
      >
        <div className="relationship-card__glow" aria-hidden="true" />
        <div className="relationship-card__floating-hearts" aria-hidden="true">
          <Heart fill="currentColor" /><Heart fill="currentColor" /><Heart fill="currentColor" />
          <Heart fill="currentColor" /><Heart fill="currentColor" /><Heart fill="currentColor" />
          <Heart fill="currentColor" /><Heart fill="currentColor" /><Heart fill="currentColor" /><Heart fill="currentColor" />
        </div>
        <div className="relationship-card__live-content" aria-live="polite">
          <header>
            <div>
              <p className="eyebrow">NOSSA HISTÓRIA</p>
              <h2 id="relationship-title">{relationship?.isFuture ? 'Nossa história começa em' : 'Juntos há'}</h2>
            </div>
            <span className="relationship-card__heart" aria-hidden="true">
              <Heart size={18} fill="currentColor" />
            </span>
          </header>
          {celebration ? (
            <div className="relationship-card__celebration">
              <p>Hoje celebramos mais um mês</p>
              <div
                className="relationship-card__celebration-messages"
                aria-label={`Hoje celebramos mais um mês. ${celebration.durationLabel} juntos.`}
              >
                {celebrationMessages.map((message, index) => (
                  <strong key={message} className={`celebration-message celebration-message--${index + 1}`} aria-hidden="true">
                    {message}
                  </strong>
                ))}
              </div>
              <span className="relationship-card__date">
                <CalendarDays size={14} aria-hidden="true" />
                {relationship ? `Desde ${relationship.formattedDate}` : 'Celebração mensal'}
              </span>
            </div>
          ) : relationship ? (
            <div className="relationship-card__content">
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
        </div>
      </section>
      {celebration ? createPortal(
        <div className="home-celebration-ambient" aria-hidden="true">
          <Heart fill="currentColor" /><Heart fill="currentColor" /><Heart fill="currentColor" />
          <Heart fill="currentColor" /><Heart fill="currentColor" /><Heart fill="currentColor" />
          <Heart fill="currentColor" /><Heart fill="currentColor" />
          <Send className="home-celebration-airplane" fill="currentColor" strokeWidth={1.4} />
        </div>,
        document.body
      ) : null}
    </>
  );
});
