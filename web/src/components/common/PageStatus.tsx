import type { LucideIcon } from 'lucide-react';
import { CloudOff, Heart, LoaderCircle } from 'lucide-react';

import { Button } from './Button';

export function LoadingState({ label = 'Carregando…', compact = false }) {
  return (
    <div className={`page-status${compact ? ' page-status--compact' : ''}`} role="status">
      <LoaderCircle className="spin" size={compact ? 22 : 30} aria-hidden="true" />
      <p>{label}</p>
    </div>
  );
}

interface ErrorStateProps {
  title?: string;
  message?: string;
  onRetry?: () => void;
  compact?: boolean;
}

export function ErrorState({
  title = 'Não foi possível carregar',
  message = 'Confira sua conexão e tente de novo.',
  onRetry,
  compact = false
}: ErrorStateProps) {
  return (
    <div className={`page-status page-status--error${compact ? ' page-status--compact' : ''}`} role="alert">
      <CloudOff size={compact ? 22 : 30} aria-hidden="true" />
      <div>
        <h2>{title}</h2>
        <p>{message}</p>
      </div>
      {onRetry ? (
        <Button type="button" variant="secondary" onClick={onRetry}>
          Tentar novamente
        </Button>
      ) : null}
    </div>
  );
}

interface EmptyStateProps {
  title: string;
  description: string;
  icon?: LucideIcon;
  action?: React.ReactNode;
  compact?: boolean;
}

export function EmptyState({
  title,
  description,
  icon: Icon = Heart,
  action,
  compact = false
}: EmptyStateProps) {
  return (
    <div className={`page-status page-status--empty${compact ? ' page-status--compact' : ''}`}>
      <span className="page-status__icon" aria-hidden="true">
        <Icon size={compact ? 20 : 26} />
      </span>
      <div>
        <h2>{title}</h2>
        <p>{description}</p>
      </div>
      {action}
    </div>
  );
}
