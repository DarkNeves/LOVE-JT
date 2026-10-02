import { NextFunction, Request, Response } from "express";

import type { AuthenticatedRequest } from "../middleware/auth";
import type { NewPostMedia } from "../models/postsModel";
import * as postsService from "../services/postsService";

const memoryAspectRatios = ["1:1", "3:4", "4:3", "9:16", "16:9"] as const;
const memoryLayouts = ["single", "split", "stacked", "feature", "hero-pair", "balanced", "grid", "mosaic"] as const;
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function layoutMatchesPhotoCount(layout: typeof memoryLayouts[number], count: number) {
  if (count === 1) return layout === "single";
  if (count === 2) return ["split", "stacked", "feature"].includes(layout);
  if (count === 3) return ["hero-pair", "balanced"].includes(layout);
  if (count === 4) return layout === "grid";
  if (count === 5) return ["mosaic", "feature", "hero-pair", "balanced", "stacked", "grid"].includes(layout);
  return count > 5 && ["mosaic", "grid"].includes(layout);
}

function isValidDateOnly(value: string) {
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function isRequestRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export async function fetchPosts(
  req: Request<
    {},
    {},
    {},
    { roomId?: string; userId?: string; limit?: string; from?: string; to?: string; postId?: string }
  >,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const roomId = req.query.roomId?.trim();
    const userId = (req as AuthenticatedRequest).user?.id;
    const requestedLimit = Number(req.query.limit ?? 40);
    const { from, to, postId } = req.query;
    if (
      ((from !== undefined || to !== undefined) && (
        typeof from !== "string" || typeof to !== "string"
        || !isValidDateOnly(from) || !isValidDateOnly(to) || from > to
        || new Date(to).getTime() - new Date(from).getTime() > 62 * 86_400_000
      ))
      || (postId !== undefined && (typeof postId !== "string" || !uuidPattern.test(postId)))
    ) {
      res.status(400).json({ error: "Provide a valid memory ID or date range of at most 62 days" });
      return;
    }

    if (!roomId || !userId) {
      res
        .status(400)
        .json({ error: "Missing required roomId or userId parameter" });
      return;
    }

    const limit = Number.isFinite(requestedLimit)
      ? Math.min(Math.max(Math.floor(requestedLimit), 1), 100)
      : 40;
    const posts = await postsService.fetchPosts({
      room_id: roomId,
      requester_user_id: userId,
      limit,
      from,
      to,
      postId,
    });

    res.status(200).json({ data: posts });
  } catch (error) {
    next(error);
  }
}

export async function fetchProfileFeed(
  req: Request<
    {},
    {},
    {},
    { roomId?: string; authorUserId?: string; anchorPostId?: string; limit?: string; offset?: string }
  >,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const roomId = req.query.roomId?.trim() ?? "";
    const authorUserId = req.query.authorUserId?.trim() ?? "";
    const anchorPostId = req.query.anchorPostId?.trim() || undefined;
    const requesterUserId = (req as AuthenticatedRequest).user?.id ?? "";
    const requestedLimit = Number(req.query.limit ?? 12);
    const requestedOffset = Number(req.query.offset ?? 0);

    if (!roomId || !requesterUserId || !uuidPattern.test(authorUserId)
      || (anchorPostId && !uuidPattern.test(anchorPostId))) {
      res.status(400).json({ error: "Invalid profile feed request" });
      return;
    }

    const page = await postsService.fetchProfileFeed({
      room_id: roomId,
      requester_user_id: requesterUserId,
      author_user_id: authorUserId,
      anchor_post_id: anchorPostId,
      limit: Number.isFinite(requestedLimit)
        ? Math.min(Math.max(Math.floor(requestedLimit), 4), 20)
        : 12,
      offset: Number.isFinite(requestedOffset)
        ? Math.min(Math.max(Math.floor(requestedOffset), 0), 10_000)
        : 0,
    });
    res.status(200).json({ data: page });
  } catch (error) {
    if (error instanceof postsService.PostDeleteError) {
      res.status(error.status).json({ error: error.message });
      return;
    }
    next(error);
  }
}

export async function createPost(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const roomId =
      typeof req.body.room_id === "string" ? req.body.room_id.trim() : "";
    const authorUserId = (req as AuthenticatedRequest).user?.id ?? "";
    const caption =
      typeof req.body.caption === "string" ? req.body.caption.trim() : "";
    const mediaAssetId =
      typeof req.body.media_asset_id === "string" ? req.body.media_asset_id.trim() : "";
    const displayAspectRatio =
      typeof req.body.display_aspect_ratio === "string" ? req.body.display_aspect_ratio.trim() : "";
    const framePositionX = Number(req.body.frame_position_x);
    const framePositionY = Number(req.body.frame_position_y);
    const frameZoom = Number(req.body.frame_zoom);
    const momentDate = typeof req.body.moment_date === "string" ? req.body.moment_date.trim() : "";
    const memoryLayout = typeof req.body.memory_layout === "string" ? req.body.memory_layout.trim() : "";
    const rawCardColor = req.body.card_color;
    const cardColor = typeof rawCardColor === "string" ? rawCardColor.trim().toUpperCase() : null;
    const additionalMedia: NewPostMedia[] = Array.isArray(req.body.additional_media)
      ? req.body.additional_media.map((item: unknown): NewPostMedia => {
        const input = isRequestRecord(item) ? item : {};
        return {
          media_asset_id: typeof input.media_asset_id === "string" ? input.media_asset_id.trim() : "",
          display_order: Number(input.display_order),
          frame_position_x: Number(input.frame_position_x),
          frame_position_y: Number(input.frame_position_y),
          frame_zoom: Number(input.frame_zoom),
        };
      })
      : [];
    const validAdditionalMedia = additionalMedia.every((item: NewPostMedia, index: number) =>
      uuidPattern.test(item.media_asset_id)
      && item.display_order === index + 1
      && Number.isFinite(item.frame_position_x) && item.frame_position_x >= 0 && item.frame_position_x <= 100
      && Number.isFinite(item.frame_position_y) && item.frame_position_y >= 0 && item.frame_position_y <= 100
      && Number.isFinite(item.frame_zoom) && item.frame_zoom >= 1 && item.frame_zoom <= 3
    );
    const photoCount = additionalMedia.length + 1;

    if (
      !roomId ||
      !authorUserId ||
      !caption ||
      !uuidPattern.test(mediaAssetId) ||
      !memoryAspectRatios.includes(displayAspectRatio as typeof memoryAspectRatios[number]) ||
      !Number.isFinite(framePositionX) || framePositionX < 0 || framePositionX > 100 ||
      !Number.isFinite(framePositionY) || framePositionY < 0 || framePositionY > 100 ||
      !Number.isFinite(frameZoom) || frameZoom < 1 || frameZoom > 3 ||
      !isValidDateOnly(momentDate) ||
      !memoryLayouts.includes(memoryLayout as typeof memoryLayouts[number]) ||
      (rawCardColor != null && (!cardColor || !/^#[0-9A-F]{6}$/.test(cardColor))) ||
      photoCount > 10 ||
      !validAdditionalMedia ||
      !layoutMatchesPhotoCount(memoryLayout as typeof memoryLayouts[number], photoCount)
    ) {
      res
        .status(400)
        .json({
          error: "Valid memory content, display framing, and moment date are required",
        });
      return;
    }

    if (caption.length > 2000) {
      res
        .status(400)
        .json({ error: "Caption must be 2,000 characters or fewer" });
      return;
    }

    const post = await postsService.createPost({
      room_id: roomId,
      author_user_id: authorUserId,
      caption,
      media_asset_id: mediaAssetId,
      display_aspect_ratio: displayAspectRatio as typeof memoryAspectRatios[number],
      frame_position_x: Math.round(framePositionX),
      frame_position_y: Math.round(framePositionY),
      frame_zoom: Math.round(frameZoom * 100) / 100,
      moment_date: momentDate,
      memory_layout: memoryLayout as typeof memoryLayouts[number],
      ...(cardColor && { card_color: cardColor }),
      additional_media: additionalMedia.map((item: NewPostMedia): NewPostMedia => ({
        ...item,
        frame_position_x: Math.round(item.frame_position_x),
        frame_position_y: Math.round(item.frame_position_y),
        frame_zoom: Math.round(item.frame_zoom * 100) / 100,
      })),
    });

    res.status(201).json({ data: post });
  } catch (error) {
    if (error instanceof postsService.PostMediaError) {
      res.status(error.status).json({ error: error.message });
      return;
    }
    next(error);
  }
}

export async function updatePostInteraction(
  req: Request<{ postId: string }>,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const postId = req.params.postId?.trim();
    const userId = (req as AuthenticatedRequest).user?.id ?? "";
    const { liked, favorited } = req.body;

    if (!postId || !userId || typeof liked !== "boolean" || typeof favorited !== "boolean") {
      res.status(400).json({ error: "A post, user, liked, and favorited state are required" });
      return;
    }

    const interaction = await postsService.updatePostInteraction({
      post_id: postId,
      user_id: userId,
      liked,
      favorited,
    });
    res.status(200).json({ data: interaction });
  } catch (error) {
    next(error);
  }
}

export async function requestPostDeletion(
  req: Request<{ postId: string }>,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const currentUserId = (req as AuthenticatedRequest).user?.id;
    const postId = req.params.postId?.trim();
    if (!currentUserId) {
      res.status(401).json({ error: "Authentication is required" });
      return;
    }
    if (!postId) {
      res.status(400).json({ error: "A post ID is required" });
      return;
    }
    const request = await postsService.requestPostDeletion(postId, currentUserId);
    res.status(201).json({ data: request });
  } catch (error) {
    if (error instanceof postsService.PostDeleteError) {
      res.status(error.status).json({ error: error.message });
      return;
    }
    next(error);
  }
}

export async function respondToPostDeletion(
  req: Request<{ requestId: string }>,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const currentUserId = (req as AuthenticatedRequest).user?.id;
    const requestId = req.params.requestId?.trim();
    const decision = req.body.decision;
    if (!currentUserId) {
      res.status(401).json({ error: "Authentication is required" });
      return;
    }
    if (!requestId || !["approve", "reject"].includes(decision)) {
      res.status(400).json({ error: "A request ID and valid decision are required" });
      return;
    }
    const result = await postsService.respondToPostDeletion(
      requestId,
      currentUserId,
      decision as "approve" | "reject"
    );
    res.status(200).json({ data: result });
  } catch (error) {
    if (error instanceof postsService.PostDeleteError) {
      res.status(error.status).json({ error: error.message });
      return;
    }
    next(error);
  }
}
