import { UserRound } from 'lucide-react';

interface AvatarProps {
  src?: string | null;
  name?: string | null;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  crossOrigin?: 'anonymous' | 'use-credentials';
  exportFallback?: boolean;
}

export function Avatar({ src, name, size = 'md', crossOrigin, exportFallback = false }: AvatarProps) {
  const initials = name
    ?.split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]?.toLocaleUpperCase('pt-BR'))
    .join('');

  return (
    <span className={`avatar avatar--${size}`} title={name ?? undefined}>
      {src ? (
        <img
          src={src}
          crossOrigin={crossOrigin}
          data-export-optional={exportFallback ? 'true' : undefined}
          data-export-fallback={exportFallback ? initials || '♡' : undefined}
          alt={name ? `Foto de ${name}` : 'Foto de perfil'}
        />
      ) : null}
      {!src && initials ? <span aria-hidden="true">{initials}</span> : null}
      {!src && !initials ? <UserRound aria-hidden="true" /> : null}
    </span>
  );
}
