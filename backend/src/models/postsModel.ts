import supabase from "../../utils/supabase";

export interface CouplePost {
  id: string;
  room_id: string;
  author_user_id: string;
  caption: string;
  media_url: string;
  cloudinary_public_id: string | null;
  created_at: string;
  updated_at: string;
  interactions: CouplePostInteraction[];
  delete_request: CouplePostDeleteRequest | null;
}

export interface CouplePostInteraction {
  post_id: string;
  user_id: string;
  liked: boolean;
  favorited: boolean;
  updated_at: string;
}

export interface CouplePostDeleteRequest {
  id: string;
  post_id: string;
  room_id: string;
  requested_by: string;
  status: "pending" | "approved" | "rejected";
  responded_by: string | null;
  created_at: string;
  responded_at: string | null;
}

export async function getPosts(
  roomId: string,
  limit: number
): Promise<CouplePost[]> {
  const { data, error } = await supabase
    .from("couple_posts")
    .select(
      "id, room_id, author_user_id, caption, media_url, cloudinary_public_id, created_at, updated_at"
    )
    .eq("room_id", roomId)
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) throw error;
  const posts = data ?? [];
  if (posts.length === 0) return [];

  const postIds = posts.map((post) => post.id);
  const [interactionsResult, deleteRequestsResult] = await Promise.all([
    supabase
      .from("couple_post_interactions")
      .select("post_id, user_id, liked, favorited, updated_at")
      .in("post_id", postIds),
    supabase
      .from("couple_post_delete_requests")
      .select("id, post_id, room_id, requested_by, status, responded_by, created_at, responded_at")
      .in("post_id", postIds)
      .eq("status", "pending"),
  ]);

  if (interactionsResult.error) throw interactionsResult.error;
  if (deleteRequestsResult.error) throw deleteRequestsResult.error;
  const interactionsByPost = new Map<string, CouplePostInteraction[]>();
  for (const interaction of (interactionsResult.data ?? []) as CouplePostInteraction[]) {
    const current = interactionsByPost.get(interaction.post_id) ?? [];
    current.push(interaction);
    interactionsByPost.set(interaction.post_id, current);
  }

  return posts.map((post) => ({
    ...post,
    interactions: interactionsByPost.get(post.id) ?? [],
    delete_request: ((deleteRequestsResult.data ?? []) as CouplePostDeleteRequest[])
      .find((request) => request.post_id === post.id) ?? null,
  })) as CouplePost[];
}

export async function insertPost(attrs: {
  room_id: string;
  author_user_id: string;
  caption: string;
  media_url: string;
  cloudinary_public_id?: string;
}): Promise<CouplePost> {
  const { data, error } = await supabase
    .from("couple_posts")
    .insert(attrs)
    .select(
      "id, room_id, author_user_id, caption, media_url, cloudinary_public_id, created_at, updated_at"
    )
    .single();

  if (error) throw error;
  return { ...data, interactions: [], delete_request: null } as CouplePost;
}

export async function getPostById(postId: string): Promise<CouplePost> {
  const { data, error } = await supabase
    .from("couple_posts")
    .select("id, room_id, author_user_id, caption, media_url, cloudinary_public_id, created_at, updated_at")
    .eq("id", postId)
    .single();

  if (error) throw error;
  return { ...data, interactions: [], delete_request: null } as CouplePost;
}

export async function upsertPostInteraction(attrs: {
  post_id: string;
  user_id: string;
  liked: boolean;
  favorited: boolean;
}): Promise<CouplePostInteraction> {
  const { data, error } = await supabase
    .from("couple_post_interactions")
    .upsert({ ...attrs, updated_at: new Date().toISOString() }, { onConflict: "post_id,user_id" })
    .select("post_id, user_id, liked, favorited, updated_at")
    .single();

  if (error) throw error;
  return data as CouplePostInteraction;
}

export async function createDeleteRequest(attrs: {
  post_id: string;
  room_id: string;
  requested_by: string;
}): Promise<CouplePostDeleteRequest> {
  const { data, error } = await supabase
    .from("couple_post_delete_requests")
    .insert(attrs)
    .select("id, post_id, room_id, requested_by, status, responded_by, created_at, responded_at")
    .single();
  if (error) throw error;
  return data as CouplePostDeleteRequest;
}

export async function getDeleteRequest(requestId: string): Promise<CouplePostDeleteRequest> {
  const { data, error } = await supabase
    .from("couple_post_delete_requests")
    .select("id, post_id, room_id, requested_by, status, responded_by, created_at, responded_at")
    .eq("id", requestId)
    .single();
  if (error) throw error;
  return data as CouplePostDeleteRequest;
}

export async function rejectDeleteRequest(requestId: string, respondedBy: string) {
  const { data, error } = await supabase
    .from("couple_post_delete_requests")
    .update({ status: "rejected", responded_by: respondedBy, responded_at: new Date().toISOString() })
    .eq("id", requestId)
    .eq("status", "pending")
    .select("id, post_id, room_id, requested_by, status, responded_by, created_at, responded_at")
    .single();
  if (error) throw error;
  return data as CouplePostDeleteRequest;
}

export async function approveDeleteRequest(requestId: string, respondedBy: string) {
  const { data, error } = await supabase
    .from("couple_post_delete_requests")
    .update({ status: "approved", responded_by: respondedBy, responded_at: new Date().toISOString() })
    .eq("id", requestId)
    .eq("status", "pending")
    .select("id, post_id, room_id, requested_by, status, responded_by, created_at, responded_at")
    .single();
  if (error) throw error;
  return data as CouplePostDeleteRequest;
}

export async function reopenApprovedDeleteRequest(requestId: string, respondedBy: string) {
  const { error } = await supabase
    .from("couple_post_delete_requests")
    .update({ status: "pending", responded_by: null, responded_at: null })
    .eq("id", requestId)
    .eq("status", "approved")
    .eq("responded_by", respondedBy);
  if (error) throw error;
}

export async function deletePost(postId: string) {
  const { error } = await supabase.from("couple_posts").delete().eq("id", postId);
  if (error) throw error;
}
