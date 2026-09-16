import * as roomModel from "../models/roomModel";

//ROLE: This file is responsible for the business logic of the user service.

export async function registerRoom(input: any) {
  //Receive “raw” data from the controller and pass it to the model
  return roomModel.createRoom({
    room_id: input.room_id,
    user_1: input.user_1,
  });
}

export async function joinRoom(input: { room_id: string; user_id: string }) {
  return roomModel.joinRoom(input);
}

export async function checkRoom(input: any) {
  return roomModel.checkRoom({
    room_id: input.room_id,
  });
}

export async function deleteRoom(input: any) {
  return roomModel.deleteRoom({
    room_id: input.room_id,
    user_id: input.user_id,
  });
}

export async function fetchRoom(user_id: string) {
  return roomModel.fetchRoom(user_id);
}

export async function fetchRoomByUserId(input: any) {
  return roomModel.fetchRoomByUserId(input);
}
export async function updateRoom(room_id: string, user_id: string) {
  return roomModel.updateRoomForLeaving(room_id, user_id);
}

export async function getRoomById(room_id: string) {
  return roomModel.getRoomById(room_id);
}

export async function updateRelationshipStartDate(
  room_id: string,
  user_id: string,
  relationship_start_date: string
) {
  const room = await roomModel.getRoomById(room_id);
  if (room.user_1 !== user_id && room.user_2 !== user_id) {
    throw new Error("User is not a member of this room");
  }
  return roomModel.updateRelationshipStartDate(
    room_id,
    relationship_start_date
  );
}

export async function updatePlaybackState(
  room_id: string,
  playback_state: any
) {
  return roomModel.updatePlaybackState(room_id, playback_state);
}

export async function getPlaybackState(room_id: string) {
  return roomModel.getPlaybackState(room_id);
}
