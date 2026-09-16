import { NextFunction, Request, Response } from "express";

import * as notesService from "../services/notesService";
import type { AuthenticatedRequest } from "../middleware/auth";

interface SaveNoteBody {
  message?: string;
  title?: string;
  description?: string | null;
  card_background_color?: string | null;
  card_text_color?: "white" | "black" | null;
}

export async function fetchNote(
  req: Request<{ roomId: string }, {}, {}, { userId?: string }>,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const roomId = req.params.roomId?.trim();
    const userId = (req as AuthenticatedRequest).user?.id;

    if (!roomId || !userId) {
      res
        .status(400)
        .json({ error: "Missing required roomId or userId parameter" });
      return;
    }

    const note = await notesService.fetchNote({
      room_id: roomId,
      requester_user_id: userId,
    });
    res.status(200).json({ data: note });
  } catch (error) {
    next(error);
  }
}

export async function saveNote(
  req: AuthenticatedRequest<{ roomId: string }, unknown, SaveNoteBody>,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const roomId = req.params.roomId?.trim();
    const authorUserId = req.user?.id ?? "";
    const userAccessToken = req.accessToken ?? "";
    const legacyMessage =
      typeof req.body.message === "string" ? req.body.message.trim() : "";
    const requestedTitle =
      typeof req.body.title === "string" ? req.body.title.trim() : "";
    const title = requestedTitle || (legacyMessage ? "Recado para nós" : "");
    const description =
      typeof req.body.description === "string"
        ? req.body.description.trim() || null
        : legacyMessage || null;
    const hasBackgroundColor = Object.prototype.hasOwnProperty.call(req.body, "card_background_color");
    const requestedBackgroundColor = hasBackgroundColor
      ? req.body.card_background_color
      : undefined;
    const cardBackgroundColor = typeof requestedBackgroundColor === "string"
      ? requestedBackgroundColor.trim().toUpperCase()
      : requestedBackgroundColor === null ? null : undefined;
    const hasTextColor = Object.prototype.hasOwnProperty.call(req.body, "card_text_color");
    const requestedTextColor = hasTextColor ? req.body.card_text_color : undefined;
    const cardTextColor = requestedTextColor === "white" || requestedTextColor === "black"
      ? requestedTextColor
      : requestedTextColor === null ? null : undefined;

    if (!roomId || !authorUserId || !userAccessToken || !title) {
      res
        .status(400)
        .json({ error: "A room, author, and title are required" });
      return;
    }

    if (title.length > 120 || (description?.length ?? 0) > 500) {
      res
        .status(400)
        .json({ error: "Title must be 120 characters or fewer and description 500 characters or fewer" });
      return;
    }

    if (
      (hasBackgroundColor
        && requestedBackgroundColor !== null
        && typeof requestedBackgroundColor !== "string")
      || (cardBackgroundColor !== undefined
        && cardBackgroundColor !== null
        && !/^#[0-9A-F]{6}$/.test(cardBackgroundColor))
      || (hasTextColor && requestedTextColor !== null && cardTextColor === undefined)
    ) {
      res.status(400).json({ error: "Invalid note card colors" });
      return;
    }

    const note = await notesService.saveNote({
      room_id: roomId,
      author_user_id: authorUserId,
      user_access_token: userAccessToken,
      title,
      description,
      card_background_color: cardBackgroundColor,
      card_text_color: cardTextColor,
    });
    res.status(200).json({ data: note });
  } catch (error) {
    next(error);
  }
}
