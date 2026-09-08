import { createClient } from "npm:@supabase/supabase-js@2.49.4";
import webpush from "npm:web-push@3.6.7";

const DAY_MS = 86_400_000;
const SEND_AFTER_LOCAL_HOUR = 9;

interface AgendaEvent {
  id: string | number;
  room_id: string;
  user_1: string | null;
  user_2: string | null;
  title: string;
  start_time: string;
  start_timezone: string;
}

interface RoomRow {
  room_id: string;
  user_1: string | null;
  user_2: string | null;
}

interface WebPushSubscriptionRow {
  id: string;
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  expiration_time: string | null;
}

interface DeliveryRow {
  id: string;
  event_id: string;
  user_id: string;
  subscription_id: string;
  days_before: 1 | 2;
  event_start_time: string;
}

function zonedParts(date: Date, timeZone: string) {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      hourCycle: "h23",
    }).formatToParts(date);
    const value = (type: Intl.DateTimeFormatPartTypes) =>
      Number(parts.find((part) => part.type === type)?.value ?? NaN);
    const year = value("year");
    const month = value("month");
    const day = value("day");
    const hour = value("hour");
    if (![year, month, day, hour].every(Number.isFinite)) return null;
    return { year, month, day, hour };
  } catch {
    return null;
  }
}

function reminderDaysBefore(event: AgendaEvent, now: Date): 1 | 2 | null {
  const current = zonedParts(now, event.start_timezone);
  const start = zonedParts(new Date(event.start_time), event.start_timezone);
  if (!current || !start || current.hour < SEND_AFTER_LOCAL_HOUR) return null;
  const currentDay = Date.UTC(current.year, current.month - 1, current.day) / DAY_MS;
  const eventDay = Date.UTC(start.year, start.month - 1, start.day) / DAY_MS;
  const difference = eventDay - currentDay;
  return difference === 1 || difference === 2 ? difference : null;
}

function notificationPayload(event: AgendaEvent, daysBefore: 1 | 2) {
  return JSON.stringify({
    title: daysBefore === 2 ? "💗 Ei, não esqueçam!" : "❤️ É amanhã!",
    body: daysBefore === 2
      ? `Faltam 2 dias para ${event.title}.`
      : `Amanhã vocês têm ${event.title}.`,
    url: `/app/agenda?event=${encodeURIComponent(String(event.id))}`,
    tag: `agenda-${String(event.id)}-${daysBefore}`,
  });
}

function response(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

Deno.serve(async (request) => {
  const cronSecret = Deno.env.get("AGENDA_REMINDER_CRON_SECRET") ?? "";
  if (!cronSecret || request.headers.get("Authorization") !== `Bearer ${cronSecret}`) {
    return response(401, { error: "Unauthorized" });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const vapidPublicKey = Deno.env.get("WEB_PUSH_VAPID_PUBLIC_KEY");
  const vapidPrivateKey = Deno.env.get("WEB_PUSH_VAPID_PRIVATE_KEY");
  const vapidSubject = Deno.env.get("WEB_PUSH_VAPID_SUBJECT");
  if (!supabaseUrl || !serviceRoleKey || !vapidPublicKey || !vapidPrivateKey || !vapidSubject) {
    return response(500, { error: "Agenda reminder secrets are incomplete" });
  }

  webpush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey);
  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const now = new Date();
  const upperBound = new Date(now.getTime() + 3 * DAY_MS).toISOString();
  const { data: eventData, error: eventsError } = await supabase
    .from("events")
    .select("id, room_id, user_1, user_2, title, start_time, start_timezone")
    .gt("start_time", now.toISOString())
    .lte("start_time", upperBound)
    .order("start_time", { ascending: true });
  if (eventsError) return response(500, { error: eventsError.message });

  const events = (eventData ?? []) as AgendaEvent[];
  const eligibleEvents = events
    .map((event) => ({ event, daysBefore: reminderDaysBefore(event, now) }))
    .filter((item): item is { event: AgendaEvent; daysBefore: 1 | 2 } => item.daysBefore !== null);
  if (eligibleEvents.length === 0) return response(200, { sent: 0, eligible: 0 });

  const roomIds = Array.from(new Set(eligibleEvents.map(({ event }) => event.room_id)));
  const { data: roomData, error: roomsError } = await supabase
    .from("room")
    .select("room_id, user_1, user_2")
    .in("room_id", roomIds);
  if (roomsError) return response(500, { error: roomsError.message });
  const roomById = new Map(((roomData ?? []) as RoomRow[]).map((room) => [room.room_id, room]));
  const recipientsForEvent = (event: AgendaEvent) => {
    const room = roomById.get(event.room_id);
    return room ? Array.from(new Set([room.user_1, room.user_2].filter((userId): userId is string => Boolean(userId)))) : [];
  };

  const userIds = Array.from(new Set(eligibleEvents.flatMap(({ event }) => recipientsForEvent(event))
    .filter((userId): userId is string => Boolean(userId))));
  const { data: subscriptionData, error: subscriptionsError } = await supabase
    .from("user_web_push_subscriptions")
    .select("id, user_id, endpoint, p256dh, auth, expiration_time")
    .in("user_id", userIds);
  if (subscriptionsError) return response(500, { error: subscriptionsError.message });

  const subscriptions = ((subscriptionData ?? []) as WebPushSubscriptionRow[])
    .filter((subscription) => !subscription.expiration_time || new Date(subscription.expiration_time) > now);
  const subscriptionsByUser = new Map<string, WebPushSubscriptionRow[]>();
  for (const subscription of subscriptions) {
    const current = subscriptionsByUser.get(subscription.user_id) ?? [];
    current.push(subscription);
    subscriptionsByUser.set(subscription.user_id, current);
  }

  const candidateRows = eligibleEvents.flatMap(({ event, daysBefore }) =>
    recipientsForEvent(event)
      .flatMap((userId) => (subscriptionsByUser.get(userId) ?? []).map((subscription) => ({
        event_id: String(event.id),
        user_id: userId,
        subscription_id: subscription.id,
        days_before: daysBefore,
        event_start_time: event.start_time,
      }))));
  if (candidateRows.length === 0) return response(200, { sent: 0, eligible: eligibleEvents.length });

  const { data: claimedData, error: claimError } = await supabase
    .from("agenda_reminder_deliveries")
    .upsert(candidateRows, {
      onConflict: "event_id,user_id,subscription_id,days_before,event_start_time",
      ignoreDuplicates: true,
    })
    .select("id, event_id, user_id, subscription_id, days_before, event_start_time");
  if (claimError) return response(500, { error: claimError.message });

  const claimed = (claimedData ?? []) as DeliveryRow[];
  const eventById = new Map(events.map((event) => [String(event.id), event]));
  const subscriptionById = new Map(subscriptions.map((subscription) => [subscription.id, subscription]));
  const failedDeliveryIds: string[] = [];
  const invalidSubscriptionIds: string[] = [];
  let sent = 0;

  for (let offset = 0; offset < claimed.length; offset += 20) {
    const chunk = claimed.slice(offset, offset + 20);
    const results = await Promise.all(chunk.map(async (delivery) => {
      const event = eventById.get(delivery.event_id);
      const subscription = subscriptionById.get(delivery.subscription_id);
      if (!event || !subscription) return { delivery, sent: false, invalid: false };
      try {
        await webpush.sendNotification({
          endpoint: subscription.endpoint,
          keys: { p256dh: subscription.p256dh, auth: subscription.auth },
        }, notificationPayload(event, delivery.days_before), { TTL: 86_400, urgency: "normal" });
        return { delivery, sent: true, invalid: false };
      } catch (error) {
        const statusCode = typeof error === "object" && error && "statusCode" in error
          ? Number((error as { statusCode?: unknown }).statusCode)
          : 0;
        return { delivery, sent: false, invalid: statusCode === 404 || statusCode === 410 };
      }
    }));
    for (const result of results) {
      if (result.sent) sent += 1;
      else failedDeliveryIds.push(result.delivery.id);
      if (result.invalid) invalidSubscriptionIds.push(result.delivery.subscription_id);
    }
  }

  if (failedDeliveryIds.length > 0) {
    await supabase.from("agenda_reminder_deliveries").delete().in("id", failedDeliveryIds);
  }
  if (invalidSubscriptionIds.length > 0) {
    await supabase.from("user_web_push_subscriptions").delete().in("id", Array.from(new Set(invalidSubscriptionIds)));
  }

  return response(200, { sent, eligible: eligibleEvents.length, claimed: claimed.length });
});
