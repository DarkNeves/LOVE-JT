import * as notesModel from "../models/notesModel";
import * as roomModel from "../models/roomModel";
import { notifyPartnerOfSharedNoteUpdate } from "./pushNotificationsService";
import { safeErrorMetadata } from "../utils/safeLog";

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
  user_access_token: string;
  title: string;
  description: string | null;
  card_background_color?: string | null;
  card_text_color?: "white" | "black" | null;
}) {
  await assertRoomMember(input.room_id, input.author_user_id);
  const savedNote = await notesModel.upsertNote({
    room_id: input.room_id,
    author_user_id: input.author_user_id,
    title: input.title,
    description: input.description,
    card_background_color: input.card_background_color,
    card_text_color: input.card_text_color,
  });

  // Persistence is authoritative: a push failure must never roll back or reject the saved note.
  try {
    await notifyPartnerOfSharedNoteUpdate(savedNote, input.user_access_token);
  } catch (error) {
    console.error("shared_note_notification_failed", safeErrorMetadata(error));
  }

  return savedNote;
}
