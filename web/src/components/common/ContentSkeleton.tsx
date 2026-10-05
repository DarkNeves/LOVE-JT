type SkeletonVariant =
  | 'home-memories'
  | 'home-agenda'
  | 'home-note'
  | 'memories'
  | 'agenda'
  | 'profile'
  | 'note';

function Line({ short = false }: { short?: boolean }) {
  return <span className={`skeleton-line${short ? ' skeleton-line--short' : ''}`} />;
}

export function ContentSkeleton({ variant, label = 'Carregando conteúdo…' }: {
  variant: SkeletonVariant;
  label?: string;
}) {
  if (variant === 'home-memories') {
    return <div className="content-skeleton content-skeleton--home" role="status" aria-label={label}><div className="skeleton-panel skeleton-photo-grid"><i /><i /><i /><i /></div></div>;
  }
  if (variant === 'home-agenda') {
    return <div className="content-skeleton content-skeleton--home" role="status" aria-label={label}><div className="skeleton-panel skeleton-rows"><i /><i /><i /></div></div>;
  }
  if (variant === 'home-note') {
    return <div className="content-skeleton content-skeleton--home" role="status" aria-label={label}><div className="skeleton-panel skeleton-note"><Line short /><Line /><Line short /></div></div>;
  }
  if (variant === 'memories') {
    return (
      <div className="content-skeleton content-skeleton--memories" role="status" aria-label={label}>
        {[0, 1, 2].map(index => <div key={index} className="skeleton-panel skeleton-memory-card" aria-hidden="true"><div><i /><span><Line short /><Line /></span></div><b /><span><Line /><Line short /></span></div>)}
      </div>
    );
  }
  if (variant === 'agenda') {
    return <div className="content-skeleton" role="status" aria-label={label}><div className="skeleton-panel skeleton-agenda-rows"><i /><i /><i /></div></div>;
  }
  if (variant === 'note') {
    return <div className="content-skeleton" role="status" aria-label={label}><div className="skeleton-panel skeleton-note-editor"><Line short /><i /><i /><Line /></div></div>;
  }
  return (
    <div className="content-skeleton content-skeleton--profile" role="status" aria-label={label}>
      <div className="skeleton-panel skeleton-profile-hero"><i /><span><Line short /><Line /></span></div>
      <div className="skeleton-panel skeleton-profile-section"><Line short /><i /><i /><i /></div>
      <div className="skeleton-panel skeleton-profile-section"><Line short /><i /><i /></div>
    </div>
  );
}

export function AppPageSkeleton({ variant }: { variant: SkeletonVariant }) {
  const content = variant === 'home-memories' ? (
    <div className="skeleton-home-page">
      <div className="skeleton-panel skeleton-home-relationship"><Line short /><Line /><Line short /></div>
      <ContentSkeleton variant="home-memories" />
      <ContentSkeleton variant="home-agenda" />
      <ContentSkeleton variant="home-note" />
    </div>
  ) : <ContentSkeleton variant={variant} />;

  return (
    <main className="initial-page-skeleton">
      <header><Line short /><Line /></header>
      {content}
    </main>
  );
}
