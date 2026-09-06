import { createClient, type RealtimeChannel, type SupabaseClient } from '@supabase/supabase-js';

import { env } from '../config/env';
import type { CouplePostDeleteRequest, Room } from '../types/domain';

let realtimeClient: SupabaseClient | null | undefined;

export function getRealtimeClient() {
  if (realtimeClient !== undefined) return realtimeClient;
  if (!env.supabaseUrl || !env.supabaseAnonKey) {
    realtimeClient = null;
    return realtimeClient;
  }
  realtimeClient = createClient(env.supabaseUrl, env.supabaseAnonKey, {
    realtime: { params: { eventsPerSecond: 10 } },
    db: { schema: 'public' },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
  });
  return realtimeClient;
}

interface RoomSubscriptionOptions {
  name: string;
  roomId: string;
  posts?: boolean;
  postDeletes?: boolean;
  deleteRequests?: boolean;
  notes?: boolean;
  events?: boolean;
  room?: boolean;
  onPostsChanged?: () => void;
  onPostDeleted?: (postId: string) => void;
  onDeleteRequestChanged?: (request: CouplePostDeleteRequest) => void;
  onNotesChanged?: () => void;
  onEventsChanged?: () => void;
  onRoomChanged?: (room: Room) => void;
  onUnavailable?: () => void;
}

export function subscribeToRoomChanges(options: RoomSubscriptionOptions) {
  const client = getRealtimeClient();
  if (!client) return () => undefined;

  let channel: RealtimeChannel = client.channel(`${options.name}-${options.roomId}`);
  if (options.posts) {
    channel = channel.on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'couple_posts', filter: `room_id=eq.${options.roomId}` },
      () => options.onPostsChanged?.()
    );
  }
  if (options.postDeletes) {
    channel = channel.on(
      'postgres_changes',
      { event: 'DELETE', schema: 'public', table: 'couple_posts' },
      (payload) => {
        const postId = (payload.old as { id?: string }).id;
        if (postId) options.onPostDeleted?.(postId);
      }
    );
  }
  if (options.deleteRequests) {
    channel = channel.on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'couple_post_delete_requests', filter: `room_id=eq.${options.roomId}` },
      (payload) => {
        const request = payload.new as unknown as CouplePostDeleteRequest;
        if (request?.id) options.onDeleteRequestChanged?.(request);
      }
    );
  }
  if (options.notes) {
    channel = channel.on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'couple_notes', filter: `room_id=eq.${options.roomId}` },
      () => options.onNotesChanged?.()
    );
  }
  if (options.events) {
    channel = channel.on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'events', filter: `room_id=eq.${options.roomId}` },
      () => options.onEventsChanged?.()
    );
  }
  if (options.room) {
    channel = channel.on(
      'postgres_changes',
      { event: 'UPDATE', schema: 'public', table: 'room', filter: `room_id=eq.${options.roomId}` },
      (payload) => options.onRoomChanged?.(payload.new as unknown as Room)
    );
  }

  channel.subscribe((status) => {
    if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') options.onUnavailable?.();
  });

  return () => {
    void client.removeChannel(channel);
  };
}
