import * as pushNotificationsModel from "../models/pushNotificationsModel";
import * as roomModel from "../models/roomModel";
import type { CoupleNote } from "../models/notesModel";

const EXPO_PUSH_ENDPOINT = "https://exp.host/--/api/v2/push/send";
const EXPO_PUSH_TOKEN_PATTERN = /^(ExponentPushToken|ExpoPushToken)\[[^\]]+\]$/;
const EXPO_BATCH_LIMIT = 100;

interface ExpoPushTicket {
  status?: "ok" | "error";
  details?: { error?: string };
}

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

async function sendExpoPushBatch(messages: Array<Record<string, unknown>>, tokens: string[]) {
  const headers: Record<string, string> = {
    Accept: "application/json",
    "Accept-Encoding": "gzip, deflate",
    "Content-Type": "application/json",
  };
  if (process.env.EXPO_ACCESS_TOKEN) {
    headers.Authorization = `Bearer ${process.env.EXPO_ACCESS_TOKEN}`;
  }

  const response = await fetch(EXPO_PUSH_ENDPOINT, {
    method: "POST",
    headers,
    body: JSON.stringify(messages),
  });

  if (!response.ok) {
    throw new Error(`Expo push request failed with status ${response.status}`);
  }

  const result = (await response.json()) as { data?: ExpoPushTicket[] };
  const invalidTokens = (result.data ?? [])
    .map((ticket, index) =>
      ticket.status === "error" && ticket.details?.error === "DeviceNotRegistered"
        ? tokens[index]
        : null
    )
    .filter((token): token is string => Boolean(token));

  if (invalidTokens.length > 0) {
    await pushNotificationsModel.deletePushTokens(invalidTokens);
  }
}

export async function notifyPartnerOfSharedNoteUpdate(note: CoupleNote): Promise<void> {
  const room = await roomModel.getRoomById(note.room_id);
  const partnerUserId =
    room.user_1 === note.author_user_id
      ? room.user_2
      : room.user_2 === note.author_user_id
      ? room.user_1
      : null;

  // The sender is never used as a recipient; an incomplete room simply has nobody to notify.
  if (!partnerUserId || partnerUserId === note.author_user_id) return;

  const storedTokens = await pushNotificationsModel.getPushTokensForUser(partnerUserId);
  const uniqueTokens = Array.from(
    new Set(
      storedTokens
        .map((entry) => entry.expo_push_token)
        .filter((token) => isExpoPushToken(token))
    )
  );

  for (let offset = 0; offset < uniqueTokens.length; offset += EXPO_BATCH_LIMIT) {
    const batchTokens = uniqueTokens.slice(offset, offset + EXPO_BATCH_LIMIT);
    const messages = batchTokens.map((token) => ({
      to: token,
      sound: "default",
      title: "Love JT",
      body: "Seu parceiro atualizou o recado. Veja agora 💌",
      data: {
        type: "shared-note-updated",
        route: "/(tabs)/note",
        url: "0km-app://note",
      },
    }));
    await sendExpoPushBatch(messages, batchTokens);
  }
}
