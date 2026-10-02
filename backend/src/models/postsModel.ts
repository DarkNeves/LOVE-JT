import supabase from "../../utils/supabase";

export interface CouplePost {
  id: string;
  room_id: string;
  author_user_id: string;
  caption: string;
  media_url: string;
  cloudinary_public_id: string | null;
  media_asset_id: string | null;
  display_aspect_ratio: "1:1" | "3:4" | "4:3" | "9:16" | "16:9" | null;
  frame_position_x: number;
  frame_position_y: number;
  frame_zoom: number;
  moment_date: string | null;
  memory_layout: MemoryLayout;
  card_color: string | null;
  media: CouplePostMedia[];
  created_at: string;
  updated_at: string;
  interactions: CouplePostInteraction[];
  delete_request: CouplePostDeleteRequest | null;
}

export type MemoryLayout = "single" | "split" | "stacked" | "feature" | "hero-pair" | "balanced" | "grid" | "mosaic";

export interface CouplePostMedia {
  id: string;
  post_id: string;
  media_url: string;
  cloudinary_public_id: string;
  media_asset_id: string | null;
  display_order: number;
  frame_position_x: number;
  frame_position_y: number;
  frame_zoom: number;
  created_at: string;
}

export interface NewPostMedia {
  media_asset_id: string;
  display_order: number;
  frame_position_x: number;
  frame_position_y: number;
  frame_zoom: number;
}

type CreatedPostRow = Omit<CouplePost, "media" | "interactions" | "delete_request">;

const memoryAspectRatios = ["1:1", "3:4", "4:3", "9:16", "16:9"] as const;
const memoryLayouts = ["single", "split", "stacked", "feature", "hero-pair", "balanced", "grid", "mosaic"] as const;

function isMemoryAspectRatio(value: unknown): value is NonNullable<CouplePost["display_aspect_ratio"]> {
  return typeof value === "string" && memoryAspectRatios.some((ratio) => ratio === value);
}

function isMemoryLayout(value: unknown): value is MemoryLayout {
  return typeof value === "string" && memoryLayouts.some((layout) => layout === value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isCreatedPostRow(value: unknown): value is CreatedPostRow {
  if (!isRecord(value)) return false;
  const row = value;
  return typeof row.id === "string"
    && typeof row.room_id === "string"
    && typeof row.author_user_id === "string"
    && typeof row.caption === "string"
    && typeof row.media_url === "string"
    && (row.cloudinary_public_id === null || typeof row.cloudinary_public_id === "string")
    && (row.media_asset_id === null || typeof row.media_asset_id === "string")
    && (row.display_aspect_ratio === null || isMemoryAspectRatio(row.display_aspect_ratio))
    && typeof row.frame_position_x === "number"
    && typeof row.frame_position_y === "number"
    && typeof row.frame_zoom === "number"
    && (row.moment_date === null || typeof row.moment_date === "string")
    && isMemoryLayout(row.memory_layout)
    && (row.card_color === null || (typeof row.card_color === "string" && /^#[0-9A-F]{6}$/.test(row.card_color)))
    && typeof row.created_at === "string"
    && typeof row.updated_at === "string";
}

const postFields = "id, room_id, author_user_id, caption, media_url, cloudinary_public_id, media_asset_id, display_aspect_ratio, frame_position_x, frame_position_y, frame_zoom, moment_date, memory_layout, card_color, created_at, updated_at";
const mediaFields = "id, post_id, media_url, cloudinary_public_id, media_asset_id, display_order, frame_position_x, frame_position_y, frame_zoom, created_at";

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

export interface ProfileFeedPage {
  items: CouplePost[];
  offset: number;
  total: number;
  has_previous: boolean;
  has_next: boolean;
  anchor_found: boolean;
}

async function hydratePosts(posts: CreatedPostRow[]): Promise<CouplePost[]> {
  if (posts.length === 0) return [];

  const postIds = posts.map((post) => post.id);
  const [interactionsResult, deleteRequestsResult, mediaResult] = await Promise.all([
    supabase
      .from("couple_post_interactions")
      .select("post_id, user_id, liked, favorited, updated_at")
      .in("post_id", postIds),
    supabase
      .from("couple_post_delete_requests")
      .select("id, post_id, room_id, requested_by, status, responded_by, created_at, responded_at")
      .in("post_id", postIds)
      .eq("status", "pending"),
    supabase
      .from("couple_post_media")
      .select(mediaFields)
      .in("post_id", postIds)
      .order("display_order", { ascending: true }),
  ]);

  if (interactionsResult.error) throw interactionsResult.error;
  if (deleteRequestsResult.error) throw deleteRequestsResult.error;
  if (mediaResult.error) throw mediaResult.error;
  const interactionsByPost = new Map<string, CouplePostInteraction[]>();
  for (const interaction of (interactionsResult.data ?? []) as CouplePostInteraction[]) {
    const current = interactionsByPost.get(interaction.post_id) ?? [];
    current.push(interaction);
    interactionsByPost.set(interaction.post_id, current);
  }
  const mediaByPost = new Map<string, CouplePostMedia[]>();
  for (const media of (mediaResult.data ?? []) as CouplePostMedia[]) {
    const current = mediaByPost.get(media.post_id) ?? [];
    current.push(media);
    mediaByPost.set(media.post_id, current);
  }

  return posts.map((post) => ({
    ...post,
    interactions: interactionsByPost.get(post.id) ?? [],
    media: mediaByPost.get(post.id) ?? [],
    delete_request: ((deleteRequestsResult.data ?? []) as CouplePostDeleteRequest[])
      .find((request) => request.post_id === post.id) ?? null,
  }));
}

export async function getPosts(
  roomId: string,
  limit: number,
  selection: { from?: string; to?: string; postId?: string } = {}
): Promise<CouplePost[]> {
  let query = supabase
    .from("couple_posts")
    .select(postFields)
    .eq("room_id", roomId);
  if (selection.from && selection.to) {
    query = query.gte("moment_date", selection.from).lte("moment_date", selection.to);
  }
  if (selection.postId) query = query.eq("id", selection.postId);
  const { data, error } = await query
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) throw error;
  return hydratePosts((data ?? []) as CreatedPostRow[]);
}

export async function getProfilePosts(
  authorUserId: string,
  limit: number
): Promise<CouplePost[]> {
  const { data, error } = await supabase
    .from("couple_posts")
    .select(postFields)
    .eq("author_user_id", authorUserId)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(limit);

  if (error) throw error;
  return hydratePosts((data ?? []) as CreatedPostRow[]);
}

export async function getProfileFeedPage(input: {
  room_id: string;
  author_user_id: string;
  limit: number;
  offset: number;
  anchor_post_id?: string;
}): Promise<ProfileFeedPage> {
  const countQuery = await supabase
    .from("couple_posts")
    .select("id", { count: "exact", head: true })
    .eq("room_id", input.room_id)
    .eq("author_user_id", input.author_user_id);
  if (countQuery.error) throw countQuery.error;
  const total = countQuery.count ?? 0;
  let anchorFound = !input.anchor_post_id;
  let resolvedOffset = Math.max(0, input.offset);

  if (input.anchor_post_id) {
    const anchorResult = await supabase
      .from("couple_posts")
      .select("id, created_at")
      .eq("id", input.anchor_post_id)
      .eq("room_id", input.room_id)
      .eq("author_user_id", input.author_user_id)
      .maybeSingle();
    if (anchorResult.error) throw anchorResult.error;
    const anchor = anchorResult.data as { id: string; created_at: string } | null;
    anchorFound = Boolean(anchor);

    if (anchor) {
      const [newerDates, sameDateLaterIds] = await Promise.all([
        supabase
          .from("couple_posts")
          .select("id", { count: "exact", head: true })
          .eq("room_id", input.room_id)
          .eq("author_user_id", input.author_user_id)
          .gt("created_at", anchor.created_at),
        supabase
          .from("couple_posts")
          .select("id", { count: "exact", head: true })
          .eq("room_id", input.room_id)
          .eq("author_user_id", input.author_user_id)
          .eq("created_at", anchor.created_at)
          .gt("id", anchor.id),
      ]);
      if (newerDates.error) throw newerDates.error;
      if (sameDateLaterIds.error) throw sameDateLaterIds.error;
      const anchorIndex = (newerDates.count ?? 0) + (sameDateLaterIds.count ?? 0);
      resolvedOffset = Math.max(0, anchorIndex - Math.floor(input.limit / 2));
    }
  }

  resolvedOffset = Math.min(resolvedOffset, Math.max(0, total - input.limit));
  const pageResult = await supabase
    .from("couple_posts")
    .select(postFields)
    .eq("room_id", input.room_id)
    .eq("author_user_id", input.author_user_id)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .range(resolvedOffset, resolvedOffset + input.limit - 1);
  if (pageResult.error) throw pageResult.error;
  const items = await hydratePosts((pageResult.data ?? []) as CreatedPostRow[]);

  return {
    items,
    offset: resolvedOffset,
    total,
    has_previous: resolvedOffset > 0,
    has_next: resolvedOffset + items.length < total,
    anchor_found: anchorFound,
  };
}

export async function insertPost(attrs: {
  room_id: string;
  author_user_id: string;
  caption: string;
  media_asset_id: string;
  display_aspect_ratio: "1:1" | "3:4" | "4:3" | "9:16" | "16:9";
  frame_position_x: number;
  frame_position_y: number;
  frame_zoom: number;
  moment_date: string;
  memory_layout: MemoryLayout;
  card_color?: string;
  additional_media: NewPostMedia[];
}): Promise<CouplePost> {
  const { additional_media: additionalMedia, ...post } = attrs;
  const { data, error } = await supabase
    .rpc("create_couple_post_with_assets", {
      p_room_id: post.room_id,
      p_author_user_id: post.author_user_id,
      p_caption: post.caption,
      p_primary_media_asset_id: post.media_asset_id,
      p_display_aspect_ratio: post.display_aspect_ratio,
      p_frame_position_x: post.frame_position_x,
      p_frame_position_y: post.frame_position_y,
      p_frame_zoom: post.frame_zoom,
      p_moment_date: post.moment_date,
      p_memory_layout: post.memory_layout,
      p_additional_media: additionalMedia,
      p_card_color: post.card_color ?? null,
    })
    .single();

  if (error) throw error;
  if (!isCreatedPostRow(data)) throw new Error("Post creation returned an invalid row");
  const { data: media, error: mediaError } = await supabase
    .from("couple_post_media")
    .select(mediaFields)
    .eq("post_id", data.id)
    .order("display_order", { ascending: true });
  if (mediaError) throw mediaError;
  return {
    id: data.id,
    room_id: data.room_id,
    author_user_id: data.author_user_id,
    caption: data.caption,
    media_url: data.media_url,
    cloudinary_public_id: data.cloudinary_public_id,
    media_asset_id: data.media_asset_id,
    display_aspect_ratio: data.display_aspect_ratio,
    frame_position_x: data.frame_position_x,
    frame_position_y: data.frame_position_y,
    frame_zoom: data.frame_zoom,
    moment_date: data.moment_date,
    memory_layout: data.memory_layout,
    card_color: data.card_color,
    created_at: data.created_at,
    updated_at: data.updated_at,
    media: media ?? [],
    interactions: [],
    delete_request: null,
  };
}

export async function getPostById(postId: string): Promise<CouplePost> {
  const [postResult, mediaResult] = await Promise.all([
    supabase.from("couple_posts").select(postFields).eq("id", postId).single(),
    supabase.from("couple_post_media").select(mediaFields).eq("post_id", postId).order("display_order", { ascending: true }),
  ]);

  if (postResult.error) throw postResult.error;
  if (mediaResult.error) throw mediaResult.error;
  return { ...postResult.data, media: mediaResult.data ?? [], interactions: [], delete_request: null } as CouplePost;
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
