import { NextFunction, Response } from "express";

import type { AuthenticatedRequest } from "../middleware/auth";
import * as monthlyGoalsService from "../services/monthlyGoalsService";

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function identity(req: AuthenticatedRequest<{ roomId: string }>) {
  return { roomId: req.params.roomId?.trim(), userId: req.user?.id };
}

export async function getCurrent(req: AuthenticatedRequest<{ roomId: string }>, res: Response, next: NextFunction) {
  try {
    const { roomId, userId } = identity(req);
    if (!roomId || !userId) { res.status(400).json({ error: "Room is required" }); return; }
    res.status(200).json({ data: await monthlyGoalsService.fetchCurrent(roomId, userId) });
  } catch (error) { next(error); }
}

export async function getHistory(req: AuthenticatedRequest<{ roomId: string }>, res: Response, next: NextFunction) {
  try {
    const { roomId, userId } = identity(req);
    if (!roomId || !userId) { res.status(400).json({ error: "Room is required" }); return; }
    res.status(200).json({ data: await monthlyGoalsService.fetchHistory(roomId, userId) });
  } catch (error) { next(error); }
}

export async function saveOptions(req: AuthenticatedRequest<{ roomId: string }>, res: Response, next: NextFunction) {
  try {
    const { roomId, userId } = identity(req);
    const body = req.body as { options?: unknown };
    const options = Array.isArray(body.options) ? body.options : null;
    if (!roomId || !userId || !options || options.some((value: unknown) => typeof value !== "string")) {
      res.status(400).json({ error: "Provide a valid option list" }); return;
    }
    res.status(200).json({ data: await monthlyGoalsService.saveOptions(roomId, userId, options) });
  } catch (error) { next(error); }
}

export async function spin(req: AuthenticatedRequest<{ roomId: string }>, res: Response, next: NextFunction) {
  try {
    const { roomId, userId } = identity(req);
    if (!roomId || !userId) { res.status(400).json({ error: "Room is required" }); return; }
    res.status(200).json({ data: await monthlyGoalsService.spin(roomId, userId) });
  } catch (error) { next(error); }
}

export async function complete(req: AuthenticatedRequest<{ roomId: string }>, res: Response, next: NextFunction) {
  try {
    const { roomId, userId } = identity(req);
    const body = req.body as { completion_date?: unknown; caption?: unknown; photos?: unknown };
    const completionDate = typeof body.completion_date === "string" ? body.completion_date : "";
    const caption = typeof body.caption === "string" ? body.caption.trim() || null : null;
    const photos = Array.isArray(body.photos)
      ? body.photos.map((photo: unknown) => {
        const input = typeof photo === "object" && photo !== null ? photo as Record<string, unknown> : {};
        return { media_asset_id: typeof input.media_asset_id === "string" ? input.media_asset_id.trim() : "" };
      })
      : null;
    if (
      !roomId
      || !userId
      || !/^\d{4}-\d{2}-\d{2}$/.test(completionDate)
      || !photos?.length
      || photos.length > 10
      || photos.some((photo) => !uuidPattern.test(photo.media_asset_id))
      || (caption?.length ?? 0) > 500
    ) {
      res.status(400).json({ error: "Completion date and at least one photo are required" }); return;
    }
    res.status(200).json({ data: await monthlyGoalsService.complete({
      room_id: roomId,
      user_id: userId,
      completion_date: completionDate,
      caption,
      photos,
    }) });
  } catch (error) {
    if (error instanceof monthlyGoalsService.MonthlyGoalPhotoUpdateError) {
      res.status(error.status).json({ error: error.message });
      return;
    }
    next(error);
  }
}

export async function updatePhotos(req: AuthenticatedRequest<{ roomId: string; goalId: string }>, res: Response, next: NextFunction) {
  try {
    const roomId = req.params.roomId?.trim();
    const goalId = req.params.goalId?.trim();
    const userId = req.user?.id;
    const body = req.body as { photos?: unknown };
    const photos = Array.isArray(body.photos)
      ? body.photos.map((photo: unknown) => {
        const input = typeof photo === "object" && photo !== null ? photo as Record<string, unknown> : {};
        const id = typeof input.id === "string" ? input.id.trim() : undefined;
        const mediaAssetId = typeof input.media_asset_id === "string" ? input.media_asset_id.trim() : undefined;
        return { ...(id && { id }), ...(mediaAssetId && { media_asset_id: mediaAssetId }) };
      })
      : null;
    const validPhotos = photos?.every((photo) => {
      const hasExistingId = typeof photo.id === "string";
      const hasAssetId = typeof photo.media_asset_id === "string";
      return hasExistingId !== hasAssetId
        && uuidPattern.test((photo.id ?? photo.media_asset_id)!);
    });
    if (!roomId || !uuidPattern.test(goalId) || !userId || !photos || !validPhotos) {
      res.status(400).json({ error: "Meta e fotos são obrigatórias" });
      return;
    }
    res.status(200).json({ data: await monthlyGoalsService.updatePhotos({
      room_id: roomId,
      goal_id: goalId,
      user_id: userId,
      photos,
    }) });
  } catch (error) {
    if (error instanceof monthlyGoalsService.MonthlyGoalPhotoUpdateError) {
      res.status(error.status).json({ error: error.message });
      return;
    }
    next(error);
  }
}

export async function remove(req: AuthenticatedRequest<{ roomId: string; goalId?: string }>, res: Response, next: NextFunction) {
  try {
    const roomId = req.params.roomId?.trim();
    const goalId = req.params.goalId?.trim();
    const userId = req.user?.id;
    const { confirmed, request_id: requestId } =
      (req.body ?? {}) as { confirmed?: unknown; request_id?: unknown };
    if (!roomId || !userId || (goalId !== undefined && !uuidPattern.test(goalId))
      || confirmed !== true || typeof requestId !== "string" || !uuidPattern.test(requestId)) {
      res.status(400).json({ error: "Confirme a exclusão das metas." });
      return;
    }
    res.status(200).json({ data: await monthlyGoalsService.deleteGoals(roomId, goalId ?? null, userId, requestId) });
  } catch (error) {
    if (error instanceof monthlyGoalsService.MonthlyGoalDeleteError) {
      res.status(error.status).json({ error: error.message });
      return;
    }
    next(error);
  }
}

export async function updateInteraction(req: AuthenticatedRequest<{ roomId: string; goalId: string }>, res: Response, next: NextFunction) {
  try {
    const roomId = req.params.roomId?.trim();
    const goalId = req.params.goalId?.trim();
    const userId = req.user?.id;
    const { liked, favorited } = req.body as { liked?: unknown; favorited?: unknown };
    if (!roomId || !goalId || !userId || typeof liked !== "boolean" || typeof favorited !== "boolean") {
      res.status(400).json({ error: "Meta, curtida e favorito são obrigatórios" });
      return;
    }
    res.status(200).json({ data: await monthlyGoalsService.updateInteraction({
      room_id: roomId,
      goal_id: goalId,
      user_id: userId,
      liked,
      favorited,
    }) });
  } catch (error) { next(error); }
}
