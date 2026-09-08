import { CalendarDays, Heart, Images, NotebookPen, Plus, RefreshCw } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';

import { Avatar } from '../../components/common/Avatar';
import { Brand } from '../../components/common/Brand';
import { ContentSkeleton } from '../../components/common/ContentSkeleton';
import { EmptyState, ErrorState } from '../../components/common/PageStatus';
import { PageTransition } from '../../components/motion/LoveMotion';
import { getCloudinaryImageUrl } from '../../services/posts';
import { formatEventDate } from '../../utils/date';
import { memoryFramingStyle } from '../../utils/memoryDisplay';
import { useSessionBootstrap } from '../auth/SessionBootstrapProvider';
import { HomeSection } from './HomeSection';
import { RelationshipCard } from './RelationshipCard';
import { useHomeData } from './useHomeData';

function SectionAction({ to, label }: { to: string; label: string }) {
  return (
    <Link className="icon-button icon-button--soft" to={to} aria-label={label}>
      <Plus size={18} />
    </Link>
  );
}

export function HomePage() {
  const navigate = useNavigate();
  const { user, partner, room } = useSessionBootstrap();
  const data = useHomeData();

  const sections = {
    memories: (
      <HomeSection
        key="memories"
        title="Memórias recentes"
        icon={Images}
        href="/app/memories"
        action={<SectionAction to="/app/memories/new" label="Criar memória" />}
      >
        {data.postsStatus === 'loading' ? (
          <ContentSkeleton variant="home-memories" label="Carregando memórias…" />
        ) : data.posts.length > 0 ? (
          <div className={`memory-preview-grid memory-preview-grid--${Math.min(data.posts.length, 4)}`}>
            {data.posts.map((post) => (
              <button key={post.id} type="button" onClick={() => navigate('/app/memories', { state: { photoId: post.id } })}>
                <img
                  src={getCloudinaryImageUrl(post.media_url)}
                  alt={post.caption}
                  loading="lazy"
                  style={memoryFramingStyle(post)}
                />
              </button>
            ))}
          </div>
        ) : data.postsStatus === 'error' ? (
          <ErrorState compact title="Fotos indisponíveis" message="Tente abrir esta seção novamente em instantes." />
        ) : (
          <EmptyState compact icon={Images} title="Nenhuma memória ainda" description="Comece a guardar os momentos de vocês." />
        )}
      </HomeSection>
    ),
    agenda: (
      <HomeSection
        key="agenda"
        title="Agenda"
        icon={CalendarDays}
        href="/app/agenda"
        naturalHeight
        action={<SectionAction to="/app/create?event=1" label="Criar evento" />}
      >
        {data.eventsStatus === 'loading' ? (
          <ContentSkeleton variant="home-agenda" label="Carregando planos…" />
        ) : data.events.length > 0 ? (
          <div className="event-preview-list">
            {data.events.slice(0, 3).map((event) => {
              const formatted = formatEventDate(event.start_time, event.start_timezone);
              return (
                <Link key={event.id} to="/app/agenda" className="event-preview">
                  <span><CalendarDays size={15} /></span>
                  <span>
                    <strong>{event.title}</strong>
                    <small>{formatted.dateLabel} · {formatted.timeLabel}</small>
                  </span>
                </Link>
              );
            })}
          </div>
        ) : data.eventsStatus === 'error' ? (
          <ErrorState compact title="Agenda indisponível" message="Não foi possível carregar a agenda agora." />
        ) : (
          <EmptyState compact icon={CalendarDays} title="Sua agenda está livre" description="Datas e planos a dois aparecerão aqui." />
        )}
      </HomeSection>
    ),
    note: (
      <HomeSection
        key="note"
        title="Um recado para nós"
        icon={Heart}
        href="/app/note"
        naturalHeight
        action={<SectionAction to="/app/note" label="Editar recado" />}
      >
        {data.noteStatus === 'loading' ? (
          <ContentSkeleton variant="home-note" label="Carregando recado…" />
        ) : data.note ? (
          <Link className="note-preview" to="/app/note">
            <span className="note-preview__title">
              <NotebookPen size={20} aria-hidden="true" />
              <strong>{data.note.title}</strong>
            </span>
            {data.note.description ? <p>{data.note.description}</p> : null}
            <small>
              {data.note.author_user_id === user?.user_id ? user?.username : partner?.username}
              {' · '}
              {new Date(data.note.updated_at).toLocaleString('pt-BR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
            </small>
          </Link>
        ) : data.noteStatus === 'error' ? (
          <ErrorState compact title="Recado indisponível" message="Não foi possível carregar o recado agora." />
        ) : (
          <EmptyState compact icon={Heart} title="Deixe um recadinho" description="Escreva algo para seu amor ver aqui." />
        )}
      </HomeSection>
    )
  };

  return (
    <PageTransition>
      <div className="app-page home-page">
        <header className="home-header">
          <div>
            <Brand compact />
            <p>O espaço de {user?.username ?? 'vocês'} e {partner?.username ?? 'seu amor'}</p>
          </div>
          <button className="avatar-button" type="button" onClick={() => navigate('/app/profile')} aria-label="Abrir perfil">
            <Avatar src={user?.photo_url} name={user?.username} size="md" />
          </button>
        </header>

        <RelationshipCard relationshipStartDate={room?.relationship_start_date} />

        <div className="home-grid">
          {data.sectionOrder.map((section) => sections[section])}
        </div>

        <button className="refresh-button" type="button" onClick={() => void data.refresh()} disabled={data.isRefreshing}>
          <RefreshCw className={data.isRefreshing ? 'spin' : ''} size={16} />
          {data.isRefreshing ? 'Atualizando…' : 'Atualizar início'}
        </button>

      </div>
    </PageTransition>
  );
}
