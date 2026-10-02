import supabase from "../../utils/supabase";

export interface ProfileGalleryPhotoRow {
  id: string;
  post_id: string;
  media_asset_id: string | null;
  media_url: string;
  created_at: string;
}

interface ProfilePostRow {
  id: string;
  media_asset_id: string | null;
  media_url: string;
  created_at: string;
}

interface ProfilePostMediaRow {
  id: string;
  post_id: string;
  media_asset_id: string | null;
  media_url: string;
  display_order: number;
  created_at: string;
}

const PROFILE_GALLERY_LIMIT = 60;

export async function listProfileMemoryPhotos(userId: string): Promise<ProfileGalleryPhotoRow[]> {
  const { data: postsData, error: postsError } = await supabase
    .from("couple_posts")
    .select("id, media_asset_id, media_url, created_at")
    .eq("author_user_id", userId)
    .order("created_at", { ascending: false })
    .limit(PROFILE_GALLERY_LIMIT);
  if (postsError) throw postsError;

  const posts = (postsData ?? []) as ProfilePostRow[];
  if (!posts.length) return [];

  const postIds = posts.map((post) => post.id);
  const { data: mediaData, error: mediaError } = await supabase
    .from("couple_post_media")
    .select("id, post_id, media_asset_id, media_url, display_order, created_at")
    .in("post_id", postIds)
    .order("display_order", { ascending: true });
  if (mediaError) throw mediaError;

  const mediaByPost = new Map<string, ProfilePostMediaRow[]>();
  for (const media of (mediaData ?? []) as ProfilePostMediaRow[]) {
    const current = mediaByPost.get(media.post_id) ?? [];
    current.push(media);
    mediaByPost.set(media.post_id, current);
  }

  return posts.flatMap((post) => [
    {
      id: `post:${post.id}:primary`,
      post_id: post.id,
      media_asset_id: post.media_asset_id,
      media_url: post.media_url,
      created_at: post.created_at,
    },
    ...(mediaByPost.get(post.id) ?? []).map((media) => ({
      id: `post-media:${media.id}`,
      post_id: post.id,
      media_asset_id: media.media_asset_id,
      media_url: media.media_url,
      created_at: media.created_at,
    })),
  ]).slice(0, PROFILE_GALLERY_LIMIT);
}

export async function countProfileMemories(userId: string): Promise<number> {
  const { count, error } = await supabase
    .from("couple_posts")
    .select("id", { count: "exact", head: true })
    .eq("author_user_id", userId);
  if (error) throw error;
  return count ?? 0;
}

export async function countAdditionalProfilePhotos(userId: string): Promise<number> {
  const { count, error } = await supabase
    .from("couple_post_media")
    .select("id, couple_posts!inner(author_user_id)", { count: "exact", head: true })
    .eq("couple_posts.author_user_id", userId);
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
