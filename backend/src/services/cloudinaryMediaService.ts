import { randomUUID } from "node:crypto";
import { v2 as cloudinary } from "cloudinary";

import * as cloudinaryMediaModel from "../models/cloudinaryMediaModel";
import * as roomModel from "../models/roomModel";

export class CloudinaryMediaError extends Error {
  constructor(readonly status: number, message = "Invalid media resource") {
    super(message);
  }
}

function configureCloudinary() {
  const configured = Boolean(
    process.env.CLOUDINARY_URL
    || (process.env.CLOUDINARY_CLOUD_NAME && process.env.CLOUDINARY_API_KEY && process.env.CLOUDINARY_API_SECRET)
  );
  if (!configured) throw new CloudinaryMediaError(503, "Media storage is unavailable");
  if (!process.env.CLOUDINARY_URL) {
    cloudinary.config({
      cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
      api_key: process.env.CLOUDINARY_API_KEY,
      api_secret: process.env.CLOUDINARY_API_SECRET,
    });
  }
  const apiSecret = process.env.CLOUDINARY_API_SECRET || cloudinary.config().api_secret;
  if (!apiSecret) throw new CloudinaryMediaError(503, "Media storage is unavailable");
  return apiSecret;
}

async function assertRoomMember(roomId: string, userId: string) {
  try {
    const room = await roomModel.getRoomById(roomId);
    if (room.user_1 !== userId && room.user_2 !== userId) throw new Error("not a member");
  } catch {
    throw new CloudinaryMediaError(404);
  }
}

function folderSegment(value: string) {
  return value.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 80) || "unknown";
}

export async function createUploadSignature(roomId: string, userId: string) {
  await assertRoomMember(roomId, userId);
  const apiSecret = configureCloudinary();

  const assetId = randomUUID();
  const publicId = [
    "love-jt",
    "rooms",
    folderSegment(roomId),
    folderSegment(userId),
    assetId,
  ].join("/");
  const timestamp = Math.floor(Date.now() / 1000);
  const overwrite = false;

  await cloudinaryMediaModel.createPendingAsset({
    id: assetId,
    room_id: roomId,
    uploaded_by_user_id: userId,
    cloudinary_public_id: publicId,
    resource_type: "image",
  });

  const signature = cloudinary.utils.api_sign_request(
    { overwrite, public_id: publicId, timestamp },
    apiSecret
  );
  return {
    asset_id: assetId,
    public_id: publicId,
    resource_type: "image" as const,
    overwrite,
    signature,
    timestamp,
  };
}

export async function completeUpload(assetId: string, userId: string) {
  const asset = await cloudinaryMediaModel.getAsset(assetId);
  if (!asset || asset.uploaded_by_user_id !== userId || asset.owner_record_id) {
    throw new CloudinaryMediaError(404);
  }
  await assertRoomMember(asset.room_id, userId);
  if (asset.status === "ready" && asset.secure_url) {
    return { asset_id: asset.id, url: asset.secure_url };
  }
  if (asset.status !== "pending") throw new CloudinaryMediaError(404);

  configureCloudinary();
  let resource: { public_id?: string; resource_type?: string; secure_url?: string };
  try {
    resource = await cloudinary.api.resource(asset.cloudinary_public_id, {
      resource_type: asset.resource_type,
    });
  } catch {
    throw new CloudinaryMediaError(404);
  }
  if (
    resource.public_id !== asset.cloudinary_public_id
    || resource.resource_type !== asset.resource_type
    || typeof resource.secure_url !== "string"
    || !resource.secure_url.startsWith("https://")
  ) {
    throw new CloudinaryMediaError(404);
  }

  const saved = await cloudinaryMediaModel.markReady(asset.id, resource.secure_url);
  if (!saved?.secure_url) throw new CloudinaryMediaError(409);
  return { asset_id: saved.id, url: saved.secure_url };
}

export async function destroyAttachedAssets(input: {
  room_id: string;
  owner_type: cloudinaryMediaModel.CloudinaryMediaOwnerType;
  owner_record_id: string;
}) {
  const assets = await cloudinaryMediaModel.listAttachedAssets(input);
  if (!assets.length) {
    throw new CloudinaryMediaError(409, "Media ownership could not be verified");
  }
  configureCloudinary();

  const destroyed = await Promise.all(assets.map((asset) => cloudinary.uploader.destroy(
    asset.cloudinary_public_id,
    { resource_type: asset.resource_type, invalidate: true }
  )));
  if (destroyed.some((result) => !["ok", "not found"].includes(result.result))) {
    throw new CloudinaryMediaError(502, "Media storage did not confirm deletion");
  }
  await cloudinaryMediaModel.markDeleted(assets.map((asset) => asset.id));
}

export async function destroyDetachedOwnedAsset(assetId: string, userId: string) {
  const asset = await cloudinaryMediaModel.getAsset(assetId);
  if (
    !asset
    || asset.uploaded_by_user_id !== userId
    || asset.status !== "ready"
    || asset.owner_type !== null
    || asset.owner_record_id !== null
  ) {
    throw new CloudinaryMediaError(404);
  }
  configureCloudinary();
  const destroyed = await cloudinary.uploader.destroy(asset.cloudinary_public_id, {
    resource_type: asset.resource_type,
    invalidate: true,
  });
  if (!["ok", "not found"].includes(destroyed.result)) {
    throw new CloudinaryMediaError(502, "Media storage did not confirm deletion");
  }
  await cloudinaryMediaModel.markDeleted([asset.id]);
}

export interface MemoryDeletionAsset {
  asset_id: string | null;
  url: string;
  public_id: string | null;
  resource_type: cloudinaryMediaModel.CloudinaryMediaAsset["resource_type"] | null;
  verified: boolean;
}

export async function destroyMemoryAssets(assets: MemoryDeletionAsset[]) {
  const targets = new Map<string, NonNullable<MemoryDeletionAsset["resource_type"]>>();
  for (const asset of assets) {
    const url = new URL(asset.url);
    if (asset.asset_id === null && asset.public_id === null && url.hostname !== "res.cloudinary.com") continue;
    configureCloudinary();
    if (asset.asset_id !== null) {
      if (!asset.verified || !asset.public_id || !asset.resource_type) {
        throw new CloudinaryMediaError(409, "Não foi possível verificar o vínculo da imagem.");
      }
      targets.set(asset.public_id, asset.resource_type);
      continue;
    }
    const match = url.pathname.match(/^\/([^/]+)\/image\/upload\/v\d+\/(.+)\.[a-z0-9]+$/i);
    if (
      url.hostname !== "res.cloudinary.com" || !match || match[1] !== cloudinary.config().cloud_name
      || !asset.public_id || decodeURIComponent(match[2]) !== asset.public_id
    ) {
      throw new CloudinaryMediaError(409, "Não foi possível verificar a imagem antiga no Cloudinary.");
    }
    targets.set(asset.public_id, "image");
  }

  const results = await Promise.allSettled([...targets].map(async ([publicId, resourceType]) => {
    const response = await cloudinary.uploader.destroy(publicId, { resource_type: resourceType, invalidate: true });
    return response.result === "ok" || response.result === "not found";
  }));
  if (results.some((result) => result.status === "rejected" || !result.value)) {
    throw new CloudinaryMediaError(502, "O Cloudinary não confirmou a exclusão. Tente novamente.");
  }
}
