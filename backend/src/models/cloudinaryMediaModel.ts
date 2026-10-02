import { getServiceRoleSupabaseClient } from "../../utils/supabase";

export type CloudinaryMediaOwnerType =
  | "post"
  | "monthly_goal"
  | "profile_avatar"
  | "profile_cover"
  | "profile_gallery";
export type CloudinaryMediaStatus = "pending" | "ready" | "attached" | "deleted";

export interface CloudinaryMediaAsset {
  id: string;
  room_id: string;
  uploaded_by_user_id: string;
  cloudinary_public_id: string;
  resource_type: "image" | "video" | "raw";
  secure_url: string | null;
  status: CloudinaryMediaStatus;
  owner_type: CloudinaryMediaOwnerType | null;
  owner_record_id: string | null;
}

const fields = "id, room_id, uploaded_by_user_id, cloudinary_public_id, resource_type, secure_url, status, owner_type, owner_record_id";

export async function createPendingAsset(input: {
  id: string;
  room_id: string;
  uploaded_by_user_id: string;
  cloudinary_public_id: string;
  resource_type: CloudinaryMediaAsset["resource_type"];
}): Promise<CloudinaryMediaAsset> {
  const { data, error } = await getServiceRoleSupabaseClient()
    .from("cloudinary_media_assets")
    .insert(input)
    .select(fields)
    .single();
  if (error) throw error;
  return data as CloudinaryMediaAsset;
}

export async function getAsset(assetId: string): Promise<CloudinaryMediaAsset | null> {
  const { data, error } = await getServiceRoleSupabaseClient()
    .from("cloudinary_media_assets")
    .select(fields)
    .eq("id", assetId)
    .maybeSingle();
  if (error) throw error;
  return data as CloudinaryMediaAsset | null;
}

export async function markReady(assetId: string, secureUrl: string): Promise<CloudinaryMediaAsset | null> {
  const { data, error } = await getServiceRoleSupabaseClient()
    .from("cloudinary_media_assets")
    .update({ secure_url: secureUrl, status: "ready", ready_at: new Date().toISOString() })
    .eq("id", assetId)
    .eq("status", "pending")
    .is("owner_record_id", null)
    .select(fields)
    .maybeSingle();
  if (error) throw error;
  return data as CloudinaryMediaAsset | null;
}

export async function listAttachedAssets(input: {
  room_id: string;
  owner_type: CloudinaryMediaOwnerType;
  owner_record_id: string;
}): Promise<CloudinaryMediaAsset[]> {
  const { data, error } = await getServiceRoleSupabaseClient()
    .from("cloudinary_media_assets")
    .select(fields)
    .eq("room_id", input.room_id)
    .eq("owner_type", input.owner_type)
    .eq("owner_record_id", input.owner_record_id)
    .eq("status", "attached");
  if (error) throw error;
  return (data ?? []) as CloudinaryMediaAsset[];
}

export async function markDeleted(assetIds: string[]): Promise<void> {
  if (!assetIds.length) return;
  const { error } = await getServiceRoleSupabaseClient()
    .from("cloudinary_media_assets")
    .update({ status: "deleted", deleted_at: new Date().toISOString() })
    .in("id", assetIds)
    .in("status", ["attached", "ready"]);
  if (error) throw error;
}
