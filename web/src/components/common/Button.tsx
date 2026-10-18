import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { LoaderCircle } from 'lucide-react';

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  isLoading?: boolean;
  icon?: ReactNode;
  fullWidth?: boolean;
}

export function Button({
  variant = 'primary',
  isLoading = false,
  icon,
  fullWidth = false,
  className = '',
  children,
  disabled,
  ...props
}: ButtonProps) {
  return (
    <button
      className={`button button--${variant}${fullWidth ? ' button--full' : ''} ${className}`}
      disabled={disabled || isLoading}
      {...props}
      aria-busy={isLoading || props['aria-busy']}
    >
      {isLoading ? <LoaderCircle className="spin" size={18} aria-hidden="true" /> : icon}
      <span>{children}</span>
    </button>
  );
}
