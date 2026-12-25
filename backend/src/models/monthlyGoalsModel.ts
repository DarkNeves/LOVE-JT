import supabase, { getServiceRoleSupabaseClient } from "../../utils/supabase";
import type { DeletionAsset } from "../services/cloudinaryMediaService";

export interface MonthlyGoalPhoto {
  id: string;
  goal_id: string;
  media_url: string;
  cloudinary_public_id: string | null;
  media_asset_id: string | null;
  display_order: number;
  created_at: string;
}

export interface MonthlyGoalInteraction {
  goal_id: string;
  user_id: string;
  liked: boolean;
  favorited: boolean;
  updated_at: string;
}

export interface MonthlyGoalPhotoUpdate {
  id?: string;
  media_asset_id?: string;
}

export interface MonthlyGoal {
  id: string;
  room_id: string;
  goal_month: string;
  options: string[];
  chosen_option: string | null;
  created_by: string;
  spun_by: string | null;
  spun_at: string | null;
  completion_date: string | null;
  completion_caption: string | null;
  completed_by: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
  completion_photos: MonthlyGoalPhoto[];
  interactions: MonthlyGoalInteraction[];
}

const goalSelection = `
  id, room_id, goal_month, options, chosen_option, created_by, spun_by, spun_at,
  completion_date, completion_caption, completed_by, completed_at, created_at, updated_at,
  completion_photos:couple_monthly_goal_photos(id, goal_id, media_url, cloudinary_public_id, media_asset_id, display_order, created_at)
`;

async function currentMonth(roomId: string): Promise<string> {
  const { data, error } = await supabase.rpc("couple_current_month", { p_room_id: roomId });
  if (error) throw error;
  return String(data);
}

function normalizeGoal(goal: MonthlyGoal, interactions: MonthlyGoalInteraction[] = []): MonthlyGoal {
  return {
    ...goal,
    completion_photos: [...(goal.completion_photos ?? [])].sort((left, right) => left.display_order - right.display_order),
    interactions
  };
}

async function hydrateInteractions(goals: MonthlyGoal[]): Promise<MonthlyGoal[]> {
  if (!goals.length) return [];
  const { data, error } = await supabase
    .from("couple_monthly_goal_interactions")
    .select("goal_id, user_id, liked, favorited, updated_at")
    .in("goal_id", goals.map((goal) => goal.id));
  if (error) throw error;
  const interactions = (data ?? []) as MonthlyGoalInteraction[];
  return goals.map((goal) => normalizeGoal(goal, interactions.filter((item) => item.goal_id === goal.id)));
}

export async function getGoalById(goalId: string): Promise<MonthlyGoal> {
  const { data, error } = await supabase
    .from("couple_monthly_goals")
    .select(goalSelection)
    .eq("id", goalId)
    .single();
  if (error) throw error;
  return (await hydrateInteractions([data as unknown as MonthlyGoal]))[0];
}

function rpcGoalId(data: unknown) {
  const value = Array.isArray(data) ? data[0] : data;
  const id = value && typeof value === "object" ? (value as { id?: unknown }).id : null;
  if (typeof id !== "string") throw new Error("Monthly goal operation returned an invalid result");
  return id;
}

export async function getCurrentGoal(roomId: string): Promise<MonthlyGoal | null> {
  return currentMonth(roomId).then(async (goalMonth) => {
    const { data, error } = await supabase
      .from("couple_monthly_goals")
      .select(goalSelection)
      .eq("room_id", roomId)
      .eq("goal_month", goalMonth)
      .maybeSingle();
    if (error) throw error;
    if (!data) return null;
    return (await hydrateInteractions([data as unknown as MonthlyGoal]))[0];
  });
}

export async function listHistory(roomId: string): Promise<MonthlyGoal[]> {
  const goalMonth = await currentMonth(roomId);
  const { data, error } = await supabase
    .from("couple_monthly_goals")
    .select(goalSelection)
    .eq("room_id", roomId)
    .lt("goal_month", goalMonth)
    .order("goal_month", { ascending: false });
  if (error) throw error;
  return hydrateInteractions((data ?? []) as unknown as MonthlyGoal[]);
}

export async function setOptions(roomId: string, options: string[]): Promise<MonthlyGoal> {
  const { data, error } = await supabase.rpc("set_current_monthly_goal_options", {
    p_room_id: roomId,
    p_options: options,
  });
  if (error) throw error;
  return getGoalById(rpcGoalId(data));
}

export async function spin(roomId: string): Promise<MonthlyGoal> {
  const { data, error } = await supabase.rpc("spin_current_monthly_goal", { p_room_id: roomId });
  if (error) throw error;
  return getGoalById(rpcGoalId(data));
}

export async function complete(input: {
  room_id: string;
  completion_date: string;
  caption: string | null;
  photos: Array<{ media_asset_id: string }>;
}): Promise<MonthlyGoal> {
  const { data, error } = await supabase.rpc("complete_current_monthly_goal", {
    p_room_id: input.room_id,
    p_completion_date: input.completion_date,
    p_caption: input.caption,
    p_photos: input.photos,
  });
  if (error) throw error;
  return getGoalById(rpcGoalId(data));
}

export async function updatePhotos(input: {
  goal_id: string;
  photos: MonthlyGoalPhotoUpdate[];
}): Promise<MonthlyGoal> {
  const { error } = await supabase.rpc("update_monthly_goal_photos", {
    p_goal_id: input.goal_id,
    p_photos: input.photos,
  });
  if (error) throw error;
  return getGoalById(input.goal_id);
}

export async function processDeletion(input: {
  roomId: string;
  userId: string;
  goalId: string | null;
  requestId: string | null;
  finalize?: boolean;
}) {
  const { data, error } = await getServiceRoleSupabaseClient().rpc("process_monthly_goal_deletion", {
    p_room_id: input.roomId,
    p_actor: input.userId,
    p_goal_id: input.goalId,
    p_request_id: input.requestId,
    p_finalize: input.finalize ?? false,
  });
  if (error) throw error;
  return data as { id: string; goal_ids: string[]; assets: DeletionAsset[] };
}

export async function setInteraction(input: {
  goal_id: string;
  liked: boolean;
  favorited: boolean;
}): Promise<MonthlyGoalInteraction> {
  const { data, error } = await supabase.rpc("set_monthly_goal_interaction", {
    p_goal_id: input.goal_id,
    p_liked: input.liked,
    p_favorited: input.favorited,
  });
  if (error) throw error;
  return (Array.isArray(data) ? data[0] : data) as MonthlyGoalInteraction;
}
