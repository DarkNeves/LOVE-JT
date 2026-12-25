import { Server, Socket } from 'socket.io';
import type { SupabaseClient } from '@supabase/supabase-js';
import { hasPrivateProjectAccess, projectClosed } from './domain/projectAccess';
import * as chatService from './services/chatService';
import {
  createAuthenticatedSupabaseClient,
  runWithSupabaseClient,
  supabaseAuth
} from '../utils/supabase';
import { safeErrorMetadata } from './utils/safeLog';

const MAX_ROOM_ID_LENGTH = 128;
const MAX_MESSAGE_ID_LENGTH = 128;
const MAX_MESSAGE_LENGTH = 10_000;
const MAX_MEDIA_ITEMS = 10;
const MAX_MEDIA_PATH_LENGTH = 2_048;
const MAX_REACTION_LENGTH = 64;

interface AuthenticatedSocket extends Socket {
  data: {
    userId?: string;
    supabase?: SupabaseClient;
  };
}

type UnknownRecord = Record<string, unknown>;

interface AuthorizedMessage {
  message_id: string;
  room_id: string;
  sender_id: string;
  content?: string | null;
  [key: string]: unknown;
}

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function boundedString(value: unknown, maxLength: number): string | null {
  if (typeof value !== 'string' || value.length > maxLength) return null;
  const normalized = value.trim();
  return normalized || null;
}

function roomIdFromPayload(payload: unknown): string | null {
  if (typeof payload === 'string') return boundedString(payload, MAX_ROOM_ID_LENGTH);
  if (!isRecord(payload)) return null;
  return boundedString(payload.room_id ?? payload.roomId, MAX_ROOM_ID_LENGTH);
}

function emitRoomAccessError(socket: AuthenticatedSocket) {
  socket.emit('error', { message: 'Unable to access chat room' });
}

async function isAuthorizedRoomMember(
  socket: AuthenticatedSocket,
  roomId: string,
): Promise<boolean> {
  const userId = socket.data.userId;
  const client = socket.data.supabase;
  if (!userId || !client) return false;

  const { data, error } = await client
    .from('room')
    .select('room_id, user_1, user_2')
    .eq('room_id', roomId)
    .maybeSingle();

  if (error || !data) return false;
  return data.user_1 === userId || data.user_2 === userId;
}

async function authorizeRoom(
  socket: AuthenticatedSocket,
  payload: unknown,
): Promise<string | null> {
  const roomId = roomIdFromPayload(payload);
  if (!roomId) {
    emitRoomAccessError(socket);
    return null;
  }

  try {
    if (await isAuthorizedRoomMember(socket, roomId)) return roomId;
  } catch {
    // Use the same controlled response for unavailable, unknown, or unauthorized rooms.
  }

  emitRoomAccessError(socket);
  return null;
}

async function getAuthorizedOwnedMessage(
  socket: AuthenticatedSocket,
  messageId: string,
): Promise<AuthorizedMessage | null> {
  const userId = socket.data.userId;
  if (!userId || !socket.data.supabase) return null;

  try {
    const message = await runWithSupabaseClient(
      socket.data.supabase,
      () => chatService.getMessageById(messageId),
    ) as AuthorizedMessage | undefined;

    const roomId = boundedString(message?.room_id, MAX_ROOM_ID_LENGTH);
    if (
      !message
      || !roomId
      || message.sender_id !== userId
      || !(await isAuthorizedRoomMember(socket, roomId))
    ) {
      return null;
    }

    return { ...message, room_id: roomId };
  } catch {
    return null;
  }
}

export default function socketHandler(io: Server) {
  console.log('socket_handler_initialized');

  io.use(async (socket, next) => {
    const token = typeof socket.handshake.auth?.accessToken === 'string'
      ? socket.handshake.auth.accessToken.trim()
      : '';
    if (!token) return next(new Error('Autenticação necessária.'));

    try {
      const { data, error } = await supabaseAuth.auth.getUser(token);
      if (error || !data.user) return next(new Error('Sessão inválida ou expirada.'));
      if (!await hasPrivateProjectAccess(data.user.id)) return next(new Error(projectClosed.error));

      const authenticatedSocket = socket as AuthenticatedSocket;
      authenticatedSocket.data.userId = data.user.id;
      authenticatedSocket.data.supabase = createAuthenticatedSupabaseClient(token);
      next();
    } catch (error) {
      console.error('socket_authentication_failed', safeErrorMetadata(error));
      next(new Error('Não foi possível validar a sessão.'));
    }
  });

  io.on('connection', (socket: AuthenticatedSocket) => {
    console.log('socket_connected', { socketId: socket.id });

    const user_socket_id = socket.data.userId!;
    console.log('socket_authenticated', {
      socketId: socket.id,
      userId: user_socket_id,
    });

    // Online
    socket.on('user-online', async (payload: unknown) => {
      const roomId = await authorizeRoom(socket, payload);
      if (!roomId) return;

      console.log('socket_presence_online', {
        userId: user_socket_id,
        roomId,
      });

      // Tell the *other* user in the room that this user is online
      socket.to(roomId).emit('partner-online', { userId: user_socket_id });
    });

    // Join chat room
    socket.on('join-chat', async (payload: unknown) => {
      const roomId = await authorizeRoom(socket, payload);
      if (!roomId) return;

      await socket.join(roomId);
      console.log('socket_room_joined', {
        socketId: socket.id,
        userId: user_socket_id,
        roomId,
      });

      // Notify others in the room that user joined
      socket.to(roomId).emit('user-joined', {
        userId: user_socket_id,
        roomId,
        timestamp: new Date().toISOString(),
      });

      // Confirm to the user that they joined successfully
      socket.emit('joined-room', {
        roomId,
        timestamp: new Date().toISOString(),
      });
    });

    // Handle sending messages
    socket.on('send-message', async (payload: unknown) => {
      try {
        if (!isRecord(payload)) {
          socket.emit('error', { message: 'Invalid message payload' });
          return;
        }

        const messageId = boundedString(payload.message_id, MAX_MESSAGE_ID_LENGTH);
        const roomId = roomIdFromPayload(payload);
        const rawContent = payload.content;
        const content = typeof rawContent === 'string' ? rawContent.trim() : null;
        const rawMediaPaths = payload.media_paths;
        const mediaPaths = Array.isArray(rawMediaPaths)
          ? rawMediaPaths.map((path) => boundedString(path, MAX_MEDIA_PATH_LENGTH))
          : rawMediaPaths == null
            ? []
            : null;
        const rawReaction = payload.reaction;
        const reaction = typeof rawReaction === 'string' && rawReaction.trim()
          ? rawReaction.trim()
          : undefined;
        const invalidReaction = rawReaction != null
          && (typeof rawReaction !== 'string' || rawReaction.length > MAX_REACTION_LENGTH);

        if (
          !messageId
          || !roomId
          || (rawContent != null && typeof rawContent !== 'string')
          || (typeof rawContent === 'string' && rawContent.length > MAX_MESSAGE_LENGTH)
          || mediaPaths === null
          || mediaPaths.length > MAX_MEDIA_ITEMS
          || mediaPaths.some((path) => !path)
          || invalidReaction
          || (!content && mediaPaths.length === 0)
        ) {
          socket.emit('error', { message: 'Invalid message payload' });
          return;
        }

        if (!(await isAuthorizedRoomMember(socket, roomId))) {
          emitRoomAccessError(socket);
          return;
        }

        const savedMessage = await runWithSupabaseClient(
          socket.data.supabase!,
          () => chatService.sendMessage({
            message_id: messageId,
            room_id: roomId,
            content,
            sender_id: user_socket_id,
            media_paths: mediaPaths.filter((path): path is string => Boolean(path)),
            created_at: new Date().toISOString(),
            is_sent: typeof payload.is_sent === 'boolean' ? payload.is_sent : true,
            is_edited: typeof payload.is_edited === 'boolean' ? payload.is_edited : false,
            is_read: typeof payload.is_read === 'boolean' ? payload.is_read : false,
            reaction,
          }),
        );

        if (!savedMessage) throw new Error('Message was not persisted');

        io.to(roomId).emit('receive-message', savedMessage);
        console.log('socket_message_sent', {
          messageId,
          userId: user_socket_id,
          roomId,
        });
      } catch (error) {
        console.error('socket_message_send_failed', {
          userId: user_socket_id,
          ...safeErrorMetadata(error),
        });
        socket.emit('error', { message: 'Failed to send message' });
      }
    });

    // Handle message editing
    socket.on('edit-message', async (payload: unknown) => {
      try {
        if (!isRecord(payload)) {
          socket.emit('error', { message: 'Invalid edit payload' });
          return;
        }

        const messageId = boundedString(
          payload.message_id ?? payload.messageId,
          MAX_MESSAGE_ID_LENGTH,
        );
        const newInput = boundedString(
          payload.newInput ?? payload.newText ?? payload.content,
          MAX_MESSAGE_LENGTH,
        );

        if (!messageId || !newInput) {
          console.warn('socket_event_rejected', {
            event: 'edit-message',
            reason: 'invalid_payload',
            userId: user_socket_id,
          });
          socket.emit('error', { message: 'Invalid edit payload' });
          return;
        }

        const originalMessage = await getAuthorizedOwnedMessage(socket, messageId);
        if (!originalMessage) {
          socket.emit('error', { message: 'Unable to update message' });
          return;
        }

        const updatedMessage = await runWithSupabaseClient(
          socket.data.supabase!,
          () => chatService.editMessage({ message_id: messageId, newInput }),
        );
        if (!updatedMessage) throw new Error('Message was not updated');

        const trustedContent = updatedMessage.content ?? newInput;
        console.log('socket_message_edited', {
          messageId,
          userId: user_socket_id,
          roomId: originalMessage.room_id,
        });
        io.to(originalMessage.room_id).emit('message-edited', {
          message_id: messageId,
          messageId,
          newInput: trustedContent,
          newContent: trustedContent,
          content: trustedContent,
          room_id: originalMessage.room_id,
        });
      } catch (error) {
        console.error('socket_message_edit_failed', {
          userId: user_socket_id,
          ...safeErrorMetadata(error),
        });
        socket.emit('error', { message: 'Failed to edit message' });
      }
    });

    // Handle message deletion
    socket.on('delete-message', async (payload: unknown) => {
      try {
        if (!isRecord(payload)) {
          socket.emit('error', { message: 'Invalid delete payload' });
          return;
        }

        const messageId = boundedString(
          payload.message_id ?? payload.messageId,
          MAX_MESSAGE_ID_LENGTH,
        );
        if (!messageId) {
          socket.emit('error', { message: 'Invalid delete payload' });
          return;
        }

        const originalMessage = await getAuthorizedOwnedMessage(socket, messageId);
        if (!originalMessage) {
          socket.emit('error', { message: 'Unable to delete message' });
          return;
        }

        const deletedMessage = await runWithSupabaseClient(
          socket.data.supabase!,
          () => chatService.deleteMessage(messageId),
        );
        if (!deletedMessage) throw new Error('Message was not deleted');

        // Broadcast message deletion only to the room read from the stored message
        io.to(originalMessage.room_id).emit('message-deleted', {
          message_id: messageId,
          timestamp: new Date().toISOString(),
        });

        console.log('socket_message_deleted', {
          messageId,
          userId: user_socket_id,
          roomId: originalMessage.room_id,
        });
      } catch (error) {
        console.error('socket_message_delete_failed', {
          userId: user_socket_id,
          ...safeErrorMetadata(error),
        });
        socket.emit('error', { message: 'Failed to delete message' });
      }
    });

    const emitTyping = async (payload: unknown, isTyping: boolean) => {
      const roomId = await authorizeRoom(socket, payload);
      if (!roomId) return;

      socket.to(roomId).emit('user-typing', {
        userId: user_socket_id,
        roomId,
        isTyping,
      });
    };

    // Handle typing indicators
    socket.on('typing-start', (payload: unknown) => {
      void emitTyping(payload, true);
    });

    socket.on('typing-stop', (payload: unknown) => {
      void emitTyping(payload, false);
    });

    // Compatibility with the current frontend's combined typing event.
    socket.on('typing', (payload: unknown) => {
      if (!isRecord(payload) || typeof payload.isTyping !== 'boolean') {
        socket.emit('error', { message: 'Invalid typing payload' });
        return;
      }
      void emitTyping(payload, payload.isTyping);
    });

    const leaveChat = async (payload: unknown) => {
      const roomId = await authorizeRoom(socket, payload);
      if (!roomId) return;

      await socket.leave(roomId);
      socket.to(roomId).emit('user-left', {
        userId: user_socket_id,
        roomId,
        timestamp: new Date().toISOString(),
      });

      console.log('socket_room_left', {
        socketId: socket.id,
        userId: user_socket_id,
        roomId,
      });
    };

    // Handle user leaving room
    socket.on('leave-chat', (payload: unknown) => {
      void leaveChat(payload);
    });

    // Compatibility with the event currently emitted by the frontend.
    socket.on('leave-room', (payload: unknown) => {
      void leaveChat(payload);
    });

    // Handle connection errors
    socket.on('connect_error', (error) => {
      console.error('socket_connection_error', {
        socketId: socket.id,
        userId: user_socket_id,
        ...safeErrorMetadata(error),
      });
    });

    // Clean up on disconnect
    socket.on('disconnect', (reason) => {
      console.log('socket_disconnected', {
        socketId: socket.id,
        userId: user_socket_id || 'unknown',
        reason,
      });
      const rooms = Array.from(socket.rooms).filter((r) => r !== socket.id);

      for (const room_id of rooms) {
        socket.to(room_id).emit('partner-offline', user_socket_id);
        console.log('socket_presence_offline', {
          userId: user_socket_id,
          roomId: room_id,
        });
      }
    });

    // Handle any other errors
    socket.on('error', (error) => {
      console.error('socket_error', {
        socketId: socket.id,
        userId: user_socket_id,
        ...safeErrorMetadata(error),
      });
    });
  });

  // Handle server-level errors
  io.on('error', (error) => {
    console.error('socket_server_error', safeErrorMetadata(error));
  });

  console.log('socket_event_handlers_registered');
}
