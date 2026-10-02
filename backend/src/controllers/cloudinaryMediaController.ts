import type { NextFunction, Response } from "express";

import type { AuthenticatedRequest } from "../middleware/auth";
import * as cloudinaryMediaService from "../services/cloudinaryMediaService";

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function respondWithMediaError(error: unknown, res: Response, next: NextFunction) {
  if (error instanceof cloudinaryMediaService.CloudinaryMediaError) {
    res.status(error.status).json({ error: error.message });
    return;
  }
  next(error);
}

export async function createUploadSignature(
  req: AuthenticatedRequest<{}, unknown, { room_id?: unknown }>,
  res: Response,
  next: NextFunction,
) {
  try {
    const roomId = typeof req.body.room_id === "string" ? req.body.room_id.trim() : "";
    const userId = req.user?.id ?? "";
    if (!roomId || roomId.length > 128 || !userId) {
      res.status(400).json({ error: "Invalid media upload request" });
      return;
    }
    res.status(201).json({ data: await cloudinaryMediaService.createUploadSignature(roomId, userId) });
  } catch (error) {
    respondWithMediaError(error, res, next);
  }
}

export async function completeUpload(
  req: AuthenticatedRequest<{ assetId: string }>,
  res: Response,
  next: NextFunction,
) {
  try {
    const assetId = req.params.assetId?.trim();
    const userId = req.user?.id ?? "";
    if (!assetId || !uuidPattern.test(assetId) || !userId) {
      res.status(400).json({ error: "Invalid media resource" });
      return;
    }
    res.status(200).json({ data: await cloudinaryMediaService.completeUpload(assetId, userId) });
  } catch (error) {
    respondWithMediaError(error, res, next);
  }
}

export async function discardUpload(
  req: AuthenticatedRequest<{ assetId: string }>,
  res: Response,
  next: NextFunction,
) {
  try {
    const assetId = req.params.assetId?.trim();
    const userId = req.user?.id ?? "";
    if (!assetId || !uuidPattern.test(assetId) || !userId) {
      res.status(400).json({ error: "Invalid media resource" });
      return;
    }
    await cloudinaryMediaService.destroyDetachedOwnedAsset(assetId, userId);
    res.status(204).send();
  } catch (error) {
    respondWithMediaError(error, res, next);
  }
}
