import type { NextFunction, Response } from "express";

import type { AuthenticatedRequest } from "../middleware/auth";
import * as profileService from "../services/profileService";
import * as roomService from "../services/roomService";

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

async function canViewProfile(authenticatedUserId: string, targetUserId: string) {
  if (authenticatedUserId === targetUserId) return true;
  const room = await roomService.fetchRoom(authenticatedUserId);
  return Boolean(room && [room.user_1, room.user_2].includes(targetUserId));
}

export async function getProfile(
  req: AuthenticatedRequest<{ userId: string }>,
  res: Response,
  next: NextFunction,
) {
  try {
    const targetUserId = req.params.userId;
    const authenticatedUserId = req.user?.id;
    if (!authenticatedUserId || !targetUserId || !(await canViewProfile(authenticatedUserId, targetUserId))) {
      res.status(403).json({ error: "You can only view your own profile or your partner profile" });
      return;
    }
    const profile = await profileService.getProfile(targetUserId);
    if (!profile) {
      res.status(404).json({ error: "Profile not found" });
      return;
    }
    res.status(200).json({ data: profile });
  } catch (error) {
    next(error);
  }
}

export async function setProfileImage(
  req: AuthenticatedRequest<{ userId: string; kind: string }, unknown, { media_asset_id?: unknown }>,
  res: Response,
  next: NextFunction,
) {
  try {
    const authenticatedUserId = req.user?.id;
    const kind = req.params.kind;
    const mediaAssetId = typeof req.body.media_asset_id === "string" ? req.body.media_asset_id.trim() : "";
    if (
      !authenticatedUserId
      || req.params.userId !== authenticatedUserId
      || (kind !== "avatar" && kind !== "cover")
      || !uuidPattern.test(mediaAssetId)
    ) {
      res.status(400).json({ error: "Invalid profile media request" });
      return;
    }
    const user = await profileService.setProfileImage(authenticatedUserId, kind, mediaAssetId);
    res.status(200).json({ data: user });
  } catch (error) {
    next(error);
  }
}

export async function removeProfileImage(
  req: AuthenticatedRequest<{ userId: string; kind: string }>,
  res: Response,
  next: NextFunction,
) {
  try {
    const authenticatedUserId = req.user?.id;
    const kind = req.params.kind;
    if (!authenticatedUserId || req.params.userId !== authenticatedUserId || (kind !== "avatar" && kind !== "cover")) {
      res.status(403).json({ error: "You can only update your own profile" });
      return;
    }
    const user = await profileService.removeProfileImage(authenticatedUserId, kind);
    res.status(200).json({ data: user });
  } catch (error) {
    next(error);
  }
}

export async function addGalleryMedia(
  req: AuthenticatedRequest<{ userId: string }, unknown, { media_asset_id?: unknown }>,
  res: Response,
  next: NextFunction,
) {
  try {
    const authenticatedUserId = req.user?.id;
    const mediaAssetId = typeof req.body.media_asset_id === "string" ? req.body.media_asset_id.trim() : "";
    if (!authenticatedUserId || req.params.userId !== authenticatedUserId || !uuidPattern.test(mediaAssetId)) {
      res.status(400).json({ error: "Invalid profile media request" });
      return;
    }
    res.status(201).json({ data: await profileService.addGalleryMedia(mediaAssetId) });
  } catch (error) {
    next(error);
  }
}

export async function removeGalleryMedia(
  req: AuthenticatedRequest<{ userId: string; mediaId: string }>,
  res: Response,
  next: NextFunction,
) {
  try {
    const authenticatedUserId = req.user?.id;
    if (
      !authenticatedUserId
      || req.params.userId !== authenticatedUserId
      || !uuidPattern.test(req.params.mediaId)
    ) {
      res.status(403).json({ error: "You can only update your own profile" });
      return;
    }
    await profileService.removeGalleryMedia(authenticatedUserId, req.params.mediaId);
    res.status(204).send();
  } catch (error) {
    next(error);
  }
}
