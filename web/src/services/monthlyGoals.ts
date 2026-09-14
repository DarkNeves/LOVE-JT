import type { MonthlyGoal, MonthlyGoalInteraction } from '../types/domain';
import type { ApiClient, ApiEnvelope } from './http';

export function createMonthlyGoalService(api: ApiClient) {
  const path = (roomId: string, suffix: string) => `/monthly-goals/${encodeURIComponent(roomId)}/${suffix}`;
  return {
    async getCurrent(roomId: string) {
      return (await api.get<ApiEnvelope<MonthlyGoal | null>>(path(roomId, 'current'))).data;
    },
    async getHistory(roomId: string) {
      return (await api.get<ApiEnvelope<MonthlyGoal[]>>(path(roomId, 'history'))).data;
    },
    async saveOptions(roomId: string, options: string[]) {
      return (await api.put<ApiEnvelope<MonthlyGoal>>(path(roomId, 'options'), { options })).data;
    },
    async spin(roomId: string) {
      return (await api.post<ApiEnvelope<MonthlyGoal>>(path(roomId, 'spin'))).data;
    },
    async complete(roomId: string, input: {
      completion_date: string;
      caption: string | null;
      photos: Array<{ media_url: string; cloudinary_public_id: string | null }>;
    }) {
      return (await api.post<ApiEnvelope<MonthlyGoal>>(path(roomId, 'complete'), input)).data;
    },
    async updatePhotos(roomId: string, goalId: string, photos: Array<{
      id?: string;
      media_url?: string;
      cloudinary_public_id?: string;
    }>) {
      return (await api.put<ApiEnvelope<MonthlyGoal>>(
        `/monthly-goals/${encodeURIComponent(roomId)}/${encodeURIComponent(goalId)}/photos`,
        { photos }
      )).data;
    },
    async delete(roomId: string, goalId: string) {
      return (await api.delete<ApiEnvelope<{ goal_id: string }>>(`/monthly-goals/${encodeURIComponent(roomId)}/${encodeURIComponent(goalId)}`)).data;
    },
    async updateInteraction(roomId: string, goalId: string, liked: boolean, favorited: boolean) {
      return (await api.put<ApiEnvelope<MonthlyGoalInteraction>>(
        `/monthly-goals/${encodeURIComponent(roomId)}/${encodeURIComponent(goalId)}/interactions`,
        { liked, favorited }
      )).data;
    }
  };
}

export type MonthlyGoalService = ReturnType<typeof createMonthlyGoalService>;
