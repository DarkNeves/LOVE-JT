import * as monthlyGoalsModel from "../models/monthlyGoalsModel";
import * as roomModel from "../models/roomModel";
import * as cloudinaryMediaService from "./cloudinaryMediaService";
import { publishAvailabilityInvalidation } from "./availabilityInvalidation";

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

function rethrowMediaMutationError(error: any): never {
  if (error?.code === "42501") throw new MonthlyGoalPhotoUpdateError(404, "Invalid media resource");
  if (error?.code === "22023") throw new MonthlyGoalPhotoUpdateError(400, "Invalid media resource");
  throw error;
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
  try {
    return await monthlyGoalsModel.complete(input);
  } catch (error) {
    rethrowMediaMutationError(error);
  }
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

  try {
    return await monthlyGoalsModel.updatePhotos({
      goal_id: input.goal_id,
      photos: input.photos,
    });
  } catch (error) {
    rethrowMediaMutationError(error);
  }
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

export async function deleteGoals(roomId: string, goalId: string | null, userId: string, requestId: string) {
  const input = { roomId, goalId, userId, requestId };
  try {
    const operation = await monthlyGoalsModel.processDeletion(input);
    await cloudinaryMediaService.destroyVerifiedAssets(operation.assets);
    const result = await monthlyGoalsModel.processDeletion({ ...input, requestId: operation.id, finalize: true });
    if (result.goal_ids.length) publishAvailabilityInvalidation(roomId);
    return { goal_ids: result.goal_ids };
  } catch (error) {
    if (error instanceof cloudinaryMediaService.CloudinaryMediaError) {
      throw new MonthlyGoalDeleteError(error.status, error.message);
    }
    if (typeof error === "object" && error !== null && "code" in error) {
      if (error.code === "42501") throw new MonthlyGoalDeleteError(403, "Você não tem acesso a esta sala.");
      if (error.code === "P0002") throw new MonthlyGoalDeleteError(404, "Meta não encontrada.");
      if (error.code === "55000") throw new MonthlyGoalDeleteError(409, "Conclua a exclusão pendente antes de iniciar outra.");
      if (error.code === "22023") throw new MonthlyGoalDeleteError(400, "Operação de exclusão inválida.");
    }
    throw error;
  }
}
