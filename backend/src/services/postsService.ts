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

export async function deleteMemory(postId: string, actor: string, photo?: postsModel.MemoryPhotoDeletion) {
  try {
    const operation: { id: string; assets: cloudinaryMediaService.MemoryDeletionAsset[] } =
      await postsModel.processMemoryDeletion(postId, actor, photo);
    await cloudinaryMediaService.destroyMemoryAssets(operation.assets);
    const result: { post_id: string; post_deleted: boolean } =
      await postsModel.processMemoryDeletion(postId, actor, photo, operation.id);
    return result;
  } catch (error: unknown) {
    if (error instanceof cloudinaryMediaService.CloudinaryMediaError) {
      throw new PostDeleteError(error.status, error.message);
    }
    if (typeof error === "object" && error !== null && "code" in error) {
      if (error.code === "P0002") throw new PostDeleteError(404, "Memória ou foto indisponível.");
      if (error.code === "55000") throw new PostDeleteError(409, "A memória foi alterada ou tem uma exclusão pendente. Atualize e tente de novo.");
      if (error.code === "22023") throw new PostDeleteError(400, "Identificação da foto inválida.");
    }
    throw error;
  }
}
