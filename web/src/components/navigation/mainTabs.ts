import { CalendarDays, Home, Images, UserRound } from 'lucide-react';

// The + action sits between Memórias and Agenda; it is not a swipe destination.
export const MAIN_TABS = [
  { path: '/app/home', label: 'Início', icon: Home },
  { path: '/app/memories', label: 'Memórias', icon: Images },
  { path: '/app/agenda', label: 'Agenda', icon: CalendarDays },
  { path: '/app/profile', label: 'Perfil', icon: UserRound },
] as const;

export type MainTab = typeof MAIN_TABS[number];
