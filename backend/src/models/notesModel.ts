import supabase from "../../utils/supabase";

export interface CoupleNote {
  id: string;
  room_id: string;
  author_user_id: string;
  title: string;
  description: string | null;
  message: string;
  created_at: string;
  updated_at: string;
}

export async function getNote(roomId: string): Promise<CoupleNote | null> {
  const { data, error } = await supabase
    .from("couple_notes")
    .select("id, room_id, author_user_id, title, description, message, created_at, updated_at")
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
}): Promise<CoupleNote> {
  const { data, error } = await supabase
    .from("couple_notes")
    .upsert(
      {
        ...attrs,
        message: attrs.description || attrs.title,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "room_id" }
    )
    .select("id, room_id, author_user_id, title, description, message, created_at, updated_at")
    .single();

  if (error) throw error;
  return data as CoupleNote;
}
