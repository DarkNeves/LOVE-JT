import { Heart } from 'lucide-react';

interface BrandProps {
  compact?: boolean;
}

export function Brand({ compact = false }: BrandProps) {
  return (
    <span className={`brand${compact ? ' brand--compact' : ''}`} aria-label="Love JT">
      <span className="brand__mark" aria-hidden="true">
        <Heart size={compact ? 15 : 18} fill="currentColor" strokeWidth={1.8} />
      </span>
      <span className="brand__name">Love JT</span>
    </span>
  );
}
