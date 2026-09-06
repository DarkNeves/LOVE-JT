import { useState, useEffect, useCallback, useRef } from 'react';
import { useAuth } from '@clerk/clerk-expo';
import { useApiClient } from './useApiClient';
import {
  getRoomSpotifyTrack,
  createRoomSpotifyTrack,
  deleteRoomSpotifyTrackByRoomId,
} from '../apis/spotify';
import { logger } from '../utils/logger';

export interface SharedSpotifyTrack {
  track_uri: string | null;
  track_name: string | null;
  artist_name: string | null;
  album_name: string | null;
  album_art_url: string | null;
  duration_ms: number | null;
  is_playing: boolean;
  controlled_by_user_id: string | null;
}

export function useSharedSpotifyTrack(roomId: string | null) {
  const { userId } = useAuth();
  const apiClient = useApiClient();

  const [track, setTrack] = useState<SharedSpotifyTrack | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Keep the latest API client without making fetchTrack/effects depend on
  // the object's identity. Some API-client hooks return a new object on render,
  // which can otherwise create an endless effect -> fetch -> state -> render loop.
  const apiClientRef = useRef(apiClient);

  useEffect(() => {
    apiClientRef.current = apiClient;
  }, [apiClient]);

  const fetchTrack = useCallback(async () => {
    if (!roomId || !userId) return;

    try {
      setIsLoading(true);
      setError(null);

      logger.spotify.debug('Fetching shared track for room:', roomId);

      const data = await getRoomSpotifyTrack(userId, apiClientRef.current);

      if (!data) {
        setTrack(null);
        return;
      }

      const sharedTrack: SharedSpotifyTrack = {
        track_uri: data.track_uri,
        track_name: data.track_name,
        artist_name: data.artist_name,
        album_name: data.album_name,
        album_art_url: data.album_art_url,
        duration_ms: data.duration_ms,
        is_playing: false,
        controlled_by_user_id: data.added_by_user_id,
      };

      setTrack(sharedTrack);
      logger.spotify.debug('Shared track loaded:', sharedTrack);
    } catch (err) {
      setError('Failed to load track');
      setTrack(null);
    } finally {
      setIsLoading(false);
    }
  }, [roomId, userId]);

  const updateTrack = useCallback(
    async (updates: Partial<SharedSpotifyTrack>) => {
      if (!roomId || !userId) return;

      try {
        setError(null);
        logger.spotify.debug('Updating shared track:', updates);

        if (!updates.track_uri) {
          setTrack(null);
          return;
        }

        const result = await createRoomSpotifyTrack(
          {
            user_id: userId,
            track_id: updates.track_uri.split(':').pop() || '',
            track_name: updates.track_name || '',
            artist_name: updates.artist_name || '',
            album_name: updates.album_name || '',
            album_art_url: updates.album_art_url || '',
            duration_ms: updates.duration_ms || 0,
            track_uri: updates.track_uri,
          },
          apiClientRef.current,
        );

        if (result) {
          const newTrack: SharedSpotifyTrack = {
            track_uri: result.track_uri,
            track_name: result.track_name,
            artist_name: result.artist_name,
            album_name: result.album_name,
            album_art_url: result.album_art_url,
            duration_ms: result.duration_ms,
            is_playing: updates.is_playing ?? false,
            controlled_by_user_id: userId,
          };

          setTrack(newTrack);
          logger.spotify.debug('Track updated successfully:', newTrack);
        }
      } catch (err) {
        setError('Failed to update track');
      }
    },
    [roomId, userId],
  );

  const clearTrack = useCallback(async () => {
    if (!roomId) return;

    try {
      setError(null);

      await deleteRoomSpotifyTrackByRoomId(roomId, apiClientRef.current);

      setTrack(null);
      logger.spotify.debug('Track cleared for room:', roomId);
    } catch (err) {
      setError('Failed to clear track');
    }
  }, [roomId]);

  // Fetch once when the room/user changes.
  // No polling and no timeout loop.
  useEffect(() => {
    if (!roomId || !userId) {
      setTrack(null);
      return;
    }

    fetchTrack();
  }, [roomId, userId, fetchTrack]);

  return {
    track,
    isLoading,
    error,
    updateTrack,
    clearTrack,
    refetch: fetchTrack,
  };
}
