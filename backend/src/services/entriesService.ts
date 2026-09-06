import * as entriesModel from '../models/entriesModel';

// Service function to fetch entries by book_id
export async function fetchEntries(input: { book_id: string }) {
  try {
    // Call the model function to fetch entries from the database
    const entries = await entriesModel.getEntries(input.book_id);
    return entries;
  } catch (error) {
    if (error instanceof Error) {
      console.error('❌ Error in entriesModel fetchEntries:', error.message);
    } else {
      console.error('❌ Unknown error in entriesModel fetchEntries:', error);
    }
    throw error;
  }
}

export async function createEntries(input: {
  id: string;
  book_id: string;
  title: string;
  body?: string | null;
  location?: object | null;
  pin: boolean;
  media_paths: string[];
  created_at: string;
}) {
  try {
    const entry = await entriesModel.insertEntries(input);
    return entry;
  } catch (error) {
    if (error instanceof Error) {
      console.error('❌ Error in entriesService createEntries:', error.message);
    } else {
      console.error('❌ Unknown error in entriesService createEntries:', error);
    }
    throw error;
  }
}

export async function deleteEntries(input: { book_id: string; entry_id: string }): Promise<void> {
  try {
    await entriesModel.deleteEntries(input.book_id, input.entry_id);
  } catch (error) {
    if (error instanceof Error) {
      console.error('❌ Error in entriesService deleteEntry:', error.message);
    } else {
      console.error('❌ Unknown error in entriesService deleteEntry:', error);
    }
    throw error;
  }
}

export async function updateEntries(input: {
  id: string;
  book_id: string;
  title: string;
  body?: string | null;
  location?: object | null;
  media_paths: string[];
  updated_at: string;
}) {
  try {
    const updatedEntry = await entriesModel.updateEntries(input);
    return updatedEntry;
  } catch (error) {
    if (error instanceof Error) {
      console.error('❌ Error in entriesModel updateEntries:', error.message);
    } else {
      console.error('❌ Unknown error in entriesModel updateEntries:', error);
    }
    throw error;
  }
}

export interface RecentPhotoEntry {
  id: string;
  entry_id: string;
  book_id: string;
  title: string;
  image_url: string;
  created_at: string;
}

function isImageUrl(value: unknown): value is string {
  if (typeof value !== 'string' || !/^https?:\/\//i.test(value)) return false;

  const normalized = value.split(/[?#]/)[0].toLowerCase();
  if (normalized.includes('/video/upload/')) return false;
  if (/\.(mp4|mov|webm|m4v|avi)$/.test(normalized)) return false;

  // Cloudinary image URLs can omit a file extension. Existing entries also
  // treat any non-video remote media path as an image.
  return true;
}

export async function fetchRecentPhotos(input: {
  couple_id: string;
  limit: number;
}): Promise<RecentPhotoEntry[]> {
  const entries = await entriesModel.getRecentEntriesWithMedia(input.couple_id, input.limit);
  const photos: RecentPhotoEntry[] = [];

  for (const entry of entries) {
    const mediaPaths = Array.isArray(entry.media_paths) ? entry.media_paths : [];

    for (let mediaIndex = 0; mediaIndex < mediaPaths.length; mediaIndex += 1) {
      const imageUrl = mediaPaths[mediaIndex];
      if (!isImageUrl(imageUrl)) continue;

      photos.push({
        id: `${entry.id}:${mediaIndex}`,
        entry_id: entry.id,
        book_id: entry.book_id,
        title: entry.title,
        image_url: imageUrl,
        created_at: entry.created_at,
      });

      if (photos.length === input.limit) return photos;
    }
  }

  return photos;
}
