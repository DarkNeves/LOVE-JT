import * as postsModel from "../models/postsModel";
import * as roomModel from "../models/roomModel";
import * as cloudinaryMediaService from "./cloudinaryMediaService";

async function assertRoomMember(roomId: string, userId: string) {
  const room = await roomModel.getRoomById(roomId);
  if (room.user_1 !== userId && room.user_2 !== userId) {
    throw new PostDeleteError(403, "User is not a member of this room");
  }
  return room;
}

export class PostDeleteError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

export class PostMediaError extends Error {
  constructor(readonly status: number, message = "Invalid media resource") {
    super(message);
  }
}

export async function fetchPosts(input: {
  room_id: string;
  requester_user_id: string;
  limit: number;
  from?: string;
  to?: string;
  postId?: string;
}) {
  await assertRoomMember(input.room_id, input.requester_user_id);
  return postsModel.getPosts(input.room_id, input.limit, input);
}

export async function fetchProfileFeed(input: {
  room_id: string;
  requester_user_id: string;
  author_user_id: string;
  limit: number;
  offset: number;
  anchor_post_id?: string;
}) {
  const room = await assertRoomMember(input.room_id, input.requester_user_id);
  if (room.user_1 !== input.author_user_id && room.user_2 !== input.author_user_id) {
    throw new PostDeleteError(403, "Profile feed is limited to this room's members");
  }
  return postsModel.getProfileFeedPage({
    room_id: input.room_id,
    author_user_id: input.author_user_id,
    limit: input.limit,
    offset: input.offset,
    anchor_post_id: input.anchor_post_id,
  });
}

export async function createPost(input: {
  room_id: string;
  author_user_id: string;
  caption: string;
  media_asset_id: string;
  display_aspect_ratio: "1:1" | "3:4" | "4:3" | "9:16" | "16:9";
  frame_position_x: number;
  frame_position_y: number;
  frame_zoom: number;
  moment_date: string;
  memory_layout: postsModel.MemoryLayout;
  card_color?: string;
  additional_media: postsModel.NewPostMedia[];
}) {
  await assertRoomMember(input.room_id, input.author_user_id);
  try {
    return await postsModel.insertPost(input);
  } catch (error: any) {
    if (error?.code === "42501") throw new PostMediaError(404);
    if (error?.code === "22023") throw new PostMediaError(400);
    throw error;
  }
}

export async function updatePostInteraction(input: {
  post_id: string;
  user_id: string;
  liked: boolean;
  favorited: boolean;
}) {
  const post = await postsModel.getPostById(input.post_id);
  await assertRoomMember(post.room_id, input.user_id);
  return postsModel.upsertPostInteraction(input);
}

export async function requestPostDeletion(postId: string, requestedBy: string) {
  const post = await postsModel.getPostById(postId);
  const room = await assertRoomMember(post.room_id, requestedBy);
  const otherMember = room.user_1 === requestedBy ? room.user_2 : room.user_1;
  if (!otherMember) throw new PostDeleteError(409, "This memory has no other member available to approve deletion");
  try {
    return await postsModel.createDeleteRequest({
      post_id: post.id,
      room_id: post.room_id,
      requested_by: requestedBy,
    });
  } catch (error: any) {
    if (error?.code === "23505") throw new PostDeleteError(409, "A deletion request is already pending");
    throw error;
  }
}

export async function respondToPostDeletion(
  requestId: string,
  respondedBy: string,
  decision: "approve" | "reject"
) {
  const request = await postsModel.getDeleteRequest(requestId);
  if (request.status !== "pending") throw new PostDeleteError(409, "This deletion request is no longer pending");
  if (request.requested_by === respondedBy) throw new PostDeleteError(403, "The requester cannot respond to their own request");

  const post = await postsModel.getPostById(request.post_id);
  if (post.room_id !== request.room_id) throw new PostDeleteError(409, "Deletion request does not match this memory");
  await assertRoomMember(post.room_id, respondedBy);

  if (decision === "reject") {
    try {
      return await postsModel.rejectDeleteRequest(request.id, respondedBy);
    } catch (error: any) {
      if (error?.code === "PGRST116") throw new PostDeleteError(409, "This deletion request is no longer pending");
      throw error;
    }
  }

  try {
    await postsModel.approveDeleteRequest(request.id, respondedBy);
  } catch (error: any) {
    if (error?.code === "PGRST116") throw new PostDeleteError(409, "This deletion request is no longer pending");
    throw error;
  }

  try {
    await cloudinaryMediaService.destroyAttachedAssets({
      room_id: post.room_id,
      owner_type: "post",
      owner_record_id: post.id,
    });
    await postsModel.deletePost(post.id);
  } catch (error) {
    await postsModel.reopenApprovedDeleteRequest(request.id, respondedBy).catch(() => undefined);
    if (error instanceof cloudinaryMediaService.CloudinaryMediaError) {
      throw new PostDeleteError(error.status, error.message);
    }
    throw error;
  }
  return { post_id: post.id, status: "approved" as const };
}
