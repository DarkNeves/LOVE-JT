import { CalendarDays, Camera, Clapperboard, Coffee, Heart, Images, MapPin, NotebookPen, Pizza, Plane, Plus, RefreshCw, Sparkles, Star, Target, Trophy, Utensils, Waves } from 'lucide-react';
import { useReducedMotion } from 'framer-motion';
import { type CSSProperties, type MouseEvent, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';

import { Avatar } from '../../components/common/Avatar';
import { Brand } from '../../components/common/Brand';
import { useReportHomePrepared } from '../../components/common/BootPresentationContext';
import { ContentSkeleton } from '../../components/common/ContentSkeleton';
import { usePhotoMediaViewer } from '../../components/common/usePhotoMediaViewer';
import { EmptyState, ErrorState } from '../../components/common/PageStatus';
import { PageTransition } from '../../components/motion/LoveMotion';
import { decodeImageElement, isIOSWebKitImageEnvironment, markImageReady } from '../../services/imageLoading';
import { getCloudinaryImageUrl } from '../../services/posts';
import type { CouplePost } from '../../types/domain';
import { formatEventDate } from '../../utils/date';
import { memoryFeedImageVariant, postMediaItems } from '../../utils/memoryDisplay';
import { readSessionData } from '../../utils/sessionDataCache';
import { deriveBoundedAgendaListOccurrences } from '../agenda/agendaOccurrenceSelectors';
import { useSessionBootstrap } from '../auth/SessionBootstrapProvider';
import { usePwaUpdate } from '../pwa/PwaUpdateProvider';
import { GalleryPhotoViewer, type GalleryViewerSelection } from '../memories/GalleryPhotoViewer';
import { HomeAgendaSmartCards } from './HomeAgendaSmartCards';
import { HomeSection } from './HomeSection';
import { RelationshipCardsCarousel } from './RelationshipCardsCarousel';
import { useHomeData } from './useHomeData';

function SectionAction({ to, label }: { to: string; label: string }) {
  return (
    <Link className="icon-button icon-button--soft home-section__add-action" to={to} aria-label={label}>
      <Plus size={18} />
    </Link>
  );
}

function MonthlyGoalVisual({ text }: { text: string }) {
  const normalized = text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR');
  const Icon = /filme|cinema|serie/.test(normalized) ? Clapperboard
    : /pizza/.test(normalized) ? Pizza
      : /jantar|restaurante|comer|almoco/.test(normalized) ? Utensils
        : /viagem|viajar|aviao/.test(normalized) ? Plane
          : /praia|mar/.test(normalized) ? Waves
            : /cafe/.test(normalized) ? Coffee
              : /foto|fotografia/.test(normalized) ? Camera
                : /passeio|parque|trilha|sair/.test(normalized) ? MapPin
                  : Sparkles;
  return <span className="monthly-goal-preview__visual" aria-hidden="true"><Icon /></span>;
}

function notePreviewStyle(backgroundColor?: string | null, textColor?: 'white' | 'black' | null): CSSProperties | undefined {
  if (!backgroundColor && !textColor) return undefined;
  return {
    '--note-card-color': backgroundColor ?? undefined,
    color: textColor === 'white' ? '#FFFFFF' : textColor === 'black' ? '#000000' : undefined
  } as CSSProperties;
}

function useAgendaReferenceTime() {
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

export function HomePage({ bootReady }: { bootReady: boolean }) {
  const navigate = useNavigate();
  const location = useLocation();
  const reduceMotion = useReducedMotion();
  const { user, partner, room, userId } = useSessionBootstrap();
  const data = useHomeData();
  const galleryViewer = usePhotoMediaViewer<GalleryViewerSelection>();
  const galleryMemoryIdRef = useRef<string | null>(null);
  const galleryPostByPhotoIdRef = useRef(new Map<string, string>());
  const agendaReferenceTime = useAgendaReferenceTime();
  const iosWebKit = isIOSWebKitImageEnvironment();
  const [isOpeningMonthlyGoal, setIsOpeningMonthlyGoal] = useState(false);
  const monthlyGoalNavigationTimerRef = useRef(0);
  const { setHomeReady } = usePwaUpdate();
  const [entranceComplete, setEntranceComplete] = useState(false);
  const homeContentReady = [data.postsStatus, data.eventsStatus, data.noteStatus, data.monthlyGoalStatus]
    .every((status) => status !== 'loading');
  const reportHomePrepared = useReportHomePrepared();

  useLayoutEffect(() => {
    // This signal precedes bootReady; the update notice still waits for boot exit.
    reportHomePrepared(homeContentReady && (Boolean(reduceMotion) || entranceComplete));
    return () => reportHomePrepared(false);
  }, [entranceComplete, homeContentReady, reduceMotion, reportHomePrepared]);

  useLayoutEffect(() => {
    setHomeReady(false);
    if (!bootReady || !homeContentReady || (!reduceMotion && !entranceComplete) || isOpeningMonthlyGoal) return;
    let firstFrame = 0;
    let paintedFrame = 0;
    const presentHome = () => {
      window.cancelAnimationFrame(firstFrame);
      window.cancelAnimationFrame(paintedFrame);
      setHomeReady(false);
      if (document.visibilityState !== 'visible') return;
      // Leave a paint of the settled Home before releasing the pending notice.
      firstFrame = window.requestAnimationFrame(() => {
        paintedFrame = window.requestAnimationFrame(() => setHomeReady(true));
      });
    };
    presentHome();
    document.addEventListener('visibilitychange', presentHome);
    return () => {
      window.cancelAnimationFrame(firstFrame);
      window.cancelAnimationFrame(paintedFrame);
      document.removeEventListener('visibilitychange', presentHome);
      setHomeReady(false);
    };
  }, [bootReady, entranceComplete, homeContentReady, isOpeningMonthlyGoal, reduceMotion, setHomeReady]);

  useEffect(() => () => {
    if (monthlyGoalNavigationTimerRef.current) {
      window.clearTimeout(monthlyGoalNavigationTimerRef.current);
    }
  }, []);

  const openMonthlyGoal = (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (isOpeningMonthlyGoal || monthlyGoalNavigationTimerRef.current) return;
    if (reduceMotion) {
      navigate('/app/monthly-goal');
      return;
    }
    setIsOpeningMonthlyGoal(true);
    monthlyGoalNavigationTimerRef.current = window.setTimeout(() => {
      navigate('/app/monthly-goal');
    }, 175);
  };

  useEffect(() => {
    if (new URLSearchParams(location.search).get('focus') !== 'shared-note') return;
    const frame = window.requestAnimationFrame(() => {
      document.getElementById('shared-note')?.scrollIntoView({ behavior: reduceMotion ? 'instant' : 'smooth', block: 'center' });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [location.search, data.noteStatus, reduceMotion]);

  const agendaPreviewEvents = useMemo(() => {
    const rangeEnd = new Date(data.eventsWindowEnd);
    if (Number.isNaN(rangeEnd.getTime())) return [];
    return deriveBoundedAgendaListOccurrences(data.events, agendaReferenceTime, rangeEnd)
      .filter((event) => event.status !== 'cancelled' && event.status !== 'completed')
      .slice(0, 3);
  }, [agendaReferenceTime, data.events, data.eventsWindowEnd]);

  const openRecentPhoto = (post: CouplePost) => {
    const photoId = postMediaItems(post).find((photo) => photo.id === `${post.id}:primary`)?.id;
    if (!photoId) return;
    // Reuse available gallery metadata without delaying the opening for a request.
    const cached = readSessionData<CouplePost[]>(`memories:${room?.room_id ?? ''}:${userId ?? ''}`);
    const posts = [...new Map([...(cached.hit ? cached.value : []), ...data.posts].map((item) => [item.id, item])).values()];
    const date = (item: CouplePost) => {
      const value = new Date(item.moment_date ? `${item.moment_date}T12:00:00` : item.created_at).getTime();
      return Number.isNaN(value) ? 0 : value;
    };
    posts.sort((left, right) => date(right) - date(left) || new Date(right.created_at).getTime() - new Date(left.created_at).getTime());
    galleryPostByPhotoIdRef.current = new Map();
    const photos = posts.flatMap((item) => postMediaItems(item).map((media, position) => {
      galleryPostByPhotoIdRef.current.set(media.id, item.id);
      return {
        id: media.id, imageUrl: media.url,
        source: getCloudinaryImageUrl(media.url, iosWebKit ? 'feed-cell' : 'feed-feature'),
        alt: 'Foto da Galeria', dateValue: item.created_at, kind: 'memoria' as const, position,
      };
    }));
    galleryMemoryIdRef.current = null;
    galleryViewer.open({ photos, photoId });
  };

  const finishGalleryViewer = () => {
    galleryViewer.clear();
    const photoId = galleryMemoryIdRef.current;
    galleryMemoryIdRef.current = null;
    const postId = photoId ? galleryPostByPhotoIdRef.current.get(photoId) : undefined;
    galleryPostByPhotoIdRef.current.clear();
    if (photoId && postId) navigate('/app/memories', { state: { photoId: postId, memoryPhotoId: photoId } });
  };

  const sections = {
    'smart-summary': (
      <HomeSection
        key="smart-summary"
        id="home-smart-summary"
        title="Resumo inteligente"
        icon={Sparkles}
        naturalHeight
      >
        <HomeAgendaSmartCards
          events={data.events}
          eventsWindowEnd={data.eventsWindowEnd}
        />
      </HomeSection>
    ),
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
          <div className={`memory-preview-collage memory-preview-collage--${Math.min(data.posts.length, 4)}`}>
            {data.posts.map((post, index) => {
              const mediaItems = postMediaItems(post);
              const primaryIndex = Math.max(0, mediaItems.findIndex((item) => item.id === `${post.id}:primary`));
              const layout = post.memory_layout ?? (mediaItems.length > 1 ? 'mosaic' : 'single');
              const variant = post.display_aspect_ratio
                ? memoryFeedImageVariant(layout, mediaItems.length, primaryIndex, mediaItems[primaryIndex]?.zoom ?? 1)
                : 'feed';
              const source = getCloudinaryImageUrl(post.media_url, variant);
              const memoriesAreFirst = data.sectionOrder[0] === 'memories';
              return (
                <button
                  key={post.id}
                  type="button"
                  aria-label={post.caption?.trim() ? `Abrir memória: ${post.caption}` : `Abrir memória ${index + 1}`}
                  onClick={() => openRecentPhoto(post)}
                >
                  <span className="memory-preview-collage__image">
                    <img
                      src={source}
                      alt=""
                      loading={iosWebKit || memoriesAreFirst ? 'eager' : 'lazy'}
                      fetchPriority={iosWebKit ? (index === 0 ? 'high' : 'auto') : memoriesAreFirst ? (index === 0 ? 'high' : 'auto') : 'low'}
                      decoding="async"
                      onLoad={(event) => void decodeImageElement(event.currentTarget, source)}
                    />
                  </span>
                </button>
              );
            })}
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
        navigationState={{ agendaOrigin: 'home' }}
        naturalHeight
        action={<SectionAction to="/app/create?event=1" label="Criar evento" />}
      >
        {data.eventsStatus === 'loading' ? (
          <ContentSkeleton variant="home-agenda" label="Carregando planos…" />
        ) : agendaPreviewEvents.length > 0 ? (
          <div className="event-preview-list">
            {agendaPreviewEvents.map((event) => {
              const formatted = formatEventDate(event.start_time, event.start_timezone);
              return (
                <Link key={event.occurrence_id} to="/app/agenda" state={{ agendaOrigin: 'home' }} className="event-preview">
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
        id="shared-note"
        title="Um recado para nós"
        icon={Heart}
        href="/app/note"
        naturalHeight
        action={<SectionAction to="/app/note" label="Editar recado" />}
      >
        {data.noteStatus === 'loading' ? (
          <ContentSkeleton variant="home-note" label="Carregando recado…" />
        ) : data.note ? (
          <Link
            className={`note-preview${data.note.card_background_color || data.note.card_text_color ? ' has-custom-colors' : ''}${data.note.card_background_color ? ' has-custom-background' : ''}`}
            style={notePreviewStyle(data.note.card_background_color, data.note.card_text_color)}
            to="/app/note"
          >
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
    ),
    'monthly-goal': (
      <HomeSection
        key="monthly-goal"
        title="Meta do mês"
        icon={Target}
        href="/app/monthly-goal"
        onNavigate={openMonthlyGoal}
        naturalHeight
      >
        {data.monthlyGoalStatus === 'loading' ? (
          <ContentSkeleton variant="home-note" label="Carregando meta do mês…" />
        ) : data.monthlyGoal?.chosen_option ? (
          <Link className={`monthly-goal-preview${data.monthlyGoal.completed_at ? ' is-completed' : ''}`} to="/app/monthly-goal" onClick={openMonthlyGoal}>
            {data.monthlyGoal.completion_photos[0] ? (
              <img
                src={getCloudinaryImageUrl(data.monthlyGoal.completion_photos[0].media_url, 'home-card')}
                alt=""
                loading={iosWebKit ? 'eager' : 'lazy'}
                fetchPriority={iosWebKit ? 'auto' : 'low'}
                decoding="async"
                onLoad={(event) => {
                  if (iosWebKit && event.currentTarget.complete && event.currentTarget.naturalWidth > 0) {
                    // Safe because we check data.monthlyGoal.completion_photos[0] right above
                    markImageReady(getCloudinaryImageUrl(data.monthlyGoal!.completion_photos[0]!.media_url, 'home-card'));
                  } else {
                    void decodeImageElement(event.currentTarget);
                  }
                }}
              />
            ) : <MonthlyGoalVisual text={data.monthlyGoal.chosen_option} />}
            <span className="monthly-goal-preview__decor" aria-hidden="true"><Heart fill="currentColor" /><Star /><Trophy /><Sparkles /><Heart fill="currentColor" /><Heart fill="currentColor" /><Star /><Sparkles /></span>
            <span className="monthly-goal-preview__content">
              <small>META DE {new Date(`${data.monthlyGoal.goal_month}T12:00:00`).toLocaleDateString('pt-BR', { month: 'long' }).toUpperCase()}</small>
              <strong>{data.monthlyGoal.chosen_option}</strong>
              <span>{data.monthlyGoal.completed_at ? <><Trophy size={14} /> Meta cumprida ❤️</> : 'Ainda vamos cumprir'}</span>
            </span>
          </Link>
        ) : data.monthlyGoalStatus === 'error' ? (
          <ErrorState compact title="Meta indisponível" message="Não foi possível carregar a meta deste mês." />
        ) : (
          <Link className="monthly-goal-empty" to="/app/monthly-goal" onClick={openMonthlyGoal}>
            <span><Target size={24} /></span>
            <strong>A meta deste mês ainda não foi escolhida</strong>
            <small>Adicionem ideias e girem a roleta juntos.</small>
          </Link>
        )}
      </HomeSection>
    )
  };

  return (
    <PageTransition leaving={isOpeningMonthlyGoal} onEnterComplete={() => setEntranceComplete(true)}>
      <div className="app-page home-page">
        <header className="home-header">
          <div>
            <Brand compact />
            <p>O espaço de {user?.username ?? 'vocês'} e {partner?.username ?? 'seu amor'}</p>
          </div>
          <Link
            className="avatar-button home-profile-access"
            to="/app/profile"
            state={{ fromHome: true, backgroundLocation: location }}
            aria-label="Abrir perfil"
          >
            <Avatar src={user?.photo_url} name={user?.username} size="lg" />
          </Link>
        </header>

        <RelationshipCardsCarousel
          user={user}
          partner={partner}
          relationshipStartDate={room?.relationship_start_date}
        />

        <div className="home-grid">
          {data.sectionOrder.map((section) => sections[section])}
        </div>

        <button className="refresh-button" type="button" onClick={() => void data.refresh()} disabled={data.isRefreshing}>
          <RefreshCw className={data.isRefreshing ? 'spin' : ''} size={16} />
          {data.isRefreshing ? 'Atualizando…' : 'Atualizar início'}
        </button>

        <GalleryPhotoViewer selection={galleryViewer.photo} isOpen={galleryViewer.isOpen}
          onClose={galleryViewer.close} onExitComplete={finishGalleryViewer}
          onGoToMemory={(photoId) => { galleryMemoryIdRef.current = photoId; galleryViewer.close(); }} />

      </div>
    </PageTransition>
  );
}
