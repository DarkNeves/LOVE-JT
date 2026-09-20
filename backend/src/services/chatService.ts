import * as chatModel from '../models/chatModel';
import { safeErrorMetadata } from '../utils/safeLog';

export async function fetchMessages({
  room_id,
  pageParam = 0,
}: {
  room_id: string;
  pageParam?: number;
}) {
  try {
    const prevMessage = await chatModel.fetchMessages({ room_id, pageParam });
    return prevMessage;
  } catch (error) {
    console.error('chat_messages_fetch_failed', safeErrorMetadata(error));
    throw error;
  }
}

export async function getMessageById(message_id: string) {
  try {
    const message = await chatModel.getMessageById(message_id);
    return message;
  } catch (error) {
    console.error('chat_message_fetch_failed', safeErrorMetadata(error));
    throw error;
  }
}

export async function sendMessage(input: {
  message_id: string;
  room_id: string;
  content?: string | null;
  sender_id: string;
  sender_photo_url?: string;
  created_at: string;
  media_paths?: string[];
  is_sent: boolean;
  is_read?: boolean;
  is_edited?: boolean;
  reaction?: string;
}) {
  try {
    const newMessage = await chatModel.sendMessage(input);
    return newMessage;
  } catch (error) {
    console.error('chat_message_create_failed', safeErrorMetadata(error));
    throw error;
  }
}

export async function editMessage(input: { message_id: string; newInput: string }) {
  try {
    const newMessage = await chatModel.editMessage(input);
    return newMessage;
  } catch (error) {
    console.error('chat_message_update_failed', safeErrorMetadata(error));
    throw error;
  }
}

export async function deleteMessage(message_id: string) {
  try {
    return await chatModel.deleteMessage(message_id);
  } catch (error) {
    console.error('chat_message_delete_failed', safeErrorMetadata(error));
    throw error;
  }
}
