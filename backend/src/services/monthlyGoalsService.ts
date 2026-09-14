import { v2 as cloudinary } from "cloudinary";

import * as monthlyGoalsModel from "../models/monthlyGoalsModel";
import * as roomModel from "../models/roomModel";

async function assertRoomMember(roomId: string, userId: string) {
  const room = await roomModel.getRoomById(roomId);
  if (room.user_1 !== userId && room.user_2 !== userId) {
    throw new Error("User is not a member of this room");
  }
}

export class MonthlyGoalDeleteError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

export class MonthlyGoalPhotoUpdateError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

export async function fetchCurrent(roomId: string, userId: string) {
  await assertRoomMember(roomId, userId);
  return monthlyGoalsModel.getCurrentGoal(roomId);
}

export async function fetchHistory(roomId: string, userId: string) {
  await assertRoomMember(roomId, userId);
  return monthlyGoalsModel.listHistory(roomId);
}

export async function saveOptions(roomId: string, userId: string, options: string[]) {
  await assertRoomMember(roomId, userId);
  return monthlyGoalsModel.setOptions(roomId, options);
}

export async function spin(roomId: string, userId: string) {
  await assertRoomMember(roomId, userId);
  return monthlyGoalsModel.spin(roomId);
}

export async function complete(input: Parameters<typeof monthlyGoalsModel.complete>[0] & { user_id: string }) {
  await assertRoomMember(input.room_id, input.user_id);
  return monthlyGoalsModel.complete(input);
}

export async function updatePhotos(input: {
  room_id: string;
  goal_id: string;
  user_id: string;
  photos: monthlyGoalsModel.MonthlyGoalPhotoUpdate[];
}) {
  if (input.photos.length < 1 || input.photos.length > 10) {
    throw new MonthlyGoalPhotoUpdateError(400, "A conquista precisa manter de 1 a 10 fotos.");
  }

  const room = await roomModel.getRoomById(input.room_id);
  if (room.user_1 !== input.user_id && room.user_2 !== input.user_id) {
    throw new MonthlyGoalPhotoUpdateError(403, "User is not a member of this room");
  }

  let goal: monthlyGoalsModel.MonthlyGoal;
  try {
    goal = await monthlyGoalsModel.getGoalById(input.goal_id);
  } catch (error: any) {
    if (error?.code === "PGRST116") {
      throw new MonthlyGoalPhotoUpdateError(404, "Meta não encontrada.");
    }
    throw error;
  }
  if (goal.room_id !== input.room_id) {
    throw new MonthlyGoalPhotoUpdateError(404, "Meta não encontrada.");
  }
  if (goal.spun_by !== input.user_id) {
    throw new MonthlyGoalPhotoUpdateError(403, "Somente quem girou esta roleta pode editar as fotos.");
  }
  if (!goal.completed_at) {
    throw new MonthlyGoalPhotoUpdateError(409, "Somente uma meta concluída pode ter as fotos editadas.");
  }

  return monthlyGoalsModel.updatePhotos({
    goal_id: input.goal_id,
    photos: input.photos,
  });
}

export async function updateInteraction(input: {
  room_id: string;
  goal_id: string;
  user_id: string;
  liked: boolean;
  favorited: boolean;
}) {
  await assertRoomMember(input.room_id, input.user_id);
  const goal = await monthlyGoalsModel.getGoalById(input.goal_id);
  if (goal.room_id !== input.room_id) throw new MonthlyGoalDeleteError(404, "Meta não encontrada.");
  return monthlyGoalsModel.setInteraction(input);
}

export async function deleteGoal(roomId: string, goalId: string, userId: string) {
  await assertRoomMember(roomId, userId);
  const goal = await monthlyGoalsModel.getGoalById(goalId);
  if (goal.room_id !== roomId) throw new MonthlyGoalDeleteError(404, "Meta não encontrada.");
  if (goal.spun_by !== userId) {
    throw new MonthlyGoalDeleteError(403, "Somente quem girou esta roleta pode excluir a meta.");
  }

  const photos = goal.completion_photos;
  if (photos.some((photo) => !photo.cloudinary_public_id)) {
    throw new MonthlyGoalDeleteError(409, "Esta meta não pode ser excluída com segurança porque faltam dados das fotos.");
  }
  if (photos.length) {
    const configured = Boolean(
      process.env.CLOUDINARY_URL
      || (process.env.CLOUDINARY_CLOUD_NAME && process.env.CLOUDINARY_API_KEY && process.env.CLOUDINARY_API_SECRET)
    );
    if (!configured) throw new MonthlyGoalDeleteError(503, "A exclusão segura das fotos não está configurada no servidor.");
    if (!process.env.CLOUDINARY_URL) {
      cloudinary.config({
        cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
        api_key: process.env.CLOUDINARY_API_KEY,
        api_secret: process.env.CLOUDINARY_API_SECRET,
      });
    }
    await Promise.all(photos.map(async (photo) => {
      try {
        const resource = await cloudinary.api.resource(photo.cloudinary_public_id!, { resource_type: "image" });
        if (resource.secure_url !== photo.media_url) {
          throw new MonthlyGoalDeleteError(409, "Os dados armazenados não correspondem à foto da meta.");
        }
      } catch (error: any) {
        if (error instanceof MonthlyGoalDeleteError || error?.http_code !== 404) throw error;
      }
    }));
    const destroyed = await Promise.all(photos.map((photo) => cloudinary.uploader.destroy(
      photo.cloudinary_public_id!,
      { resource_type: "image", invalidate: true }
    )));
    if (destroyed.some((result) => !["ok", "not found"].includes(result.result))) {
      throw new MonthlyGoalDeleteError(502, "O armazenamento não confirmou a exclusão das fotos.");
    }
  }

  await monthlyGoalsModel.deleteGoal(goalId);
  return { goal_id: goalId };
}
