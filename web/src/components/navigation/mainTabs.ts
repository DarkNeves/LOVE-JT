import { CalendarDays, Home, Images, UserRound, Wallet } from 'lucide-react';

// The global + action is not a swipe destination.
export const MAIN_TABS = [
  { path: '/app/home', label: 'Início', icon: Home },
  { path: '/app/memories', label: 'Memórias', icon: Images },
  { path: '/app/agenda', label: 'Agenda', icon: CalendarDays },
  { path: '/app/finance', label: 'Finanças', icon: Wallet },
  { path: '/app/profile', label: 'Perfil', icon: UserRound },
] as const;

export type MainTab = typeof MAIN_TABS[number];
