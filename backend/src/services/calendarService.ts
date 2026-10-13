import * as calendarModel from "../models/calendarModel";
import * as roomModel from "../models/roomModel";
import type {
  EventRecurrence,
  EventScope,
  EventStatus,
} from "../domain/calendarEvent";
import { deriveOpaqueBusyIntervals } from "../domain/coupleAvailabilityOccupancy";
import { publishAvailabilityInvalidation } from "./availabilityInvalidation";

async function getRoomForMember(roomId: string, userId: string) {
  const room = await roomModel.getRoomById(roomId);
  if (room.user_1 !== userId && room.user_2 !== userId) {
    throw new Error("User is not a member of this room");
  }
  return room;
}

export async function checkRefreshToken(input: any) {
  return calendarModel.checkRefreshToken({
    user_id: input.user_id,
  });
}

export async function updateRefreshToken(input: any) {
  return calendarModel.updateToken({
    user_id: input.user_id,
    refresh_token: input.refresh_token,
  });
}

export interface CreateCalendarEventInput {
  room_id: string;
  author_user_id: string;
  title: string;
  start_time: string;
  start_timezone: string;
  end_time: string | null;
  end_timezone: string | null;
  all_day: boolean;
  scope: EventScope;
  category_id: string;
  status: EventStatus;
  recurrence: EventRecurrence | null;
}

export async function createEvent(input: CreateCalendarEventInput) {
  const room = await getRoomForMember(input.room_id, input.author_user_id);
  const event = await calendarModel.createEvent({
    room_id: input.room_id,
    user_1: room.user_1 ?? null,
    user_2: room.user_2 ?? null,
    owner_user_id: input.scope === "personal" ? input.author_user_id : null,
    scope: input.scope,
    start_time: input.start_time,
    start_timezone: input.start_timezone,
    end_time: input.end_time,
    end_timezone: input.end_timezone,
    all_day: input.all_day,
    category_id: input.category_id,
    status: input.status,
    recurrence: input.recurrence,
    title: input.title,
  });
  publishAvailabilityInvalidation(input.room_id);
  return event;
}

export interface UpdateCalendarEventInput {
  event_id: string;
  room_id: string;
  requester_user_id: string;
  updates: calendarModel.UpdateEventRow;
}

export async function updateEvent(input: UpdateCalendarEventInput) {
  await getRoomForMember(input.room_id, input.requester_user_id);
  const existing = await calendarModel.getEvent(input.event_id, input.room_id);
  if (!existing) return null;
  if (existing.monthly_goal_id) {
    throw new Error("User is not authorized to edit a goal completion event");
  }
  if (existing.scope === "personal" && existing.owner_user_id !== input.requester_user_id) {
    throw new Error("User is not authorized to edit this event");
  }

  const updates = { ...input.updates };
  if (updates.scope !== undefined) {
    updates.owner_user_id = updates.scope === "personal" ? input.requester_user_id : null;
  }
  if (updates.end_time === null) {
    updates.end_timezone = null;
  } else if (updates.end_time !== undefined && updates.end_timezone === undefined) {
    updates.end_timezone = updates.start_timezone ?? existing.end_timezone ?? existing.start_timezone;
  }
  const nextStart = updates.start_time ?? existing.start_time;
  const nextEnd = updates.end_time === undefined ? existing.end_time : updates.end_time;
  const nextEndTimezone = updates.end_timezone === undefined
    ? existing.end_timezone
    : updates.end_timezone;
  if (nextEnd && new Date(nextEnd).getTime() <= new Date(nextStart).getTime()) {
    throw new Error("Event end must be after its start");
  }
  if (nextEnd && !nextEndTimezone) {
    throw new Error("Event end timezone is required when an end is set");
  }

  const event = await calendarModel.updateEvent(input.event_id, input.room_id, updates);
  if (event) publishAvailabilityInvalidation(input.room_id);
  return event;
}

export interface FetchUpcomingEventsInput {
  room_id: string;
  requester_user_id: string;
  from: string;
  to?: string;
  limit: number;
  include_recurring_sources?: boolean;
}

export async function fetchUpcomingEvents(input: FetchUpcomingEventsInput) {
  await getRoomForMember(input.room_id, input.requester_user_id);
  return calendarModel.getUpcomingEvents(
    input.room_id,
    input.from,
    input.to,
    input.limit,
    input.include_recurring_sources
  );
}

export interface FetchSharedAvailabilityInput {
  room_id: string;
  requester_user_id: string;
  range_start: string;
  range_end: string;
}

export async function fetchSharedAvailability(input: FetchSharedAvailabilityInput) {
  // The authenticated/RLS-bound membership check must happen before service-role access.
  await getRoomForMember(input.room_id, input.requester_user_id);
  const events = await calendarModel.getAvailabilityBlockingEvents(
    input.room_id,
    input.range_start,
    input.range_end
  );
  return deriveOpaqueBusyIntervals(
    events,
    new Date(input.range_start),
    new Date(input.range_end)
  );
}

export async function authorizeAvailabilityStream(roomId: string, requesterUserId: string) {
  await getRoomForMember(roomId, requesterUserId);
}

export async function deleteEvent(input: {
  event_id: string;
  room_id: string;
  requester_user_id: string;
}) {
  await getRoomForMember(input.room_id, input.requester_user_id);
  const existing = await calendarModel.getEvent(input.event_id, input.room_id);
  if (existing?.monthly_goal_id) {
    throw new Error("User is not authorized to delete a goal completion event");
  }
  const deleted = await calendarModel.deleteEvent(input.event_id, input.room_id);
  if (deleted) publishAvailabilityInvalidation(input.room_id);
  return deleted;
}
