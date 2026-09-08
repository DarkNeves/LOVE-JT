import type { ApiClient, ApiEnvelope } from './http';

interface WebPushSubscriptionInput {
  endpoint: string;
  expiration_time: number | null;
  keys: {
    p256dh: string;
    auth: string;
  };
}

export function createNotificationService(api: ApiClient) {
  return {
    async getWebPushPublicKey() {
      const result = await api.get<ApiEnvelope<{ public_key: string }>>('/notifications/web-push-public-key');
      return result.data.public_key;
    },

    async registerWebPushSubscription(subscription: WebPushSubscriptionInput) {
      await api.post('/notifications/web-subscriptions', subscription);
    },

    async unregisterWebPushSubscription(endpoint: string) {
      await api.delete('/notifications/web-subscriptions', { endpoint });
    }
  };
}

export type NotificationService = ReturnType<typeof createNotificationService>;
