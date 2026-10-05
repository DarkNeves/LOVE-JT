import { AgendaPage } from '../features/agenda/AgendaPage';
import { FinancePage } from '../features/finance/FinancePage';
import { HomePage } from '../features/home/HomePage';
import { MemoriesPage } from '../features/memories/MemoriesPage';
import { UserProfilePage } from '../features/profile/UserProfilePage';

/** Kept under the same keyed parent when a swipe preview becomes active. */
export function MainTabPage({ path, homeReady, active = true }: { path: string; homeReady: boolean; active?: boolean }) {
  switch (path) {
    case '/app/home': return <HomePage bootReady={homeReady} />;
    case '/app/memories': return <MemoriesPage />;
    case '/app/agenda': return <AgendaPage active={active} />;
    case '/app/finance': return <FinancePage />;
    case '/app/profile': return <UserProfilePage mode="self" />;
    default: return null;
  }
}
