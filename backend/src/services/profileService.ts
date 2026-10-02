import * as profileModel from "../models/profileModel";
import * as postsModel from "../models/postsModel";
import * as userModel from "../models/userModel";
import * as cloudinaryMediaService from "./cloudinaryMediaService";

const PROFILE_GALLERY_LIMIT = 60;

function galleryFromPosts(posts: postsModel.CouplePost[]) {
  return posts.flatMap((post) => [
    {
      id: `post:${post.id}:primary`,
      post_id: post.id,
      media_asset_id: post.media_asset_id,
      media_url: post.media_url,
      created_at: post.created_at,
    },
    ...post.media.map((media) => ({
      id: `post-media:${media.id}`,
      post_id: post.id,
      media_asset_id: media.media_asset_id,
      media_url: media.media_url,
      created_at: media.created_at,
    })),
  ]).slice(0, PROFILE_GALLERY_LIMIT);
}

export async function getProfile(userId: string) {
  const [user, feedPosts, memories, additionalPhotos] = await Promise.all([
    userModel.getUser(userId),
    postsModel.getProfilePosts(userId, PROFILE_GALLERY_LIMIT),
    profileModel.countProfileMemories(userId),
    profileModel.countAdditionalProfilePhotos(userId),
  ]);
  if (!user) return null;
  const gallery = galleryFromPosts(feedPosts);
  const galleryPostIds = new Set(gallery.map((photo) => photo.post_id));
  return {
    user,
    gallery,
    feed_posts: feedPosts.filter((post) => galleryPostIds.has(post.id)),
    stats: { memories, photos: memories + additionalPhotos },
  };
}

async function cleanupDetachedAsset(assetId: string | null, userId: string) {
  if (!assetId) return;
  try {
    await cloudinaryMediaService.destroyDetachedOwnedAsset(assetId, userId);
  } catch (error) {
    // The profile mutation is already committed. Keep the detached registry row
    // for a later cleanup instead of turning a successful user action into an error.
    console.error("profile_media_cleanup_failed", {
      assetId,
      userId,
      message: error instanceof Error ? error.message : "Unknown media cleanup error",
    });
  }
}

export async function setProfileImage(userId: string, kind: "avatar" | "cover", mediaAssetId: string) {
  const detachedAssetId = await profileModel.claimProfileImage(kind, mediaAssetId);
  void cleanupDetachedAsset(detachedAssetId === mediaAssetId ? null : detachedAssetId, userId);
  return userModel.getUser(userId);
}

export async function removeProfileImage(userId: string, kind: "avatar" | "cover") {
  const detachedAssetId = await profileModel.removeProfileImage(kind);
  await cleanupDetachedAsset(detachedAssetId, userId);
  return userModel.getUser(userId);
}
