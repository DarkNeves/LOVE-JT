import { CalendarDays, CirclePlus, Home, Images, UserRound } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { NavLink } from 'react-router-dom';

const items: ReadonlyArray<{ to: string; label: string; icon: LucideIcon; primary?: boolean }> = [
  { to: '/app/home', label: 'Início', icon: Home },
  { to: '/app/memories', label: 'Memórias', icon: Images },
  { to: '/app/create', label: 'Adicionar', icon: CirclePlus, primary: true },
  { to: '/app/agenda', label: 'Agenda', icon: CalendarDays },
  { to: '/app/profile', label: 'Perfil', icon: UserRound }
] as const;

export function BottomNavigation() {
  return (
    <nav className="bottom-navigation" aria-label="Navegação principal">
      {items.map(({ to, label, icon: Icon, primary }) => (
        <NavLink
          key={to}
          to={to}
          className={({ isActive }) =>
            `bottom-navigation__item${isActive ? ' is-active' : ''}${primary ? ' is-primary' : ''}`
          }
          aria-label={label}
        >
          <span className="bottom-navigation__icon" aria-hidden="true">
            <Icon size={primary ? 24 : 21} strokeWidth={primary ? 2.2 : 1.8} />
          </span>
          {primary ? null : <span>{label}</span>}
        </NavLink>
      ))}
    </nav>
  );
}
