import { Link, useNavigate } from 'react-router-dom';
import type { AppUser, CouplePost } from '../../types/domain';
import { formatDateOnly } from '../../utils/date';
import { MemoryCardVisual } from '../memories/MemoryCardVisual';
import { eventCategoryDetails } from './AgendaEventVisual';
import { agendaSpecialDatePath, type AgendaSpecialDate } from './agendaDomainSelectors';

export function AgendaSpecialDatesSection({ items }: { items: readonly AgendaSpecialDate[] }) {
  if (!items.length) return null;
  return (
    <section className="agenda-domain-section" aria-label="Datas especiais">
      <h2>Datas especiais</h2>
      <div className="agenda-domain-links">
        {items.map((item) => {
          const { Icon } = eventCategoryDetails(item.categoryId);
          return <Link key={item.id} to={agendaSpecialDatePath(item)}>
            <Icon size={19} aria-hidden="true" />
            <span><strong>{item.title}</strong><small>{formatDateOnly(item.date)} · {item.source.kind === 'relationship' ? 'Nosso relacionamento' : 'Perfil'}</small></span>
          </Link>;
        })}
      </div>
    </section>
  );
}

export function AgendaMemoriesSection({ items, date, status, onRetry, user, partner, userId, limited }: {
  items: CouplePost[]; date: string | null; status: 'loading' | 'ready' | 'error'; onRetry: () => void;
  user: AppUser | null; partner: AppUser | null; userId: string | null; limited: boolean;
}) {
  const navigate = useNavigate();
  if (!date) return null;
  if (status !== 'ready') return <section className="agenda-domain-section" aria-label="Memórias deste dia">
    {status === 'loading' ? <p role="status">Carregando memórias deste dia…</p> : <button className="text-button" type="button" onClick={onRetry}>Não foi possível carregar as memórias. Tentar novamente</button>}
  </section>;
  if (!items.length && !limited) return null;
  return <section className="agenda-domain-section" aria-label="Memórias deste dia">
    <h2>Memórias deste dia</h2>
    <div className="agenda-memory-previews">
      {items.slice(0, 3).map((post) => {
        const author = post.author_user_id === user?.user_id ? user : partner;
        const path = `/app/memories?memory=${encodeURIComponent(post.id)}`;
        return <div key={post.id} className="memory-card">
          <MemoryCardVisual post={post} authorName={author?.username ?? 'Seu amor'} authorPhoto={author?.photo_url} showActions={false}
            currentUserId={userId} onOpen={() => navigate(path, { state: { photoId: post.id } })}
            footerExtra={<Link className="text-button" to={path} state={{ photoId: post.id }}>Abrir memória</Link>} />
        </div>;
      })}
    </div>
    {items.length > 3 ? <Link className="text-button" to="/app/memories">Ver mais {items.length - 3} memórias em Memórias</Link> : null}
    {limited ? <p className="agenda-domain-note">Exibindo até 100 memórias do período. <Link to="/app/memories">Ver todas em Memórias</Link></p> : null}
  </section>;
}
