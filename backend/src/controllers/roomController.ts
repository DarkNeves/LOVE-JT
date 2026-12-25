import * as roomService from "../services/roomService";
import { Request, Response, NextFunction } from "express";
import { PostgresErrorCodes } from "../constants/postgresErrorCodes";
import {
  CreateRoomBody,
  CheckRoomBody,
  JoinRoomBody,
  DeleteRoomParams,
} from "../types/rooms";
import type { AuthenticatedRequest } from "../middleware/auth";

// Create Room
export async function createRoom(
  req: Request<{}, {}, CreateRoomBody>,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { room_id, user_1 } = req.body;
    const authenticatedUserId = (req as AuthenticatedRequest).user?.id;

    if (!room_id || !user_1 || user_1 !== authenticatedUserId) {
      res.status(400).json({ error: "Missing required fields" });
      return;
    }

    const room = await roomService.registerRoom({ room_id, user_1 });
    res.status(201).json({ data: room });
  } catch (err: any) {
    if (err.code === PostgresErrorCodes.UNIQUE_VIOLATION) {
      res.status(409).json({ error: "Room already created" });
      return;
    }
    next(err);
  }
}

// Check Room
export async function checkRoom(
  req: Request<{}, {}, CheckRoomBody>,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { room_id } = req.body;

    if (!room_id) {
      res.status(400).json({ error: "Missing room_id" });
      return;
    }

    const exists = await roomService.checkRoom({ room_id });
    res.json({ exists });
  } catch (err: any) {
    next(err);
  }
}

// Join Room
export async function joinRoom(
  req: Request<{}, {}, JoinRoomBody>,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { room_id, user_id } = req.body;
    const authenticatedUserId = (req as AuthenticatedRequest).user?.id;

    if (!room_id || !user_id || user_id !== authenticatedUserId) {
      res.status(400).json({ error: "Missing required fields" });
      return;
    }

    const exists = await roomService.checkRoom({ room_id });
    if (!exists) {
      res.status(404).json({ error: "(join) room not found" });
      return;
    }

    await roomService.joinRoom({ room_id, user_id });
    res.status(204).send();
  } catch (err: any) {
    next(err);
  }
}

// Delete Room
export async function deleteRoom(
  req: AuthenticatedRequest<DeleteRoomParams>,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { room_id } = req.params;
    const authenticatedUserId = req.user?.id;

    if (!room_id || !authenticatedUserId) {
      res.status(400).json({ error: "Missing required room_id parameter" });
      return;
    }

    const exists = await roomService.checkRoom({ room_id });
    if (!exists) {
      res.status(404).json({ error: "(delete) room not found" });
      return;
    }
    const room = await roomService.getRoomById(room_id);
    if (room.user_1 !== authenticatedUserId && room.user_2 !== authenticatedUserId) {
      res.status(403).json({ error: "User is not a member of this room" });
      return;
    }

    const isTemporarySoloRoom =
      (room.user_1 === authenticatedUserId && room.user_2 == null) ||
      (room.user_2 === authenticatedUserId && room.user_1 == null);
    if (!isTemporarySoloRoom || room.invite_closed) {
      res.status(409).json({ error: "Only an unpaired temporary room can be deleted" });
      return;
    }

    const deletedRoomId = await roomService.deleteRoom({
      room_id,
      user_id: authenticatedUserId,
    });
    if (!deletedRoomId) {
      res.status(409).json({ error: "Room is no longer eligible for deletion" });
      return;
    }
    res.status(204).send();
  } catch (err: any) {
    next(err);
  }
}

export async function fetchRoom(
  req: Request<{ user_id: string }>,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { user_id } = req.params;
    const authenticatedUserId = (req as AuthenticatedRequest).user?.id;

    if (!user_id || user_id !== authenticatedUserId) {
      res.status(400).json({ error: "Missing required user_id parameter" });
      return;
    }

    const room = await roomService.fetchRoom(user_id);
    if (!room) {
      res.status(404).json({ error: "Room not found" });
      return;
    }

    // Return all room data
    res.status(200).json({
      data: {
        room_id: room.room_id,
        user_1: room.user_1,
        user_2: room.user_2,
        filled: room.filled,
        single_member_access: room.single_member_access,
        invite_closed: room.invite_closed,
        relationship_start_date: room.relationship_start_date,
      },
    });
  } catch (err: any) {
    next(err);
  }
}

export async function fetchRoomByUserId(req: any, res: any, next: NextFunction) {
  try {
    const user_id = req.user?.id;
    if (!user_id) {
      return res.status(400).json({ error: "missing required fields" });
    }
    const response = await roomService.fetchRoomByUserId({ user_id });
    res.status(200).json({ data: response });
  } catch (error) {
    next(error);
  }
}

export async function updateRoom(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { room_id } = req.params;
    const { user_id } = req.body;
    const authenticatedUserId = (req as AuthenticatedRequest).user?.id;
    if (!room_id || !user_id || user_id !== authenticatedUserId) {
      res.status(400).json({ error: "Missing room_id or user_id" });
      return;
    }
    const updatedRoom = await roomService.updateRoom(room_id, user_id);
    res.json({ data: updatedRoom });
  } catch (err) {
    next(err);
  }
}

export async function updateRelationshipStartDate(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const roomId = req.params.room_id;
    const userId =
      typeof req.body.user_id === "string" ? req.body.user_id.trim() : "";
    const authenticatedUserId = (req as AuthenticatedRequest).user?.id;
    const relationshipStartDate =
      typeof req.body.relationship_start_date === "string"
        ? req.body.relationship_start_date.trim()
        : "";
    const [year, month, day] = relationshipStartDate.split("-").map(Number);
    const parsedDate = new Date(Date.UTC(year, month - 1, day));
    const isRealCalendarDate =
      parsedDate.getUTCFullYear() === year &&
      parsedDate.getUTCMonth() === month - 1 &&
      parsedDate.getUTCDate() === day;

    if (
      !roomId ||
      !userId ||
      userId !== authenticatedUserId ||
      !/^\d{4}-\d{2}-\d{2}$/.test(relationshipStartDate) ||
      Number.isNaN(parsedDate.getTime()) ||
      !isRealCalendarDate
    ) {
      res
        .status(400)
        .json({
          error: "A valid room, user, and relationship date are required",
        });
      return;
    }

    const room = await roomService.updateRelationshipStartDate(
      roomId,
      userId,
      relationshipStartDate
    );
    res.status(200).json({ data: room });
  } catch (error) {
    next(error);
  }
}

// Update Playback State
export async function updatePlaybackState(
  req: Request<
    { room_id: string },
    {},
    { playback_state: any; user_id: string }
  >,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { room_id } = req.params;
    const { playback_state } = req.body;
    const user_id = (req as AuthenticatedRequest).user?.id;

    if (!room_id || !playback_state || !user_id) {
      res.status(400).json({ error: "Missing required fields" });
      return;
    }

    // Get the current playback state to compare
    const currentPlaybackState = await roomService.getPlaybackState(room_id);

    // Only change the controller when a new track is added, not on play/pause
    const isTrackChange =
      playback_state.current_track_uri &&
      (!currentPlaybackState?.current_track_uri ||
        playback_state.current_track_uri !==
          currentPlaybackState.current_track_uri);

    const updatedPlaybackState = {
      ...playback_state,
      // Only set controller if this is a track change, otherwise keep existing controller
      controlled_by_user_id: isTrackChange
        ? user_id
        : currentPlaybackState?.controlled_by_user_id,
    };

    const result = await roomService.updatePlaybackState(
      room_id,
      updatedPlaybackState
    );
    res.json({ data: result });
  } catch (err: any) {
    next(err);
  }
}

// Get Playback State
export async function getPlaybackState(
  req: Request<{ room_id: string }>,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { room_id } = req.params;

    if (!room_id) {
      res.status(400).json({ error: "Missing room_id parameter" });
      return;
    }

    const playbackState = await roomService.getPlaybackState(room_id);
    res.json({ data: playbackState });
  } catch (err: any) {
    next(err);
  }
}
