import { CirclePlus } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { MAIN_TABS } from './mainTabs';
import { isIOSDevice } from '../../utils/device';

interface BottomNavigationProps {
  isQuickCreateOpen: boolean;
  onQuickCreate: () => void;
}

export function BottomNavigation({ isQuickCreateOpen, onQuickCreate }: BottomNavigationProps) {
  const dockRef = useRef<HTMLDivElement>(null);
  const location = useLocation();

  useEffect(() => {
    const navigation = dockRef.current;
    if (!navigation) return;
    navigation.classList.toggle('is-ios', isIOSDevice());

    let maxScrollY = 0;
    const measureScrollLimit = () => {
      maxScrollY = Math.max(0, (document.scrollingElement?.scrollHeight ?? 0) - window.innerHeight);
    };
    measureScrollLimit();
    const scrollY = () => Math.min(maxScrollY, Math.max(0, window.scrollY));
    let previousY = scrollY();
    let docked = false;
    let direction: 'up' | 'down' | null = null;
    let distanceInDirection = 0;
    let frame = 0;

    const setDocked = (next: boolean) => {
      if (docked === next) return;
      docked = next;
      navigation.classList.toggle('is-docked', next);
    };
    const update = () => {
      frame = 0;
      const currentY = scrollY();
      const delta = currentY - previousY;
      previousY = currentY;

      if (currentY <= 8) {
        direction = null;
        distanceInDirection = 0;
        setDocked(false);
        return;
      }

      const activeElement = document.activeElement;
      const isEditing = activeElement instanceof HTMLInputElement
        || activeElement instanceof HTMLTextAreaElement
        || activeElement instanceof HTMLSelectElement
        || (activeElement instanceof HTMLElement && activeElement.isContentEditable);
      if (isEditing || document.querySelector('[role="dialog"][aria-modal="true"]')) {
        direction = null;
        distanceInDirection = 0;
        return;
      }

      if (Math.abs(delta) < 1) return;
      const nextDirection = delta > 0 ? 'down' : 'up';
      if (nextDirection !== direction) {
        direction = nextDirection;
        distanceInDirection = 0;
      }
      distanceInDirection += Math.abs(delta);

      if (direction === 'down' && distanceInDirection >= 18) {
        setDocked(true);
        distanceInDirection = 0;
      } else if (direction === 'up' && distanceInDirection >= 12) {
        setDocked(false);
        distanceInDirection = 0;
      }
    };

    const onScroll = () => {
      if (!frame) frame = window.requestAnimationFrame(update);
    };

    navigation.classList.remove('is-docked');
    // Cache the scroll range on resize/content changes, never during scrolling.
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(measureScrollLimit) : null;
    observer?.observe(document.body);
    window.addEventListener('resize', measureScrollLimit, { passive: true });
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', measureScrollLimit);
      observer?.disconnect();
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [location.pathname]);

  return (
    <div ref={dockRef} className="bottom-navigation-dock">
      <nav
        className="bottom-navigation"
        style={{ gridTemplateColumns: `repeat(${MAIN_TABS.length}, minmax(0, 1fr))` }}
        aria-label="Navegação principal"
      >
        {MAIN_TABS.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.path}
              to={item.path}
              className={({ isActive }) => `bottom-navigation__item${isActive ? ' is-active' : ''}`}
              aria-label={item.label}
            >
              <span className="bottom-navigation__icon" aria-hidden="true">
                <Icon size={21} strokeWidth={1.8} />
              </span>
              <span>{item.label}</span>
            </NavLink>
          );
        })}
      </nav>
      <button
        type="button"
        className="bottom-navigation__item is-primary bottom-navigation-dock__create"
        aria-label="Adicionar"
        aria-haspopup="dialog"
        aria-expanded={isQuickCreateOpen}
        onClick={onQuickCreate}
      >
        <span className="bottom-navigation__icon" aria-hidden="true">
          <CirclePlus size={24} strokeWidth={2.2} />
        </span>
      </button>
    </div>
  );
}
