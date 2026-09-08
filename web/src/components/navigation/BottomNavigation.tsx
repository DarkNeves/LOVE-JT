import { CalendarDays, CirclePlus, Home, Images, UserRound } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { NavLink, useLocation } from 'react-router-dom';

const items: ReadonlyArray<{ to: string; label: string; icon: LucideIcon; primary?: boolean }> = [
  { to: '/app/home', label: 'Início', icon: Home },
  { to: '/app/memories', label: 'Memórias', icon: Images },
  { to: '/app/create', label: 'Adicionar', icon: CirclePlus, primary: true },
  { to: '/app/agenda', label: 'Agenda', icon: CalendarDays },
  { to: '/app/profile', label: 'Perfil', icon: UserRound }
] as const;

export function BottomNavigation() {
  const navigationRef = useRef<HTMLElement>(null);
  const location = useLocation();

  useEffect(() => {
    const navigation = navigationRef.current;
    if (!navigation) return;

    let previousY = Math.max(0, window.scrollY);
    let direction: 'up' | 'down' | null = null;
    let distanceInDirection = 0;
    let frame = 0;

    const show = () => navigation.classList.remove('is-hidden');
    const update = () => {
      frame = 0;
      const currentY = Math.max(0, window.scrollY);
      const delta = currentY - previousY;
      previousY = currentY;

      if (currentY < 72) {
        direction = null;
        distanceInDirection = 0;
        show();
        return;
      }

      const activeElement = document.activeElement;
      const isEditing = activeElement instanceof HTMLInputElement
        || activeElement instanceof HTMLTextAreaElement
        || activeElement instanceof HTMLSelectElement
        || (activeElement instanceof HTMLElement && activeElement.isContentEditable);
      if (isEditing || document.querySelector('[role="dialog"][aria-modal="true"]')) return;

      if (Math.abs(delta) < 1) return;
      const nextDirection = delta > 0 ? 'down' : 'up';
      if (nextDirection !== direction) {
        direction = nextDirection;
        distanceInDirection = 0;
      }
      distanceInDirection += Math.abs(delta);

      if (direction === 'down' && distanceInDirection >= 24) {
        navigation.classList.add('is-hidden');
        distanceInDirection = 0;
      } else if (direction === 'up' && distanceInDirection >= 14) {
        show();
        distanceInDirection = 0;
      }
    };

    const onScroll = () => {
      if (!frame) frame = window.requestAnimationFrame(update);
    };

    show();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [location.pathname]);

  return (
    <nav ref={navigationRef} className="bottom-navigation" aria-label="Navegação principal">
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
