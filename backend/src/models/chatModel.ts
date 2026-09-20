import supabase from '../../utils/supabase';
import { safeErrorMetadata } from '../utils/safeLog';

// Fetch all preceding messages before opening the chatroom
export async function fetchMessages({
  room_id,
  pageParam = 0,
}: {
  room_id: string;
  pageParam?: number;
}) {
  const limit = 10; // Max 10 messages per page
  const from = pageParam * limit;
  const to = from + limit - 1;

  if (!room_id) return;

  const { data, error } = await supabase
    .from('chat')
    .select()
    .eq('room_id', room_id)
    .order('created_at', { ascending: false })
    .range(from, to);

  if (error) {
    console.error('chat_messages_fetch_failed', safeErrorMetadata(error));
    throw error;
  }

  return data; // Reverse the ordering of the message, from latest
}

// Retrieve specific messages
export async function getMessageById(message_id: string) {
  if (!message_id) return;

  const { data, error } = await supabase
    .from('chat')
    .select()
    .eq('message_id', message_id)
    .single();

  if (error) {
    console.error('chat_message_fetch_failed', safeErrorMetadata(error));
    throw error;
  }
  return data;
}

export async function sendMessage(attrs: {
  message_id: string;
  room_id: string;
  content?: string | null;
  sender_id: string;
  created_at: string;
  media_paths?: string[];
  is_sent: boolean;
  is_read?: boolean;
  is_edited?: boolean;
  reaction?: string;
}) {
  if (!attrs.room_id || (!attrs.content && !attrs.media_paths)) return;
  const { data, error } = await supabase.from('chat').insert([attrs]).select().single(); // Expect 1 row

  if (error) {
    console.error('chat_message_create_failed', safeErrorMetadata(error));
    throw error;
  }
  console.log('chat_message_created', {
    messageId: data.message_id,
    userId: data.sender_id,
    roomId: data.room_id,
  });
  return data;
}

export async function editMessage(attrs: { message_id: string; newInput: string }) {
  if (!attrs.message_id || !attrs.newInput) return;
  const message = await getMessageById(attrs.message_id);
  if (!message || message === attrs.newInput) return;

  const { data, error } = await supabase
    .from('chat')
    .update({ content: attrs.newInput })
    .eq('message_id', attrs.message_id)
    .select()
    .single(); // Only change 1 message at a time

  if (error) {
    console.error('chat_message_update_failed', safeErrorMetadata(error));
    throw error;
  }

  console.log('chat_message_updated', {
    messageId: data.message_id,
    userId: data.sender_id,
    roomId: data.room_id,
  });
  return data;
}

export async function deleteMessage(message_id: string) {
  const { data, error } = await supabase
    .from('chat')
    .delete()
    .eq('message_id', message_id)
    .select('message_id')
    .maybeSingle();

  if (error) {
    console.error('chat_message_delete_failed', safeErrorMetadata(error));
    throw error;
  }

  if (!data) return null;
  console.log('chat_message_deleted', { messageId: message_id });
  return data;
}
