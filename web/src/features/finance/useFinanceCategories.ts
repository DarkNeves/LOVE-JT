import { useEffect, useRef, useState } from 'react';
import { useAppServices } from '../../services/AppServicesProvider';
import type { FinanceCategory } from '../../types/domain';
import { loadSessionData, readSessionData } from '../../utils/sessionDataCache';

export function useFinanceCategories(roomId: string, userId: string, enabled = true) {
  const { finance } = useAppServices();
  const key = JSON.stringify(['finance-categories', roomId, userId]);
  const [retry, setRetry] = useState(0);
  const requestedRetry = useRef({ key, retry: 0 });
  const [state, setState] = useState<{ key: string; status: 'loading' | 'ready' | 'error'; categories: FinanceCategory[] }>({ key: '', status: 'loading', categories: [] });
  const cached = readSessionData<FinanceCategory[]>(key);
  useEffect(() => {
    if (!enabled || !roomId || !userId) return;
    let active = true;
    const cached = readSessionData<FinanceCategory[]>(key);
    const force = requestedRetry.current.key === key && retry > requestedRetry.current.retry;
    requestedRetry.current = { key, retry };
    if (cached.hit && !cached.stale && !force) {
      setState({ key, status: 'ready', categories: cached.value });
      return;
    }
    setState({ key, status: cached.hit ? 'ready' : 'loading', categories: cached.hit ? cached.value : [] });
    void loadSessionData(key, async () => {
      const categories = await finance.listCategories(roomId);
      if (!Array.isArray(categories)) throw new Error('Resposta de categorias inválida.');
      return categories;
    }, force).then((categories) => {
      if (active) setState({ key, status: 'ready', categories });
    }).catch(() => { if (active) setState({ key, status: 'error', categories: [] }); });
    return () => { active = false; };
  }, [enabled, finance, key, retry, roomId, userId]);
  const visible = state.key === key ? state : { key, status: cached.hit ? 'ready' as const : 'loading' as const, categories: cached.hit ? cached.value : [] };
  return { categories: visible.categories, status: visible.status, retry: () => setRetry((value) => value + 1),
    error: visible.status === 'error' ? 'Não foi possível carregar as categorias. Tente novamente.' : null };
}
