import { CalendarPlus, Camera, Heart, ImagePlus, NotebookPen, Send } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';

import { PageHeader } from '../../components/common/PageHeader';
import { PageTransition, TapCard } from '../../components/motion/LoveMotion';
import type { CalendarEvent } from '../../types/domain';
import { readSessionData, writeSessionData } from '../../utils/sessionDataCache';
import { EventComposerModal } from '../agenda/EventComposerModal';
import { useSessionBootstrap } from '../auth/SessionBootstrapProvider';

const cards = [
  {
    title: 'Criar uma memória',
    description: 'Guarde uma foto e a história por trás dela.',
    icon: ImagePlus,
    to: '/app/memories/new',
    accent: 'featured'
  },
  {
    title: 'Planejar um momento juntos',
    description: 'Marque uma data para o próximo capítulo de vocês.',
    icon: CalendarPlus,
    to: undefined,
    accent: 'plain'
  },
  {
    title: 'Atualizar nosso recado',
    description: 'Deixe uma mensagem para seu amor encontrar.',
    icon: NotebookPen,
    to: '/app/note',
    accent: 'blush'
  }
] as const;

function CreateActionsIllustration() {
  return (
    <div className="create-actions-illustration" aria-hidden="true">
      <span className="create-actions-illustration__photo"><ImagePlus /></span>
      <span className="create-actions-illustration__phone">
        <i />
        <span><Camera /><Heart fill="currentColor" /></span>
      </span>
      <span className="create-actions-illustration__send"><Send fill="currentColor" /></span>
      <span className="create-actions-illustration__trail"><i /><i /><i /></span>
    </div>
  );
}

export function CreateTogetherPage() {
  const navigate = useNavigate();
  const { room, userId } = useSessionBootstrap();
  const [searchParams] = useSearchParams();
  const [isComposerOpen, setIsComposerOpen] = useState(searchParams.get('event') === '1');

  return (
    <PageTransition>
      <div className="app-page create-page">
        <PageHeader
          eyebrow="CRIAR JUNTOS"
          title="Crie algo especial"
          description="Um gesto pequeno também pode virar uma lembrança enorme."
          action={<span className="page-header-heart" aria-hidden="true"><Heart fill="currentColor" /></span>}
        />

        <section className="create-actions-block" aria-label="Ações rápidas">
          <CreateActionsIllustration />
          <div className="create-card-list">
            {cards.map(({ title, description, icon: Icon, to, accent }) => (
              <TapCard key={title} className={`create-action-card create-action-card--${accent}`}>
                {to ? (
                  <Link to={to}>
                    <span className="create-action-card__icon"><Icon /></span>
                    <span><strong>{title}</strong><small>{description}</small></span>
                  </Link>
                ) : (
                  <button type="button" onClick={() => setIsComposerOpen(true)}>
                    <span className="create-action-card__icon"><Icon /></span>
                    <span><strong>{title}</strong><small>{description}</small></span>
                  </button>
                )}
              </TapCard>
            ))}
          </div>
        </section>

        <EventComposerModal
          isOpen={isComposerOpen}
          onClose={() => setIsComposerOpen(false)}
          onCreated={(created) => {
            if (room?.room_id && userId) {
              const addEvent = (key: string, limit: number) => {
                const cached = readSessionData<CalendarEvent[]>(key);
                if (!cached.hit) return;
                const next = [...cached.value.filter((event) => event.id !== created.id), created]
                  .sort((left, right) => new Date(left.start_time).getTime() - new Date(right.start_time).getTime())
                  .slice(0, limit);
                writeSessionData(key, next);
              };
              addEvent(`agenda:${room.room_id}:${userId}`, 100);
              addEvent(`home-events:${room.room_id}:${userId}`, 3);
            }
            navigate('/app/agenda');
          }}
        />
      </div>
    </PageTransition>
  );
}
