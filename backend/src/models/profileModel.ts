import supabase from "../../utils/supabase";

export interface ProfileMediaRow {
  id: string;
  user_id: string;
  media_asset_id: string;
  media_url: string;
  sort_order: number;
  created_at: string;
}

const profileMediaFields = "id, user_id, media_asset_id, media_url, sort_order, created_at";

export async function listProfileMedia(userId: string): Promise<ProfileMediaRow[]> {
  const { data, error } = await supabase
    .from("profile_media")
    .select(profileMediaFields)
    .eq("user_id", userId)
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as ProfileMediaRow[];
}

export async function countProfileMemories(userId: string): Promise<number> {
  const { count, error } = await supabase
    .from("couple_posts")
    .select("id", { count: "exact", head: true })
    .eq("author_user_id", userId);
  if (error) throw error;
  return count ?? 0;
}

export async function claimProfileImage(kind: "avatar" | "cover", mediaAssetId: string) {
  const { data, error } = await supabase.rpc("claim_profile_image", {
    p_kind: kind,
    p_media_asset_id: mediaAssetId,
  });
  if (error) throw error;
  return typeof data === "string" ? data : null;
}

export async function removeProfileImage(kind: "avatar" | "cover") {
  const { data, error } = await supabase.rpc("remove_profile_image", { p_kind: kind });
  if (error) throw error;
  return typeof data === "string" ? data : null;
}

export async function addGalleryMedia(mediaAssetId: string): Promise<ProfileMediaRow> {
  const { data, error } = await supabase
    .rpc("add_profile_gallery_media", { p_media_asset_id: mediaAssetId })
    .single();
  if (error) throw error;
  return data as ProfileMediaRow;
}

export async function removeGalleryMedia(profileMediaId: string) {
  const { data, error } = await supabase.rpc("remove_profile_gallery_media", {
    p_profile_media_id: profileMediaId,
  });
  if (error) throw error;
  return typeof data === "string" ? data : null;
}
