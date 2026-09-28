import * as profileModel from "../models/profileModel";
import * as userModel from "../models/userModel";
import * as cloudinaryMediaService from "./cloudinaryMediaService";

export async function getProfile(userId: string) {
  const [user, gallery, memories] = await Promise.all([
    userModel.getUser(userId),
    profileModel.listProfileMedia(userId),
    profileModel.countProfileMemories(userId),
  ]);
  if (!user) return null;
  return {
    user,
    gallery,
    stats: { memories, photos: gallery.length },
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
  await cleanupDetachedAsset(detachedAssetId === mediaAssetId ? null : detachedAssetId, userId);
  return userModel.getUser(userId);
}

export async function removeProfileImage(userId: string, kind: "avatar" | "cover") {
  const detachedAssetId = await profileModel.removeProfileImage(kind);
  await cleanupDetachedAsset(detachedAssetId, userId);
  return userModel.getUser(userId);
}

export async function addGalleryMedia(mediaAssetId: string) {
  return profileModel.addGalleryMedia(mediaAssetId);
}

export async function removeGalleryMedia(userId: string, profileMediaId: string) {
  const detachedAssetId = await profileModel.removeGalleryMedia(profileMediaId);
  await cleanupDetachedAsset(detachedAssetId, userId);
}
