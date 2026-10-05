import { getServiceRoleSupabaseClient } from "../../utils/supabase";

export async function findAccessibleImage(photoId: string, kind: "memoria" | "conquista", userId: string): Promise<string | null> {
  const db = getServiceRoleSupabaseClient();
  let source: string | null = null;
  let roomId: string | null = null;
  if (kind === "memoria") {
    const { data: media, error } = await db.from("couple_post_media").select("post_id, media_url").eq("id", photoId).maybeSingle();
    if (error) throw error;
    // Legacy single-image posts use the post id as their real photo id.
    const { data: post, error: postError } = await db.from("couple_posts").select("room_id, media_url")
      .eq("id", media?.post_id ?? photoId).maybeSingle();
    if (postError) throw postError;
    if (post) { roomId = post.room_id; source = media?.media_url ?? post.media_url; }
  } else {
    const { data: photo, error } = await db.from("couple_monthly_goal_photos").select("goal_id, media_url").eq("id", photoId).maybeSingle();
    if (error) throw error;
    if (!photo) return null;
    const { data: goal, error: goalError } = await db.from("couple_monthly_goals").select("room_id").eq("id", photo.goal_id).maybeSingle();
    if (goalError) throw goalError;
    if (goal) { roomId = goal.room_id; source = photo.media_url; }
  }
  if (!roomId || !source) return null;
  // Service-role reads are scoped explicitly, including when a signed link is redeemed.
  const { data: room, error } = await db.from("room").select("user_1, user_2").eq("room_id", roomId).maybeSingle();
  if (error) throw error;
  return room && (room.user_1 === userId || room.user_2 === userId) ? source : null;
}
