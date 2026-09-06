import { NextFunction, Request, Response } from "express";

import type { AuthenticatedRequest } from "../middleware/auth";
import * as postsService from "../services/postsService";

export async function fetchPosts(
  req: Request<
    {},
    {},
    {},
    { roomId?: string; userId?: string; limit?: string }
  >,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const roomId = req.query.roomId?.trim();
    const userId = req.query.userId?.trim();
    const requestedLimit = Number(req.query.limit ?? 40);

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
    });

    res.status(200).json({ data: posts });
  } catch (error) {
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
    const authorUserId =
      typeof req.body.author_user_id === "string"
        ? req.body.author_user_id.trim()
        : "";
    const caption =
      typeof req.body.caption === "string" ? req.body.caption.trim() : "";
    const mediaUrl =
      typeof req.body.media_url === "string" ? req.body.media_url.trim() : "";
    const cloudinaryPublicId =
      typeof req.body.cloudinary_public_id === "string" ? req.body.cloudinary_public_id.trim() : "";

    if (
      !roomId ||
      !authorUserId ||
      !caption ||
      !/^https:\/\//i.test(mediaUrl)
    ) {
      res
        .status(400)
        .json({
          error: "A room, author, caption, and uploaded photo are required",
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
      media_url: mediaUrl,
      ...(cloudinaryPublicId && { cloudinary_public_id: cloudinaryPublicId }),
    });

    res.status(201).json({ data: post });
  } catch (error) {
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
    const userId = typeof req.body.user_id === "string" ? req.body.user_id.trim() : "";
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
