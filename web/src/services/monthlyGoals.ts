import type { MonthlyGoal, MonthlyGoalInteraction } from '../types/domain';
import type { ApiClient, ApiEnvelope } from './http';
import { clearSessionDataByPrefix } from '../utils/sessionDataCache';

export function createMonthlyGoalService(api: ApiClient) {
  const deletionListeners = new Map<string, Set<(ids: ReadonlySet<string>) => void>>();
  const path = (roomId: string, suffix: string) => `/monthly-goals/${encodeURIComponent(roomId)}/${suffix}`;
  const invalidate = (roomId: string) => {
    for (const prefix of ['monthly-goal', 'monthly-goal-history', 'memory-monthly-goals']) {
      clearSessionDataByPrefix(`${prefix}:${roomId}:`);
    }
  };
  const confirmed = <T,>(roomId: string, value: T) => { invalidate(roomId); return value; };
  async function deleteGoals(roomId: string, goalId: string | null, requestId: string) {
    const endpoint = `/monthly-goals/${encodeURIComponent(roomId)}`;
    const result = await api.delete<ApiEnvelope<{ goal_ids: string[] }>>(
      goalId ? path(roomId, encodeURIComponent(goalId)) : endpoint,
      { confirmed: true, request_id: requestId }
    );
    invalidate(roomId);
    clearSessionDataByPrefix(`agenda:${roomId}:`);
    const ids = new Set(result.data.goal_ids);
    for (const listener of deletionListeners.get(roomId) ?? []) listener(ids);
    return result.data;
  }
  return {
    subscribeToDeletions(roomId: string, listener: (ids: ReadonlySet<string>) => void) {
      const listeners = deletionListeners.get(roomId) ?? new Set();
      listeners.add(listener);
      deletionListeners.set(roomId, listeners);
      return () => {
        listeners.delete(listener);
        if (!listeners.size) deletionListeners.delete(roomId);
      };
    },
    async getCurrent(roomId: string) {
      return (await api.get<ApiEnvelope<MonthlyGoal | null>>(path(roomId, 'current'))).data;
    },
    async getHistory(roomId: string) {
      return (await api.get<ApiEnvelope<MonthlyGoal[]>>(path(roomId, 'history'))).data;
    },
    async saveOptions(roomId: string, options: string[]) {
      return confirmed(roomId, (await api.put<ApiEnvelope<MonthlyGoal>>(path(roomId, 'options'), { options })).data);
    },
    async spin(roomId: string) {
      return confirmed(roomId, (await api.post<ApiEnvelope<MonthlyGoal>>(path(roomId, 'spin'))).data);
    },
    async complete(roomId: string, input: {
      completion_date: string;
      caption: string | null;
      photos: Array<{ media_asset_id: string }>;
    }) {
      return confirmed(roomId, (await api.post<ApiEnvelope<MonthlyGoal>>(path(roomId, 'complete'), input)).data);
    },
    async updatePhotos(roomId: string, goalId: string, photos: Array<{
      id?: string;
      media_asset_id?: string;
    }>) {
      return confirmed(roomId, (await api.put<ApiEnvelope<MonthlyGoal>>(
        `/monthly-goals/${encodeURIComponent(roomId)}/${encodeURIComponent(goalId)}/photos`,
        { photos }
      )).data);
    },
    delete(roomId: string, goalId: string, requestId: string = crypto.randomUUID()) {
      return deleteGoals(roomId, goalId, requestId);
    },
    deleteAll(roomId: string, requestId: string) {
      return deleteGoals(roomId, null, requestId);
    },
    async updateInteraction(roomId: string, goalId: string, liked: boolean, favorited: boolean) {
      return confirmed(roomId, (await api.put<ApiEnvelope<MonthlyGoalInteraction>>(
        `/monthly-goals/${encodeURIComponent(roomId)}/${encodeURIComponent(goalId)}/interactions`,
        { liked, favorited }
      )).data);
    }
  };
}

export type MonthlyGoalService = ReturnType<typeof createMonthlyGoalService>;
