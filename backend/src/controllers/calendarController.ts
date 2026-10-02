import * as calendarService from "../services/calendarService";
import type { FetchUpcomingEventsInput } from "../services/calendarService";
import type { AuthenticatedRequest } from "../middleware/auth";
import type { Response } from "express";
import { safeErrorMetadata } from "../utils/safeLog";
import {
  DEFAULT_EVENT_CATEGORY_ID,
  DEFAULT_EVENT_SCOPE,
  DEFAULT_EVENT_STATUS,
  isEventScope,
  isEventStatus,
  isValidCategoryId,
  isValidEventRecurrence,
  isValidTimeZone,
  normalizeEventRecurrence,
} from "../domain/calendarEvent";
import type { UpdateEventRow } from "../models/calendarModel";
import { subscribeToAvailabilityInvalidation } from "../services/availabilityInvalidation";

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
    const includeRecurringSources = req.query.includeRecurringSources === "true";
    const requestedFrom =
      typeof req.query.from === "string"
        ? new Date(req.query.from)
        : new Date();
    const requestedTo =
      typeof req.query.to === "string"
        ? new Date(req.query.to)
        : null;

    if (!roomId || !userId) {
      return res
        .status(400)
        .json({ error: "Missing required roomId or userId parameter" });
    }

    if (
      Number.isNaN(requestedFrom.getTime())
      || (requestedTo !== null && (
        Number.isNaN(requestedTo.getTime())
        || requestedTo.getTime() <= requestedFrom.getTime()
      ))
    ) {
      return res.status(400).json({ error: "Invalid event period" });
    }

    const maxLimit = requestedTo === null ? 100 : 500;
    const limit = Number.isFinite(requestedLimit)
      ? Math.min(Math.max(Math.floor(requestedLimit), 1), maxLimit)
      : 40;
    const fetchInput: FetchUpcomingEventsInput = {
      room_id: roomId,
      requester_user_id: userId,
      from: requestedFrom.toISOString(),
      to: requestedTo?.toISOString(),
      limit,
      include_recurring_sources: includeRecurringSources,
    };
    const events = await calendarService.fetchUpcomingEvents(fetchInput);

    return res.status(200).json({ data: events });
  } catch (error) {
    console.error("calendar_events_fetch_failed", safeErrorMetadata(error));
    return res.status(500).json({ error: "Unable to fetch upcoming events" });
  }
}

const MAX_SHARED_AVAILABILITY_RANGE_MS = 48 * 60 * 60 * 1000;
const MAX_SHARED_AVAILABILITY_PAST_MS = 36 * 60 * 60 * 1000;
const MAX_SHARED_AVAILABILITY_FUTURE_MS = 72 * 60 * 60 * 1000;

export async function fetchSharedAvailability(req: any, res: any) {
  try {
    const roomId = typeof req.query.roomId === "string" ? req.query.roomId.trim() : "";
    const requesterUserId = (req as AuthenticatedRequest).user?.id ?? "";
    const timezone = typeof req.query.timezone === "string" ? req.query.timezone.trim() : "";
    const rangeStart = new Date(typeof req.query.start === "string" ? req.query.start : "");
    const rangeEnd = new Date(typeof req.query.end === "string" ? req.query.end : "");
    const duration = rangeEnd.getTime() - rangeStart.getTime();
    const now = Date.now();

    if (!requesterUserId) {
      return res.status(401).json({ error: "Authentication is required" });
    }
    if (
      !roomId
      || roomId.length > 200
      || !isValidTimeZone(timezone)
      || Number.isNaN(rangeStart.getTime())
      || Number.isNaN(rangeEnd.getTime())
      || duration <= 0
      || duration > MAX_SHARED_AVAILABILITY_RANGE_MS
      || rangeStart.getTime() < now - MAX_SHARED_AVAILABILITY_PAST_MS
      || rangeEnd.getTime() > now + MAX_SHARED_AVAILABILITY_FUTURE_MS
    ) {
      return res.status(400).json({ error: "A valid bounded availability range is required" });
    }

    const intervals = await calendarService.fetchSharedAvailability({
      room_id: roomId,
      requester_user_id: requesterUserId,
      range_start: rangeStart.toISOString(),
      range_end: rangeEnd.toISOString(),
    });
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("Vary", "Authorization");
    return res.status(200).json({ data: { intervals } });
  } catch (error) {
    console.error("calendar_availability_fetch_failed", safeErrorMetadata(error));
    if (error instanceof Error && /not a member/i.test(error.message)) {
      return res.status(403).json({ error: "User is not authorized for this room" });
    }
    return res.status(500).json({ error: "Unable to fetch shared availability" });
  }
}

export async function streamAvailabilityInvalidation(req: any, res: any) {
  const roomId = typeof req.query.roomId === "string" ? req.query.roomId.trim() : "";
  const requesterUserId = (req as AuthenticatedRequest).user?.id ?? "";
  if (!requesterUserId) {
    return res.status(401).json({ error: "Authentication is required" });
  }
  if (!roomId || roomId.length > 200) {
    return res.status(400).json({ error: "A valid room is required" });
  }

  try {
    await calendarService.authorizeAvailabilityStream(roomId, requesterUserId);
  } catch (error) {
    console.error("calendar_availability_stream_denied", safeErrorMetadata(error));
    return res.status(403).json({ error: "User is not authorized for this room" });
  }

  res.status(200);
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "private, no-store, no-transform");
  res.setHeader("Vary", "Authorization");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  res.flushHeaders?.();
  res.write(": connected\n\n");

  const unsubscribe = subscribeToAvailabilityInvalidation(roomId, () => {
    res.write("event: agenda:availability-changed\ndata: {}\n\n");
  });
  const heartbeat = setInterval(() => res.write(": keep-alive\n\n"), 25_000);
  const maximumLifetime = setTimeout(() => res.end(), 5 * 60_000);
  let cleanedUp = false;
  const cleanup = () => {
    if (cleanedUp) return;
    cleanedUp = true;
    clearInterval(heartbeat);
    clearTimeout(maximumLifetime);
    unsubscribe();
  };
  req.once("close", cleanup);
  res.once("close", cleanup);
  return undefined;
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
    console.error("calendar_token_check_failed", safeErrorMetadata(err));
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

export async function createEvent(req: any, res: any) {
  try {
    const roomId =
      typeof req.body.room_id === "string" ? req.body.room_id.trim() : "";
    const authorUserId = (req as AuthenticatedRequest).user?.id ?? "";
    const title =
      typeof req.body.title === "string" ? req.body.title.trim() : "";
    const start = new Date(req.body.start_time);
    const hasEnd = req.body.end_time !== undefined && req.body.end_time !== null && req.body.end_time !== "";
    const end = hasEnd ? new Date(req.body.end_time) : null;
    const startTimezone = req.body.start_timezone;
    const endTimezone = hasEnd ? (req.body.end_timezone ?? startTimezone) : null;
    const allDay = req.body.all_day ?? false;
    const scope = req.body.scope ?? DEFAULT_EVENT_SCOPE;
    const categoryId = req.body.category_id ?? DEFAULT_EVENT_CATEGORY_ID;
    const status = req.body.status ?? DEFAULT_EVENT_STATUS;
    const recurrenceInput = req.body.recurrence ?? null;

    if (
      !roomId ||
      !authorUserId ||
      !title ||
      title.length > 120 ||
      Number.isNaN(start.getTime()) ||
      (end !== null && (Number.isNaN(end.getTime()) || end.getTime() <= start.getTime())) ||
      !isValidTimeZone(startTimezone) ||
      (end !== null && !isValidTimeZone(endTimezone)) ||
      typeof allDay !== "boolean" ||
      !isEventScope(scope) ||
      !isValidCategoryId(categoryId) ||
      !isEventStatus(status) ||
      (recurrenceInput !== null && !isValidEventRecurrence(recurrenceInput))
    ) {
      return res
        .status(400)
        .json({
          error: "Valid room, title, time, and event metadata are required",
        });
    }

    const response = await calendarService.createEvent({
      room_id: roomId,
      author_user_id: authorUserId,
      start_time: start.toISOString(),
      start_timezone: startTimezone,
      end_time: end?.toISOString() ?? null,
      end_timezone: endTimezone,
      all_day: allDay,
      scope,
      category_id: categoryId,
      status,
      recurrence: normalizeEventRecurrence(recurrenceInput),
      title,
    });

    if (!response) {
      return res.status(400).json({ error: "error creating event" });
    }
    res.status(201).json({ data: response });
  } catch (error) {
    console.error("calendar_event_create_failed", safeErrorMetadata(error));
    return res.status(400).json({ error: "Unable to create event" });
  }
}

export async function updateCalendarEvent(
  req: AuthenticatedRequest<DeleteEventParams, unknown, Record<string, unknown>>,
  res: Response
): Promise<void> {
  try {
    const eventId = typeof req.params.eventId === "string" ? req.params.eventId.trim() : "";
    const roomId = typeof req.body.room_id === "string" ? req.body.room_id.trim() : "";
    const requesterUserId = req.user?.id ?? "";
    if (!requesterUserId) {
      res.status(401).json({ error: "Authentication is required" });
      return;
    }
    if (!eventId || !roomId) {
      res.status(400).json({ error: "A valid event and room are required" });
      return;
    }

    const updates: UpdateEventRow = {};
    const has = (key: string) => Object.prototype.hasOwnProperty.call(req.body, key);
    if (has("title")) {
      const title = typeof req.body.title === "string" ? req.body.title.trim() : "";
      if (!title || title.length > 120) {
        res.status(400).json({ error: "Event title must be between 1 and 120 characters" });
        return;
      }
      updates.title = title;
    }
    if (has("start_time")) {
      const start = new Date(String(req.body.start_time ?? ""));
      if (Number.isNaN(start.getTime())) {
        res.status(400).json({ error: "Invalid event start" });
        return;
      }
      updates.start_time = start.toISOString();
    }
    if (has("start_timezone")) {
      if (!isValidTimeZone(req.body.start_timezone)) {
        res.status(400).json({ error: "Invalid start timezone" });
        return;
      }
      updates.start_timezone = req.body.start_timezone;
    }
    if (has("end_time")) {
      if (req.body.end_time === null || req.body.end_time === "") {
        updates.end_time = null;
        updates.end_timezone = null;
      } else {
        const end = new Date(String(req.body.end_time));
        if (Number.isNaN(end.getTime())) {
          res.status(400).json({ error: "Invalid event end" });
          return;
        }
        updates.end_time = end.toISOString();
      }
    }
    if (has("end_timezone") && updates.end_time !== null) {
      if (!isValidTimeZone(req.body.end_timezone)) {
        res.status(400).json({ error: "Invalid end timezone" });
        return;
      }
      updates.end_timezone = req.body.end_timezone;
    }
    if (has("all_day")) {
      if (typeof req.body.all_day !== "boolean") {
        res.status(400).json({ error: "Invalid all-day value" });
        return;
      }
      updates.all_day = req.body.all_day;
    }
    if (has("scope")) {
      if (!isEventScope(req.body.scope)) {
        res.status(400).json({ error: "Invalid event scope" });
        return;
      }
      updates.scope = req.body.scope;
    }
    if (has("category_id")) {
      if (!isValidCategoryId(req.body.category_id)) {
        res.status(400).json({ error: "Invalid event category" });
        return;
      }
      updates.category_id = req.body.category_id;
    }
    if (has("status")) {
      if (!isEventStatus(req.body.status)) {
        res.status(400).json({ error: "Invalid event status" });
        return;
      }
      updates.status = req.body.status;
    }
    if (has("recurrence")) {
      if (req.body.recurrence !== null && !isValidEventRecurrence(req.body.recurrence)) {
        res.status(400).json({ error: "Invalid event recurrence" });
        return;
      }
      updates.recurrence = normalizeEventRecurrence(req.body.recurrence);
    }

    if (Object.keys(updates).length === 0) {
      res.status(400).json({ error: "No event fields were provided for update" });
      return;
    }

    const updated = await calendarService.updateEvent({
      event_id: eventId,
      room_id: roomId,
      requester_user_id: requesterUserId,
      updates,
    });
    if (!updated) {
      res.status(404).json({ error: "Event not found" });
      return;
    }
    res.status(200).json({ data: updated });
  } catch (error) {
    console.error("calendar_event_update_failed", safeErrorMetadata(error));
    if (error instanceof Error && /not a member|not authorized/i.test(error.message)) {
      res.status(403).json({ error: "User is not authorized to edit this event" });
      return;
    }
    if (error instanceof Error && /event end/i.test(error.message)) {
      res.status(400).json({ error: error.message });
      return;
    }
    res.status(500).json({ error: "Unable to update event" });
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
    console.error("calendar_event_delete_failed", safeErrorMetadata(error));
    if (error instanceof Error && error.message === "User is not a member of this room") {
      res.status(403).json({ error: "User is not authorized to delete this event" });
      return;
    }
    res.status(500).json({ error: "Unable to delete event" });
  }
}
