import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export type StoredPushToken = {
  id: string;
  user_id: string;
  expo_push_token: string;
  platform: "android" | "ios";
  created_at: string;
  updated_at: string;
};

export type StoredWebPushSubscription = {
  id: string;
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  expiration_time: string | null;
  created_at: string;
  updated_at: string;
};

type PushTokenInsert = Pick<StoredPushToken, "user_id" | "expo_push_token" | "platform">
  & Partial<Pick<StoredPushToken, "id" | "created_at" | "updated_at">>;

type WebPushSubscriptionInsert = Pick<
  StoredWebPushSubscription,
  "user_id" | "endpoint" | "p256dh" | "auth" | "expiration_time"
> & Partial<Pick<StoredWebPushSubscription, "id" | "created_at" | "updated_at">>;

type PushDatabase = {
  public: {
    Tables: {
      user_push_tokens: {
        Row: StoredPushToken;
        Insert: PushTokenInsert;
        Update: Partial<PushTokenInsert>;
        Relationships: [];
      };
      user_web_push_subscriptions: {
        Row: StoredWebPushSubscription;
        Insert: WebPushSubscriptionInsert;
        Update: Partial<WebPushSubscriptionInsert>;
        Relationships: [];
      };
    };
    Views: { [_ in never]: never };
    Functions: { [_ in never]: never };
  };
};

let pushSupabase: SupabaseClient<PushDatabase> | null = null;

function getPushSupabase() {
  if (pushSupabase) return pushSupabase;
  const url = process.env.SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceRoleKey) {
    throw new Error("SUPABASE_SERVICE_ROLE_KEY is required for secure push-token storage");
  }
  pushSupabase = createClient<PushDatabase>(url, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  return pushSupabase;
}

export async function upsertPushToken(input: {
  user_id: string;
  expo_push_token: string;
  platform: "android" | "ios";
}): Promise<StoredPushToken> {
  const { data, error } = await getPushSupabase()
    .from("user_push_tokens")
    .upsert(
      {
        ...input,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "expo_push_token" }
    )
    .select("id, user_id, expo_push_token, platform, created_at, updated_at")
    .single();

  if (error) throw error;
  return data;
}

export async function getPushTokensForUser(userId: string): Promise<StoredPushToken[]> {
  const { data, error } = await getPushSupabase()
    .from("user_push_tokens")
    .select("id, user_id, expo_push_token, platform, created_at, updated_at")
    .eq("user_id", userId);

  if (error) throw error;
  return data ?? [];
}

export async function deletePushTokenForUser(input: {
  user_id: string;
  expo_push_token: string;
}): Promise<void> {
  const { error } = await getPushSupabase()
    .from("user_push_tokens")
    .delete()
    .eq("user_id", input.user_id)
    .eq("expo_push_token", input.expo_push_token);

  if (error) throw error;
}

export async function deletePushTokens(tokens: string[]): Promise<void> {
  if (tokens.length === 0) return;
  const { error } = await getPushSupabase()
    .from("user_push_tokens")
    .delete()
    .in("expo_push_token", tokens);
  if (error) throw error;
}

export async function upsertWebPushSubscription(input: {
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  expiration_time: string | null;
}): Promise<StoredWebPushSubscription> {
  const { data, error } = await getPushSupabase()
    .from("user_web_push_subscriptions")
    .upsert(
      { ...input, updated_at: new Date().toISOString() },
      { onConflict: "endpoint" }
    )
    .select("id, user_id, endpoint, p256dh, auth, expiration_time, created_at, updated_at")
    .single();

  if (error) throw error;
  return data;
}

export async function deleteWebPushSubscriptionForUser(input: {
  user_id: string;
  endpoint: string;
}): Promise<void> {
  const { error } = await getPushSupabase()
    .from("user_web_push_subscriptions")
    .delete()
    .eq("user_id", input.user_id)
    .eq("endpoint", input.endpoint);

  if (error) throw error;
}
