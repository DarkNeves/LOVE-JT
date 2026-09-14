import { v2 as cloudinary } from "cloudinary";

import * as postsModel from "../models/postsModel";
import * as roomModel from "../models/roomModel";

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

export async function fetchPosts(input: {
  room_id: string;
  requester_user_id: string;
  limit: number;
}) {
  await assertRoomMember(input.room_id, input.requester_user_id);
  return postsModel.getPosts(input.room_id, input.limit);
}

export async function createPost(input: {
  room_id: string;
  author_user_id: string;
  caption: string;
  media_url: string;
  cloudinary_public_id?: string;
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
  return postsModel.insertPost(input);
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

  const mediaResources = [
    { media_url: post.media_url, cloudinary_public_id: post.cloudinary_public_id },
    ...post.media,
  ];
  if (mediaResources.some((media) => !media.cloudinary_public_id)) {
    throw new PostDeleteError(409, "This older memory cannot be safely deleted until its Cloudinary metadata is restored");
  }
  const hasCloudinaryConfig = Boolean(
    process.env.CLOUDINARY_URL ||
      (process.env.CLOUDINARY_CLOUD_NAME && process.env.CLOUDINARY_API_KEY && process.env.CLOUDINARY_API_SECRET)
  );
  if (!hasCloudinaryConfig) throw new PostDeleteError(503, "Server-side Cloudinary deletion is not configured");
  if (!process.env.CLOUDINARY_URL) {
    cloudinary.config({
      cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
      api_key: process.env.CLOUDINARY_API_KEY,
      api_secret: process.env.CLOUDINARY_API_SECRET,
    });
  }

  await Promise.all(mediaResources.map(async (media) => {
    try {
      const resource = await cloudinary.api.resource(media.cloudinary_public_id!, { resource_type: "image" });
      if (resource.secure_url !== media.media_url) {
        throw new PostDeleteError(409, "Stored Cloudinary metadata does not match this memory");
      }
    } catch (error: any) {
      if (error instanceof PostDeleteError || error?.http_code !== 404) throw error;
    }
  }));

  try {
    await postsModel.approveDeleteRequest(request.id, respondedBy);
  } catch (error: any) {
    if (error?.code === "PGRST116") throw new PostDeleteError(409, "This deletion request is no longer pending");
    throw error;
  }

  try {
    const destroyed = await Promise.all(mediaResources.map((media) => cloudinary.uploader.destroy(
      media.cloudinary_public_id!,
      {
        resource_type: "image",
        invalidate: true,
      }
    )));
    if (destroyed.some((result) => !["ok", "not found"].includes(result.result))) {
      throw new PostDeleteError(502, "Cloudinary did not confirm image deletion");
    }
    await postsModel.deletePost(post.id);
  } catch (error) {
    await postsModel.reopenApprovedDeleteRequest(request.id, respondedBy).catch(() => undefined);
    throw error;
  }
  return { post_id: post.id, status: "approved" as const };
}
