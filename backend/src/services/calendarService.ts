import * as calendarModel from "../models/calendarModel";
import * as roomModel from "../models/roomModel";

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

export async function fetchRefreshToken(input: any) {
  return calendarModel.fetchRefreshToken({
    user_id: input.user_id,
  });
}

export async function createEvent(input: any) {
  const room = await getRoomForMember(input.room_id, input.author_user_id);
  return calendarModel.createEvent({
    room_id: input.room_id,
    user_1: room.user_1,
    user_2: room.user_2,
    start: { dateTime: input.start_time, timeZone: input.start_timezone },
    end: { dateTime: input.end_time, timeZone: input.end_timezone },
    title: input.title,
  });
}

export async function fetchUpcomingEvents(input: {
  room_id: string;
  requester_user_id: string;
  from: string;
  limit: number;
}) {
  await getRoomForMember(input.room_id, input.requester_user_id);
  return calendarModel.getUpcomingEvents(
    input.room_id,
    input.from,
    input.limit
  );
}

export async function deleteEvent(input: {
  event_id: string;
  room_id: string;
  requester_user_id: string;
}) {
  await getRoomForMember(input.room_id, input.requester_user_id);
  return calendarModel.deleteEvent(input.event_id, input.room_id);
}
