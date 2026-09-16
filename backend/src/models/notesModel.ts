import supabase from "../../utils/supabase";

export interface CoupleNote {
  id: string;
  room_id: string;
  author_user_id: string;
  title: string;
  description: string | null;
  message: string;
  card_background_color: string | null;
  card_text_color: "white" | "black" | null;
  created_at: string;
  updated_at: string;
}

export async function getNote(roomId: string): Promise<CoupleNote | null> {
  const { data, error } = await supabase
    .from("couple_notes")
    .select("id, room_id, author_user_id, title, description, message, card_background_color, card_text_color, created_at, updated_at")
    .eq("room_id", roomId)
    .maybeSingle();

  if (error) throw error;
  return (data as CoupleNote | null) ?? null;
}

export async function upsertNote(attrs: {
  room_id: string;
  author_user_id: string;
  title: string;
  description: string | null;
  card_background_color?: string | null;
  card_text_color?: "white" | "black" | null;
}): Promise<CoupleNote> {
  const values = {
    room_id: attrs.room_id,
    author_user_id: attrs.author_user_id,
    title: attrs.title,
    description: attrs.description,
    message: attrs.description || attrs.title,
    updated_at: new Date().toISOString(),
    ...(attrs.card_background_color !== undefined
      ? { card_background_color: attrs.card_background_color }
      : {}),
    ...(attrs.card_text_color !== undefined
      ? { card_text_color: attrs.card_text_color }
      : {}),
  };
  const { data, error } = await supabase
    .from("couple_notes")
    .upsert(values, { onConflict: "room_id" })
    .select("id, room_id, author_user_id, title, description, message, card_background_color, card_text_color, created_at, updated_at")
    .single();

  if (error) throw error;
  return data as CoupleNote;
}
