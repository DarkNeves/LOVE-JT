import { createClient } from "@supabase/supabase-js";

export interface StoredPushToken {
  id: string;
  user_id: string;
  expo_push_token: string;
  platform: "android" | "ios";
  created_at: string;
  updated_at: string;
}

let pushSupabase: ReturnType<typeof createClient> | null = null;

function getPushSupabase() {
  if (pushSupabase) return pushSupabase;
  const url = process.env.SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceRoleKey) {
    throw new Error("SUPABASE_SERVICE_ROLE_KEY is required for secure push-token storage");
  }
  pushSupabase = createClient(url, serviceRoleKey, {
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
  return data as StoredPushToken;
}

export async function getPushTokensForUser(userId: string): Promise<StoredPushToken[]> {
  const { data, error } = await getPushSupabase()
    .from("user_push_tokens")
    .select("id, user_id, expo_push_token, platform, created_at, updated_at")
    .eq("user_id", userId);

  if (error) throw error;
  return (data as StoredPushToken[] | null) ?? [];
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
