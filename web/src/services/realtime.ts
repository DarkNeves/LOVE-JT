import type { RealtimeChannel } from '@supabase/supabase-js';

import type { CouplePostDeleteRequest, Room } from '../types/domain';
import { supabase } from './supabase';

interface RoomSubscriptionOptions {
  name: string;
  roomId: string;
  posts?: boolean;
  postDeletes?: boolean;
  deleteRequests?: boolean;
  notes?: boolean;
  events?: boolean;
  monthlyGoals?: boolean;
  room?: boolean;
  onPostsChanged?: (change: RoomChangeEvent) => void;
  onPostDeleted?: (postId: string) => void;
  onDeleteRequestChanged?: (request: CouplePostDeleteRequest) => void;
  onNotesChanged?: (change: RoomChangeEvent) => void;
  onEventsChanged?: (change: RoomChangeEvent) => void;
  onMonthlyGoalsChanged?: (change: RoomChangeEvent) => void;
  onRoomChanged?: (room: Room) => void;
  onUnavailable?: () => void;
}

export interface RoomChangeEvent {
  eventType: 'INSERT' | 'UPDATE' | 'DELETE';
  occurredAt: number;
}

export function subscribeToRoomChanges(options: RoomSubscriptionOptions) {
  const client = supabase;

  let channel: RealtimeChannel = client.channel(`${options.name}-${options.roomId}`);
  if (options.posts) {
    channel = channel.on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'couple_posts', filter: `room_id=eq.${options.roomId}` },
      (payload) => options.onPostsChanged?.({ eventType: payload.eventType, occurredAt: Date.now() })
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
      (payload) => options.onNotesChanged?.({ eventType: payload.eventType, occurredAt: Date.now() })
    );
  }
  if (options.events) {
    channel = channel.on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'events', filter: `room_id=eq.${options.roomId}` },
      (payload) => options.onEventsChanged?.({ eventType: payload.eventType, occurredAt: Date.now() })
    );
  }
  if (options.monthlyGoals) {
    channel = channel.on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'couple_monthly_goals', filter: `room_id=eq.${options.roomId}` },
      (payload) => options.onMonthlyGoalsChanged?.({ eventType: payload.eventType, occurredAt: Date.now() })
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
