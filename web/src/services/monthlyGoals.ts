import type { MonthlyGoal, MonthlyGoalInteraction } from '../types/domain';
import type { ApiClient, ApiEnvelope } from './http';
import { clearSessionDataByPrefix } from '../utils/sessionDataCache';

export function createMonthlyGoalService(api: ApiClient) {
  const path = (roomId: string, suffix: string) => `/monthly-goals/${encodeURIComponent(roomId)}/${suffix}`;
  const invalidate = (roomId: string) => {
    for (const prefix of ['monthly-goal', 'monthly-goal-history', 'memory-monthly-goals']) {
      clearSessionDataByPrefix(`${prefix}:${roomId}:`);
    }
  };
  const confirmed = <T,>(roomId: string, value: T) => { invalidate(roomId); return value; };
  return {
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
    async delete(roomId: string, goalId: string) {
      return confirmed(roomId, (await api.delete<ApiEnvelope<{ goal_id: string }>>(`/monthly-goals/${encodeURIComponent(roomId)}/${encodeURIComponent(goalId)}`)).data);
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
