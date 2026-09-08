import * as calendarService from "../services/calendarService";
import type { AuthenticatedRequest } from "../middleware/auth";
import type { Response } from "express";

interface DeleteEventParams {
  eventId: string;
}

interface DeleteEventBody {
  room_id?: string;
}

export async function fetchUpcomingEvents(req: any, res: any) {
  try {
    const roomId =
      typeof req.query.roomId === "string" ? req.query.roomId.trim() : "";
    const userId = (req as AuthenticatedRequest).user?.id ?? "";
    const requestedLimit = Number(req.query.limit ?? 3);
    const requestedFrom =
      typeof req.query.from === "string"
        ? new Date(req.query.from)
        : new Date();

    if (!roomId || !userId) {
      return res
        .status(400)
        .json({ error: "Missing required roomId or userId parameter" });
    }

    if (Number.isNaN(requestedFrom.getTime())) {
      return res.status(400).json({ error: "Invalid from parameter" });
    }

    const limit = Number.isFinite(requestedLimit)
      ? Math.min(Math.max(Math.floor(requestedLimit), 1), 100)
      : 40;
    const events = await calendarService.fetchUpcomingEvents({
      room_id: roomId,
      requester_user_id: userId,
      from: requestedFrom.toISOString(),
      limit,
    });

    return res.status(200).json({ data: events });
  } catch (error) {
    console.error("Error fetching upcoming events:", error);
    return res.status(500).json({ error: "Unable to fetch upcoming events" });
  }
}

export async function checkRefreshToken(req: any, res: any) {
  try {
    const user_id = req.user?.id;
    if (!user_id) {
      return res.status(400).json({ error: "Missing required field: user_id" });
    }

    const hasToken = await calendarService.checkRefreshToken({ user_id });

    return res.status(200).json({ hasToken });
  } catch (err) {
    console.error("Error in checkRefreshToken:", err);
    return res.status(500).json({ error: "Internal server error" });
  }
}

export async function updateRefreshToken(req: any, res: any) {
  try {
    const user_id = req.user?.id;
    if (!user_id || !req.body.refresh_token) {
      return res
        .status(400)
        .json({ error: "missing required fields to update refresh token" });
    }
    const response = await calendarService.updateRefreshToken({ ...req.body, user_id });
    if (!response) {
      return res
        .status(400)
        .json({ error: "(in) error while updating refresh token" });
    }
    res.status(200).json({ data: response });
  } catch (error) {
    return res
      .status(400)
      .json({ error: "(out) error while updating refresh token" });
  }
}

export async function fetchRefreshToken(req: any, res: any) {
  try {
    const user_id = req.user?.id;
    const response = await calendarService.fetchRefreshToken({ user_id });
    if (!response) {
      return res.status(400).json({ error: "error fetching refresh token" });
    }
    res.status(200).json({ data: response });
  } catch (error) {
    return res.status(400).json({ error: "error fetching refresh token" });
  }
}

export async function createEvent(req: any, res: any) {
  try {
    const roomId =
      typeof req.body.room_id === "string" ? req.body.room_id.trim() : "";
    const authorUserId = (req as AuthenticatedRequest).user?.id ?? "";
    const title =
      typeof req.body.title === "string" ? req.body.title.trim() : "";
    const start = new Date(req.body.start_time);
    const end = new Date(req.body.end_time);

    if (
      !roomId ||
      !authorUserId ||
      !title ||
      Number.isNaN(start.getTime()) ||
      Number.isNaN(end.getTime()) ||
      end <= start
    ) {
      return res
        .status(400)
        .json({
          error: "A valid room, author, title, start, and end are required",
        });
    }

    const response = await calendarService.createEvent({
      room_id: roomId,
      author_user_id: authorUserId,
      start_time: start.toISOString(),
      start_timezone: req.body.start_timezone,
      end_time: end.toISOString(),
      end_timezone: req.body.end_timezone,
      title,
    });

    if (!response) {
      return res.status(400).json({ error: "error creating event" });
    }
    res.status(201).json({ data: response });
  } catch (error) {
    console.error("Error creating event:", error);
    return res.status(400).json({ error: "Unable to create event" });
  }
}

export async function deleteCalendarEvent(
  req: AuthenticatedRequest<DeleteEventParams, unknown, DeleteEventBody>,
  res: Response
): Promise<void> {
  try {
    const eventId = typeof req.params.eventId === "string" ? req.params.eventId.trim() : "";
    const roomId = typeof req.body?.room_id === "string" ? req.body.room_id.trim() : "";
    const requesterUserId = req.user?.id ?? "";

    if (!requesterUserId) {
      res.status(401).json({ error: "Authentication is required" });
      return;
    }
    if (!eventId || !roomId) {
      res.status(400).json({ error: "A valid event and room are required" });
      return;
    }

    const deleted = await calendarService.deleteEvent({
      event_id: eventId,
      room_id: roomId,
      requester_user_id: requesterUserId,
    });
    if (!deleted) {
      res.status(404).json({ error: "Event not found" });
      return;
    }
    res.status(204).send();
  } catch (error) {
    console.error("Error deleting event:", error);
    if (error instanceof Error && error.message === "User is not a member of this room") {
      res.status(403).json({ error: "User is not authorized to delete this event" });
      return;
    }
    res.status(500).json({ error: "Unable to delete event" });
  }
}
