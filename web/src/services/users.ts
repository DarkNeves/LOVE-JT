import type { AppUser, UpdateProfileInput } from '../types/domain';
import { ApiError, type ApiClient, type ApiEnvelope } from './http';
import { clearSessionDataByPrefix } from '../utils/sessionDataCache';

export interface OnboardUserInput extends UpdateProfileInput {
  user_id: string;
  email?: string;
  name: string;
  birthdate: string;
  anniversary_date?: string;
}

export function createUserService(api: ApiClient) {
  return {
    async get(userId: string): Promise<AppUser | null> {
      try {
        const result = await api.get<ApiEnvelope<AppUser>>(`/users/${encodeURIComponent(userId)}`);
        return result.data;
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) return null;
        throw error;
      }
    },

    async create(input: { user_id: string; email: string }) {
      const result = await api.post<ApiEnvelope<AppUser>>('/users', input);
      return result.data;
    },

    async onboard(input: OnboardUserInput) {
      const result = await api.put<ApiEnvelope<AppUser>>(`/users/${encodeURIComponent(input.user_id)}`, input);
      clearSessionDataByPrefix(`profile:${input.user_id}`);
      return result.data;
    },

    async update(userId: string, input: UpdateProfileInput) {
      const result = await api.patch<ApiEnvelope<AppUser>>(`/users/${encodeURIComponent(userId)}`, input);
      clearSessionDataByPrefix(`profile:${userId}`);
      return result.data;
    }
  };
}

export type UserService = ReturnType<typeof createUserService>;
