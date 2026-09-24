import { createClient } from "npm:@supabase/supabase-js@2.49.4";
import webpush from "npm:web-push@3.6.7";

const MINUTE_MS = 60_000;
const DELIVERY_GRACE_MS = 2 * MINUTE_MS;
const REMINDER_OFFSETS = [1440, 1200, 960, 420, 180, 30, 15, 0] as const;
type ReminderOffset = typeof REMINDER_OFFSETS[number];

interface AgendaEvent {
  id: string | number;
  room_id: string;
  user_1: string | null;
  user_2: string | null;
  scope?: "personal" | "couple" | null;
  owner_user_id?: string | null;
  status?: "pending" | "scheduled" | "confirmed" | "completed" | "cancelled" | null;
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
  minutes_before: ReminderOffset;
  event_start_time: string;
}

type DeliveryCandidate = Omit<DeliveryRow, "id">;

function dueReminderOffset(event: AgendaEvent, now: Date): ReminderOffset | null {
  const eventStart = new Date(event.start_time).getTime();
  if (!Number.isFinite(eventStart)) return null;
  return REMINDER_OFFSETS.find((minutesBefore) => {
    const scheduledAt = eventStart - minutesBefore * MINUTE_MS;
    const elapsed = now.getTime() - scheduledAt;
    return elapsed >= 0 && elapsed < DELIVERY_GRACE_MS;
  }) ?? null;
}

function notificationPayload(event: AgendaEvent, minutesBefore: ReminderOffset) {
  const copy = minutesBefore === 1440
    ? { title: "Seu momento está chegando 💙", body: `Falta 1 dia para “${event.title}”.` }
    : minutesBefore === 1200 || minutesBefore === 960 || minutesBefore === 420 || minutesBefore === 180
      ? { title: "Seu momento está chegando 💙", body: `Faltam ${minutesBefore / 60} horas para “${event.title}”.` }
      : minutesBefore === 30
        ? { title: "Está quase na hora 💙", body: `Faltam 30 minutos para “${event.title}”.` }
        : minutesBefore === 15
          ? { title: "Falta pouquinho ❤️", body: `Faltam 15 minutos para “${event.title}”.` }
          : { title: "É agora ❤️", body: `“${event.title}” está começando.` };
  return JSON.stringify({
    ...copy,
    url: `/app/agenda?event=${encodeURIComponent(String(event.id))}`,
    tag: `agenda-${String(event.id)}-${minutesBefore}`,
  });
}

function response(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

interface SafeErrorDetails {
  name: string;
  message: string;
  code?: string;
  details?: string;
  hint?: string;
}

function errorDetails(error: unknown): SafeErrorDetails {
  if (error instanceof Error) {
    return { name: error.name, message: error.message };
  }
  if (typeof error === "object" && error !== null) {
    const value = error as {
      name?: unknown;
      message?: unknown;
      code?: unknown;
      details?: unknown;
      hint?: unknown;
    };
    return {
      name: typeof value.name === "string" ? value.name : "UnknownError",
      message: typeof value.message === "string" ? value.message : String(error),
      code: typeof value.code === "string" ? value.code : undefined,
      details: typeof value.details === "string" ? value.details : undefined,
      hint: typeof value.hint === "string" ? value.hint : undefined,
    };
  }
  return { name: "UnknownError", message: String(error) };
}

function safeErrorMetadata(error: unknown) {
  const details = errorDetails(error);
  const safeValue = (value: string | undefined) => value
    ?.replace(/[\u0000-\u001f\u007f-\u009f]/g, "")
    .slice(0, 80) || undefined;
  const name = safeValue(details.name) ?? "UnknownError";
  const code = safeValue(details.code);
  return { name, ...(code && { code }) };
}

function isTransientReadError(error: unknown) {
  const details = errorDetails(error);
  const searchable = [details.message, details.code, details.details, details.hint]
    .filter((value): value is string => Boolean(value))
    .join(" ");
  return /gateway timeout|timed?\s*out|timeout|\b502\b|\b503\b|\b504\b|failed to fetch|fetch failed|network|econnreset|connection reset|temporar/i.test(searchable);
}

async function readWithTransientRetry<T>(
  label: "events" | "recipients" | "subscriptions" | "delivery-claim",
  operation: () => PromiseLike<{ data: T | null; error: unknown }>,
): Promise<T | null> {
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      const result = await operation();
      if (!result.error) return result.data;

      console.error(`[agenda-reminders] ${label}-query-failed`, {
        ...safeErrorMetadata(result.error),
        attempt,
      });
      if (attempt === 2 || !isTransientReadError(result.error)) throw result.error;
    } catch (error) {
      if (attempt === 2 || !isTransientReadError(error)) throw error;
      console.error(`[agenda-reminders] ${label}-query-failed`, {
        ...safeErrorMetadata(error),
        attempt,
      });
    }
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  throw new Error(`Unreachable ${label} read state`);
}

async function secretsMatch(provided: string, expected: string) {
  const encoder = new TextEncoder();
  const [providedHash, expectedHash] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(provided)),
    crypto.subtle.digest("SHA-256", encoder.encode(expected)),
  ]);
  const providedBytes = new Uint8Array(providedHash);
  const expectedBytes = new Uint8Array(expectedHash);
  let difference = 0;
  for (let index = 0; index < expectedBytes.length; index += 1) {
    difference |= providedBytes[index] ^ expectedBytes[index];
  }
  return difference === 0;
}

Deno.serve(async (request) => {
  let stage = "authentication";
  try {
    const cronSecret = Deno.env.get("AGENDA_REMINDER_CRON_SECRET") ?? "";
    const providedCronSecret = request.headers.get("x-cron-secret") ?? "";
    if (!cronSecret || !providedCronSecret || !await secretsMatch(providedCronSecret, cronSecret)) {
      return response(401, { error: "Unauthorized" });
    }

    stage = "config";
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const vapidPublicKey = Deno.env.get("WEB_PUSH_VAPID_PUBLIC_KEY");
    const vapidPrivateKey = Deno.env.get("WEB_PUSH_VAPID_PRIVATE_KEY");
    const vapidSubject = Deno.env.get("WEB_PUSH_VAPID_SUBJECT");
    if (!supabaseUrl || !serviceRoleKey || !vapidPublicKey || !vapidPrivateKey || !vapidSubject) {
      throw new Error("Agenda reminder configuration is incomplete");
    }
    console.log("[agenda-reminders] config-ok");

    const supabase = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const now = new Date();
    const dueEventWindows = REMINDER_OFFSETS.map((minutesBefore) => {
      const scheduledStart = now.getTime() + minutesBefore * MINUTE_MS;
      const lowerBound = new Date(scheduledStart - DELIVERY_GRACE_MS).toISOString();
      const upperBound = new Date(scheduledStart).toISOString();
      return `and(start_time.gt.${lowerBound},start_time.lte.${upperBound})`;
    }).join(",");

    stage = "query-events";
    const queryDueEvents = () => supabase
      .from("events")
      // Selecting the row keeps this worker compatible before and after the
      // additive Stage 1 event columns are applied.
      .select("*")
      .or(dueEventWindows)
      .order("start_time", { ascending: true });
    const eventData = await readWithTransientRetry("events", queryDueEvents);

    const events = (eventData ?? []) as AgendaEvent[];
    console.log("[agenda-reminders] events-query-ok", { count: events.length });
    stage = "process-event";
    const eligibleEvents = events
      .filter((event) => event.status !== "completed" && event.status !== "cancelled")
      .map((event) => ({ event, minutesBefore: dueReminderOffset(event, now) }))
      .filter((item): item is { event: AgendaEvent; minutesBefore: ReminderOffset } => item.minutesBefore !== null);
    for (const { event, minutesBefore } of eligibleEvents) {
      console.log("[agenda-reminders] due-event", { eventId: String(event.id), minutesBefore });
    }
    if (eligibleEvents.length === 0) return response(200, { sent: 0, eligible: 0 });

    stage = "recipients";
    const roomIds = Array.from(
      new Set(eligibleEvents.map(({ event }) => event.room_id))
    );
    const roomData = await readWithTransientRetry("recipients", () => supabase
      .from("room")
      .select("room_id, user_1, user_2")
      .in("room_id", roomIds));
    const roomById = new Map(((roomData ?? []) as RoomRow[]).map((room) => [room.room_id, room]));
    const recipientsForEvent = (event: AgendaEvent) => {
      if (event.scope === "personal") {
        return event.owner_user_id ? [event.owner_user_id] : [];
      }
      const room = roomById.get(event.room_id);
      return room
        ? Array.from(new Set([room.user_1, room.user_2].filter((userId): userId is string => Boolean(userId))))
        : [];
    };
    for (const { event } of eligibleEvents) {
      console.log("[agenda-reminders] recipients-ok", {
        eventId: String(event.id),
        count: recipientsForEvent(event).length,
      });
    }

    const userIds = Array.from(new Set(eligibleEvents.flatMap(({ event }) => recipientsForEvent(event))));
    if (userIds.length === 0) {
      return response(200, { sent: 0, eligible: eligibleEvents.length, recipients: 0 });
    }

    stage = "subscriptions";
    const subscriptionData = await readWithTransientRetry("subscriptions", () => supabase
      .from("user_web_push_subscriptions")
      .select("id, user_id, endpoint, p256dh, auth, expiration_time")
      .in("user_id", userIds));

    const subscriptions = ((subscriptionData ?? []) as WebPushSubscriptionRow[])
      .filter((subscription) => !subscription.expiration_time || new Date(subscription.expiration_time) > now);
    const subscriptionsByUser = new Map<string, WebPushSubscriptionRow[]>();
    for (const subscription of subscriptions) {
      const current = subscriptionsByUser.get(subscription.user_id) ?? [];
      current.push(subscription);
      subscriptionsByUser.set(subscription.user_id, current);
    }
    for (const { event } of eligibleEvents) {
      const count = recipientsForEvent(event)
        .reduce((total, userId) => total + (subscriptionsByUser.get(userId)?.length ?? 0), 0);
      console.log("[agenda-reminders] subscriptions-ok", { eventId: String(event.id), count });
    }

    const candidateRows: DeliveryCandidate[] = eligibleEvents.flatMap(({ event, minutesBefore }) =>
      recipientsForEvent(event)
        .flatMap((userId) => (subscriptionsByUser.get(userId) ?? []).map((subscription) => ({
          event_id: String(event.id),
          user_id: userId,
          subscription_id: subscription.id,
          minutes_before: minutesBefore,
          event_start_time: event.start_time,
        }))));
    if (candidateRows.length === 0) {
      return response(200, { sent: 0, eligible: eligibleEvents.length, subscriptions: 0 });
    }

    stage = "delivery-insert";
    const claimDelivery = async (candidate: DeliveryCandidate): Promise<DeliveryRow | null> => {
      const claimId = crypto.randomUUID();
      const claim = { id: claimId, ...candidate };
      const readStageClaim = () => readWithTransientRetry("delivery-claim", () => supabase
        .from("agenda_reminder_deliveries")
        .select("id, event_id, user_id, subscription_id, minutes_before, event_start_time")
        .eq("event_id", candidate.event_id)
        .eq("user_id", candidate.user_id)
        .eq("subscription_id", candidate.subscription_id)
        .eq("minutes_before", candidate.minutes_before)
        .maybeSingle());

      for (let attempt = 1; attempt <= 2; attempt += 1) {
        let claimData: DeliveryRow | null = null;
        let claimError: unknown = null;
        try {
          const result = await supabase
            .from("agenda_reminder_deliveries")
            .upsert(claim, {
              onConflict: "event_id,user_id,subscription_id,minutes_before",
              ignoreDuplicates: true,
            })
            .select("id, event_id, user_id, subscription_id, minutes_before, event_start_time")
            .maybeSingle();
          claimData = result.data as DeliveryRow | null;
          claimError = result.error;
        } catch (error) {
          claimError = error;
        }

        if (!claimError) {
          return claimData?.id === claimId ? claimData : null;
        }

        const failure = safeErrorMetadata(claimError);
        if (!isTransientReadError(claimError)) {
          console.error("[agenda-reminders] delivery-claim-failed", {
            eventId: candidate.event_id,
            minutesBefore: candidate.minutes_before,
            userId: candidate.user_id,
            ...failure,
          });
          return null;
        }

        try {
          const existingClaim = await readStageClaim() as DeliveryRow | null;
          if (existingClaim) {
            if (existingClaim.id === claimId) {
              console.log("[agenda-reminders] delivery-claim-reconciled", {
                eventId: candidate.event_id,
                minutesBefore: candidate.minutes_before,
                userId: candidate.user_id,
              });
              return existingClaim;
            }
            return null;
          }
        } catch (reconciliationError) {
          const reconciliationFailure = safeErrorMetadata(reconciliationError);
          console.error("[agenda-reminders] delivery-claim-failed", {
            eventId: candidate.event_id,
            minutesBefore: candidate.minutes_before,
            userId: candidate.user_id,
            ...reconciliationFailure,
          });
          return null;
        }

        if (attempt === 2) {
          console.error("[agenda-reminders] delivery-claim-failed", {
            eventId: candidate.event_id,
            minutesBefore: candidate.minutes_before,
            userId: candidate.user_id,
            ...failure,
          });
          return null;
        }
        console.log("[agenda-reminders] delivery-claim-retry", {
          eventId: candidate.event_id,
          minutesBefore: candidate.minutes_before,
          userId: candidate.user_id,
        });
        await new Promise((resolve) => setTimeout(resolve, 300));
      }
      return null;
    };

    const claimed: DeliveryRow[] = [];
    for (let offset = 0; offset < candidateRows.length; offset += 20) {
      const results = await Promise.all(candidateRows.slice(offset, offset + 20).map(async (candidate) => {
        try {
          return await claimDelivery(candidate);
        } catch (error) {
          const failure = safeErrorMetadata(error);
          console.error("[agenda-reminders] delivery-claim-failed", {
            eventId: candidate.event_id,
            minutesBefore: candidate.minutes_before,
            userId: candidate.user_id,
            ...failure,
          });
          return null;
        }
      }));
      for (const result of results) {
        if (result) claimed.push(result);
      }
    }
    console.log("[agenda-reminders] delivery-insert-ok", {
      candidates: candidateRows.length,
      claimed: claimed.length,
    });
    const eventById = new Map(events.map((event) => [String(event.id), event]));
    const subscriptionById = new Map(subscriptions.map((subscription) => [subscription.id, subscription]));
    const failedDeliveryIds: string[] = [];
    const invalidSubscriptionIds: string[] = [];
    let sent = 0;

    stage = "push";
    // Use the same proven VAPID initialization as note-updates.
    webpush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey);
    for (let offset = 0; offset < claimed.length; offset += 20) {
      const chunk = claimed.slice(offset, offset + 20);
      const results = await Promise.all(chunk.map(async (delivery) => {
        const event = eventById.get(delivery.event_id);
        const subscription = subscriptionById.get(delivery.subscription_id);
        if (!event || !subscription) {
          console.error("[agenda-reminders] push-context-missing", {
            eventId: delivery.event_id,
            minutesBefore: delivery.minutes_before,
          });
          return { delivery, sent: false, invalid: false };
        }
        try {
          await webpush.sendNotification({
            endpoint: subscription.endpoint,
            keys: { p256dh: subscription.p256dh, auth: subscription.auth },
          }, notificationPayload(event, delivery.minutes_before), { TTL: 300, urgency: "normal" });
          console.log("[agenda-reminders] push-ok", {
            eventId: delivery.event_id,
            minutesBefore: delivery.minutes_before,
          });
          return { delivery, sent: true, invalid: false };
        } catch (error) {
          const statusCode = typeof error === "object" && error && "statusCode" in error
            ? Number((error as { statusCode?: unknown }).statusCode)
            : 0;
          console.error("[agenda-reminders] push-failed", {
            eventId: delivery.event_id,
            minutesBefore: delivery.minutes_before,
            statusCode,
            ...safeErrorMetadata(error),
          });
          return { delivery, sent: false, invalid: statusCode === 404 || statusCode === 410 };
        }
      }));
      for (const result of results) {
        if (result.sent) sent += 1;
        else failedDeliveryIds.push(result.delivery.id);
        if (result.invalid) invalidSubscriptionIds.push(result.delivery.subscription_id);
      }
    }

    stage = "cleanup";
    if (failedDeliveryIds.length > 0) {
      const { error: cleanupError } = await supabase
        .from("agenda_reminder_deliveries")
        .delete()
        .in("id", failedDeliveryIds);
      if (cleanupError) {
        console.error("[agenda-reminders] delivery-cleanup-failed", safeErrorMetadata(cleanupError));
      }
    }
    if (invalidSubscriptionIds.length > 0) {
      const { error: cleanupError } = await supabase
        .from("user_web_push_subscriptions")
        .delete()
        .in("id", Array.from(new Set(invalidSubscriptionIds)));
      if (cleanupError) {
        console.error("[agenda-reminders] subscription-cleanup-failed", safeErrorMetadata(cleanupError));
      }
    }

    console.log("[agenda-reminders] complete", {
      eligible: eligibleEvents.length,
      claimed: claimed.length,
      sent,
      failed: failedDeliveryIds.length,
    });
    return response(200, { sent, eligible: eligibleEvents.length, claimed: claimed.length });
  } catch (error) {
    console.error("[agenda-reminders] fatal", {
      stage,
      ...safeErrorMetadata(error),
    });
    return response(500, { error: "Agenda reminder processing failed", stage });
  }
});
