import * as profileModel from "../models/profileModel";
import * as userModel from "../models/userModel";
import * as cloudinaryMediaService from "./cloudinaryMediaService";

export async function getProfile(userId: string) {
  const [user, gallery, memories, additionalPhotos] = await Promise.all([
    userModel.getUser(userId),
    profileModel.listProfileMemoryPhotos(userId),
    profileModel.countProfileMemories(userId),
    profileModel.countAdditionalProfilePhotos(userId),
  ]);
  if (!user) return null;
  return {
    user,
    gallery,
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
