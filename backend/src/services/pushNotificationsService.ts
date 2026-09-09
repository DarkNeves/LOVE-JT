import * as pushNotificationsModel from "../models/pushNotificationsModel";
import type { CoupleNote } from "../models/notesModel";

const EXPO_PUSH_TOKEN_PATTERN = /^(ExponentPushToken|ExpoPushToken)\[[^\]]+\]$/;

function isExpoPushToken(value: string) {
  return EXPO_PUSH_TOKEN_PATTERN.test(value);
}

export async function registerPushToken(input: {
  user_id: string;
  expo_push_token: string;
  platform: "android" | "ios";
}) {
  if (!isExpoPushToken(input.expo_push_token)) {
    throw new Error("Invalid Expo push token");
  }
  return pushNotificationsModel.upsertPushToken(input);
}

export async function unregisterPushToken(input: {
  user_id: string;
  expo_push_token: string;
}) {
  await pushNotificationsModel.deletePushTokenForUser(input);
}

export function getWebPushPublicKey() {
  const publicKey = process.env.WEB_PUSH_VAPID_PUBLIC_KEY?.trim();
  if (!publicKey) throw new Error("WEB_PUSH_VAPID_PUBLIC_KEY is not configured");
  return publicKey;
}

export async function registerWebPushSubscription(input: {
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  expiration_time: number | null;
}) {
  return pushNotificationsModel.upsertWebPushSubscription({
    ...input,
    expiration_time: input.expiration_time ? new Date(input.expiration_time).toISOString() : null,
  });
}

export async function unregisterWebPushSubscription(input: {
  user_id: string;
  endpoint: string;
}) {
  await pushNotificationsModel.deleteWebPushSubscriptionForUser(input);
}

export async function notifyPartnerOfSharedNoteUpdate(note: CoupleNote): Promise<void> {
  const supabaseUrl = process.env.SUPABASE_URL?.replace(/\/$/, "");
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceRoleKey) {
    throw new Error("Supabase service configuration is required for shared-note Web Push");
  }

  const response = await fetch(`${supabaseUrl}/functions/v1/note-updates`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${serviceRoleKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      note_id: note.id,
      room_id: note.room_id,
      author_user_id: note.author_user_id,
      updated_at: note.updated_at,
    }),
  });
  if (!response.ok) {
    throw new Error(`Shared-note Web Push failed with status ${response.status}`);
  }
}
