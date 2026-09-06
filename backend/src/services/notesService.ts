import * as notesModel from "../models/notesModel";
import * as roomModel from "../models/roomModel";
import { notifyPartnerOfSharedNoteUpdate } from "./pushNotificationsService";

async function assertRoomMember(roomId: string, userId: string) {
  const room = await roomModel.getRoomById(roomId);
  if (room.user_1 !== userId && room.user_2 !== userId) {
    throw new Error("User is not a member of this room");
  }
}

export async function fetchNote(input: {
  room_id: string;
  requester_user_id: string;
}) {
  await assertRoomMember(input.room_id, input.requester_user_id);
  return notesModel.getNote(input.room_id);
}

export async function saveNote(input: {
  room_id: string;
  author_user_id: string;
  title: string;
  description: string | null;
}) {
  await assertRoomMember(input.room_id, input.author_user_id);
  const savedNote = await notesModel.upsertNote(input);

  // Persistence is authoritative: a push failure must never roll back or reject the saved note.
  try {
    await notifyPartnerOfSharedNoteUpdate(savedNote);
  } catch (error) {
    console.error("Failed to notify the partner about a shared-note update", error);
  }

  return savedNote;
}
