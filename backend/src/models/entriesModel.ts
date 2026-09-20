import supabase from '../../utils/supabase';
import { safeErrorMetadata } from '../utils/safeLog';

export async function getEntries(book_id: string) {
  const { data, error } = await supabase
    .from('entries')
    .select('*')
    .eq('book_id', book_id)
    .order('updated_at', { ascending: true });

  if (error) {
    console.error('entries_fetch_failed', safeErrorMetadata(error));
    throw error;
  }

  return data;
}

export interface EntryWithMedia {
  id: string;
  book_id: string;
  title: string;
  media_paths: string[] | null;
  created_at: string;
  updated_at: string | null;
}

export async function getRecentEntriesWithMedia(couple_id: string, limit: number) {
  const { data: books, error: booksError } = await supabase
    .from('library')
    .select('id')
    .eq('couple_id', couple_id);

  if (booksError) throw booksError;

  const bookIds = (books ?? []).map((book) => book.id);
  if (bookIds.length === 0) return [];

  // A few candidates are enough to skip video-only or malformed media without
  // transferring the couple's full memory library to Home.
  const candidateLimit = Math.min(Math.max(limit * 5, limit), 20);
  const { data, error } = await supabase
    .from('entries')
    .select('id, book_id, title, media_paths, created_at, updated_at')
    .in('book_id', bookIds)
    .not('media_paths', 'is', null)
    .neq('media_paths', '{}')
    .order('created_at', { ascending: false })
    .limit(candidateLimit);

  if (error) throw error;

  return (data ?? []) as EntryWithMedia[];
}

export async function insertEntries(attrs: {
  id: string;
  book_id: string;
  title: string;
  body?: string | null;
  location?: object | null;
  pin: boolean;
  media_paths: string[];
  created_at: string;
}) {
  const { data, error } = await supabase
    .from('entries')
    .insert([attrs]) // Insert the new entry
    .select() // Return the inserted entry
    .single(); // Expect exactly one row

  if (error) {
    console.error('entry_create_failed', safeErrorMetadata(error));
    throw error;
  }

  return data;
}

export async function deleteEntries(book_id: string, entry_id: string): Promise<void> {
  const { error } = await supabase
    .from('entries')
    .delete()
    .eq('book_id', book_id)
    .eq('id', entry_id); // Match both book_id and entry_id

  if (error) {
    console.error('entry_delete_failed', safeErrorMetadata(error));
    throw error;
  }
}

export async function updateEntries(attrs: {
  id: string;
  book_id: string;
  title: string;
  body?: string | null;
  location?: object | null;
  media_paths: string[];
  updated_at: string;
}) {
  const { data, error } = await supabase
    .from('entries')
    .update({
      title: attrs.title,
      body: attrs.body,
      location: attrs.location,
      media_paths: attrs.media_paths,
      updated_at: attrs.updated_at,
    })
    .eq('id', attrs.id)
    .eq('book_id', attrs.book_id)
    .select()
    .single(); // Expect exactly one row

  if (error) {
    console.error('entry_update_failed', safeErrorMetadata(error));
    throw error;
  }

  return data;
}
