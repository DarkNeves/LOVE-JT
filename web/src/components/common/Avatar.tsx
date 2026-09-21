import { UserRound } from 'lucide-react';

import { isIOSWebKitImageEnvironment } from '../../services/imageLoading';
import { getCloudinaryImageUrl } from '../../services/posts';

interface AvatarProps {
  src?: string | null;
  name?: string | null;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  crossOrigin?: 'anonymous' | 'use-credentials';
  exportFallback?: boolean;
}

export function Avatar({ src, name, size = 'md', crossOrigin, exportFallback = false }: AvatarProps) {
  const iosWebKit = isIOSWebKitImageEnvironment();
  const imageSource = src && iosWebKit ? getCloudinaryImageUrl(src, 'thumbnail') : src;
  const initials = name
    ?.split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]?.toLocaleUpperCase('pt-BR'))
    .join('');

  return (
    <span className={`avatar avatar--${size}`} title={name ?? undefined}>
      {imageSource ? (
        <img
          src={imageSource}
          crossOrigin={crossOrigin}
          data-export-optional={exportFallback ? 'true' : undefined}
          data-export-fallback={exportFallback ? initials || '♡' : undefined}
          alt={name ? `Foto de ${name}` : 'Foto de perfil'}
          loading={iosWebKit ? 'eager' : undefined}
          fetchPriority={iosWebKit ? 'high' : undefined}
          decoding={iosWebKit ? 'async' : undefined}
        />
      ) : null}
      {!imageSource && initials ? <span aria-hidden="true">{initials}</span> : null}
      {!imageSource && !initials ? <UserRound aria-hidden="true" /> : null}
    </span>
  );
}
