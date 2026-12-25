import { createClient } from "npm:@supabase/supabase-js@2.49.4";
import webpush from "npm:web-push@3.6.7";

interface NotePushRequest {
  note_id?: string;
  room_id?: string;
  updated_at?: string;
}

interface SubscriptionRow {
  id: string;
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  expiration_time: string | null;
}

function response(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

Deno.serve(async (request) => {
  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  const vapidPublicKey = Deno.env.get("WEB_PUSH_VAPID_PUBLIC_KEY") ?? "";
  const vapidPrivateKey = Deno.env.get("WEB_PUSH_VAPID_PRIVATE_KEY") ?? "";
  const vapidSubject = Deno.env.get("WEB_PUSH_VAPID_SUBJECT") ?? "";
  if (!supabaseUrl || !serviceRoleKey || !vapidPublicKey || !vapidPrivateKey || !vapidSubject) {
    return response(500, { error: "Web Push secrets are incomplete" });
  }

  const authorization = request.headers.get("Authorization") ?? "";
  const userAccessToken = authorization.startsWith("Bearer ")
    ? authorization.slice(7).trim()
    : "";
  if (!userAccessToken) return response(401, { error: "Unauthorized" });

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: authData, error: authError } = await supabase.auth.getUser(userAccessToken);
  const actorUserId = authData.user?.id;
  if (authError || !actorUserId) return response(401, { error: "Unauthorized" });
  const { data: ownerAccess, error: accessError } = await supabase.rpc("love_jt_is_owner", { p_user_id: actorUserId });
  if (accessError) return response(503, { error: "Could not verify access" });
  if (ownerAccess !== true) return response(403, { error: "Access denied" });

  const input = await request.json().catch(() => ({})) as NotePushRequest;
  if (!input.note_id || !input.room_id || !input.updated_at) {
    return response(400, { error: "Invalid note update payload" });
  }

  const { data: note, error: noteError } = await supabase
    .from("couple_notes")
    .select("id, room_id, author_user_id, updated_at")
    .eq("id", input.note_id)
    .eq("room_id", input.room_id)
    .eq("author_user_id", actorUserId)
    .eq("updated_at", input.updated_at)
    .maybeSingle();
  if (noteError) return response(500, { error: noteError.message });
  if (!note) return response(409, { error: "The note has changed since this notification request" });

  const { data: room, error: roomError } = await supabase
    .from("room")
    .select("user_1, user_2")
    .eq("room_id", input.room_id)
    .maybeSingle();
  if (roomError) return response(500, { error: roomError.message });
  const partnerUserId = room?.user_1 === actorUserId
    ? room.user_2
    : room?.user_2 === actorUserId
      ? room.user_1
      : null;
  if (!partnerUserId || partnerUserId === actorUserId) return response(200, { sent: 0 });

  const now = new Date();
  const { data: subscriptionData, error: subscriptionsError } = await supabase
    .from("user_web_push_subscriptions")
    .select("id, user_id, endpoint, p256dh, auth, expiration_time")
    .eq("user_id", partnerUserId);
  if (subscriptionsError) return response(500, { error: subscriptionsError.message });
  const subscriptions = ((subscriptionData ?? []) as SubscriptionRow[])
    .filter((item) => !item.expiration_time || new Date(item.expiration_time) > now);
  if (!subscriptions.length) return response(200, { sent: 0 });

  const deliveryRows = subscriptions.map((subscription) => ({
    note_id: input.note_id,
    note_updated_at: input.updated_at,
    recipient_user_id: partnerUserId,
    subscription_id: subscription.id,
  }));
  const { data: claimedData, error: claimError } = await supabase
    .from("note_push_deliveries")
    .upsert(deliveryRows, {
      onConflict: "note_id,note_updated_at,subscription_id",
      ignoreDuplicates: true,
    })
    .select("id, subscription_id");
  if (claimError) return response(500, { error: claimError.message });

  webpush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey);
  const subscriptionById = new Map(subscriptions.map((item) => [item.id, item]));
  const failedDeliveryIds: string[] = [];
  const invalidSubscriptionIds: string[] = [];
  let sent = 0;
  const payload = JSON.stringify({
    title: "Seu amor atualizou o recado 💙",
    body: "Entre para dar uma olhada.",
    url: "/app/home?focus=shared-note",
    tag: `shared-note-${input.note_id}-${input.updated_at}`,
  });

  for (const delivery of (claimedData ?? []) as Array<{ id: string; subscription_id: string }>) {
    const subscription = subscriptionById.get(delivery.subscription_id);
    if (!subscription) continue;
    try {
      await webpush.sendNotification({
        endpoint: subscription.endpoint,
        keys: { p256dh: subscription.p256dh, auth: subscription.auth },
      }, payload, { TTL: 86_400, urgency: "normal" });
      sent += 1;
    } catch (error) {
      failedDeliveryIds.push(delivery.id);
      const statusCode = typeof error === "object" && error && "statusCode" in error
        ? Number((error as { statusCode?: unknown }).statusCode)
        : 0;
      if (statusCode === 404 || statusCode === 410) invalidSubscriptionIds.push(subscription.id);
    }
  }

  if (failedDeliveryIds.length) {
    await supabase.from("note_push_deliveries").delete().in("id", failedDeliveryIds);
  }
  if (invalidSubscriptionIds.length) {
    await supabase.from("user_web_push_subscriptions").delete().in("id", Array.from(new Set(invalidSubscriptionIds)));
  }
  return response(200, { sent });
});
