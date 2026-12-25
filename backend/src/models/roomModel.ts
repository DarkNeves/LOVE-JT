import supabase, { getServiceRoleSupabaseClient } from "../../utils/supabase";
import { safeErrorMetadata } from "../utils/safeLog";
//ROLE: Database access layer

export interface PlaybackState {
  is_playing: boolean;
  current_track_uri?: string;
  progress_ms: number;
  controlled_by_user_id?: string;
}

export async function createRoom(attrs: { room_id: string; user_1: string }) {
  const { data: creator, error: creatorError } = await supabase
    .from("users")
    .select("anniversary_date")
    .eq("user_id", attrs.user_1)
    .maybeSingle();

  if (creatorError) throw creatorError;

  const { data, error } = await supabase
    .from("room")
    .insert([
      {
        ...attrs,
        relationship_start_date: creator?.anniversary_date ?? null,
      },
    ]) // insert 1 new row
    .select() // ask Supabase to send back the new row's columns
    .single(); // "I know it's exactly one row—give me the object directly"
  if (error) throw error;
  return data;
}

export async function checkRoom(attrs: { room_id: string }) {
  const { data, error } = await supabase
    .rpc("can_access_or_join_room", { p_room_id: attrs.room_id });

  if (error) throw error;
  return data === true;
}

export async function joinRoom(attrs: { room_id: string; user_id: string }) {
  const { data, error } = await supabase
    .rpc("join_couple_room", { p_room_id: attrs.room_id });

  if (error) throw error;
  return data;
}

export async function updateRoomForLeaving(room_id: string, _user_id: string) {
  const { data, error } = await supabase
    .rpc("leave_couple_room", { p_room_id: room_id });
  if (error) throw error;
  return data;
}

export async function deleteRoom(attrs: {
  room_id: string;
  user_id: string;
}): Promise<string | null> {
  const serviceRoleSupabase = getServiceRoleSupabaseClient();
  const { data, error } = await serviceRoleSupabase
    .from("room")
    .delete()
    .eq("room_id", attrs.room_id)
    .eq("invite_closed", false)
    .or(
      `and(user_1.eq.${attrs.user_id},user_2.is.null),and(user_2.eq.${attrs.user_id},user_1.is.null)`
    )
    .select("room_id");

  if (error) throw error;

  return data?.[0]?.room_id || null;
}

export async function fetchRoom(user_id: string) {
  const { data, error } = await supabase
    .from("room")
    .select("room_id, user_1, user_2, filled, relationship_start_date, single_member_access, invite_closed")
    .or(`user_1.eq.${user_id},user_2.eq.${user_id}`)
    .single();

  if (error) {
    console.error("room_fetch_failed", safeErrorMetadata(error));
    if (error.code === "PGRST116") {
      console.log("❌ No room found for user:", user_id);
      return null;
    }
    throw error;
  }

  if (!data) {
    console.log("❌ No data returned from database for user:", user_id);
    return null;
  }
  return data;
}

export async function fetchRoomByUserId(attrs: { user_id: string }) {
  const { data, error } = await supabase
    .from("room")
    .select()
    .or(`user_1.eq.${attrs.user_id}, user_2.eq.${attrs.user_id}`)
    .single();
  if (error) throw error;
  return data;
}
export async function getRoomById(room_id: string) {
  const { data, error } = await supabase
    .from("room")
    .select()
    .eq("room_id", room_id)
    .single();
  if (error) throw error;
  return data;
}

export async function updateRelationshipStartDate(
  room_id: string,
  relationship_start_date: string
) {
  const { data, error } = await supabase
    .from("room")
    .update({ relationship_start_date })
    .eq("room_id", room_id)
    .select("room_id, user_1, user_2, filled, relationship_start_date, single_member_access, invite_closed")
    .single();

  if (error) throw error;
  return data;
}

export async function updatePlaybackState(
  room_id: string,
  playback_state: PlaybackState
) {
  const { data, error } = await supabase
    .from("room")
    .update({
      playback_state,
    })
    .eq("room_id", room_id)
    .select("playback_state")
    .single();

  if (error) throw error;
  return data;
}

export async function getPlaybackState(
  room_id: string
): Promise<PlaybackState | null> {
  console.log("🔍 Getting playback state for room_id:", room_id);

  const { data, error } = await supabase
    .from("room")
    .select("playback_state")
    .eq("room_id", room_id)
    .single();

  if (error) {
    console.error("❌ Database error getting playback state:", error);
    throw error;
  }

  console.log("✅ Playback state data:", data);
  return data?.playback_state || null;
}
