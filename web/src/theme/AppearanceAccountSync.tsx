import { useEffect, useLayoutEffect, useRef, useState } from 'react';

import { useAppServices } from '../services/AppServicesProvider';
import type { AppUser, UpdateProfileInput } from '../types/domain';
import { useSessionBootstrap } from '../features/auth/SessionBootstrapProvider';
import {
  type AccountAppearancePreferences,
  cacheAccountAppearancePreferences,
  readAccountAppearancePreferences,
  useLoveTheme
} from './LoveThemeProvider';

const PENDING_SYNC_KEY = 'love-jt/pending-appearance-sync-v1';
const LAST_ACCOUNT_KEY = 'love-jt/last-appearance-account-v1';
const validModes = new Set(['light', 'dark', 'system']);
const validDarkBackgrounds = new Set(['black', 'dark', 'gray']);
const validThemes = new Set(['wine', 'pink', 'purple', 'blue', 'green', 'coral', 'lavender', 'red', 'deep-blue', 'custom']);
const validProfileGalleryLayouts = new Set(['dynamic', 'grid']);
const defaultPreferences: AccountAppearancePreferences = {
  appearanceMode: 'system',
  darkBackgroundStyle: 'dark',
  appBackgroundColor: '#FFFFFF',
  presetId: 'wine',
  customColor: '#A94262',
  isHomeCardFilled: false,
  profileGalleryLayout: 'dynamic'
};

function preferencesFromUser(user: AppUser): AccountAppearancePreferences | null {
  if (!validModes.has(user.appearance_mode ?? '')
    || !validThemes.has(user.primary_theme ?? '')
    || typeof user.home_relationship_card_filled !== 'boolean') return null;
  const customColor = /^#[0-9a-f]{6}$/i.test(user.custom_primary_color ?? '')
    ? user.custom_primary_color!.toUpperCase()
    : '#A94262';
  const appBackgroundColor = /^#[0-9a-f]{6}$/i.test(user.app_background_color ?? '')
    ? user.app_background_color!.toUpperCase()
    : '#FFFFFF';
  return {
    appearanceMode: user.appearance_mode!,
    darkBackgroundStyle: validDarkBackgrounds.has(user.dark_background_style ?? '')
      ? user.dark_background_style!
      : 'dark',
    appBackgroundColor,
    presetId: user.primary_theme!,
    customColor,
    isHomeCardFilled: user.home_relationship_card_filled,
    profileGalleryLayout: validProfileGalleryLayouts.has(user.profile_gallery_layout ?? '')
      ? user.profile_gallery_layout!
      : 'dynamic'
  };
}

function updateInput(preferences: AccountAppearancePreferences): UpdateProfileInput {
  return {
    appearance_mode: preferences.appearanceMode,
    dark_background_style: preferences.darkBackgroundStyle,
    app_background_color: preferences.appBackgroundColor,
    primary_theme: preferences.presetId,
    custom_primary_color: preferences.presetId === 'custom' ? preferences.customColor : null,
    home_relationship_card_filled: preferences.isHomeCardFilled,
    profile_gallery_layout: preferences.profileGalleryLayout
  };
}

function signature(preferences: AccountAppearancePreferences) {
  return JSON.stringify(preferences);
}

function pendingKey(userId: string) {
  return `${PENDING_SYNC_KEY}:${userId}`;
}

function storePending(userId: string, input: UpdateProfileInput) {
  try {
    window.localStorage.setItem(pendingKey(userId), JSON.stringify(input));
  } catch {
    // The network request can still proceed without a durable retry marker.
  }
}

function readPending(userId: string) {
  try {
    return JSON.parse(window.localStorage.getItem(pendingKey(userId)) ?? 'null') as UpdateProfileInput | null;
  } catch {
    return null;
  }
}

function clearPending(userId: string) {
  try {
    window.localStorage.removeItem(pendingKey(userId));
  } catch {
    // No action is required once the account save succeeds.
  }
}

export function AppearanceAccountSync() {
  const { users } = useAppServices();
  const { user, userId, setResolvedUser } = useSessionBootstrap();
  const { appearancePreferences, hydrateAccountPreferences } = useLoveTheme();
  const appearancePreferencesRef = useRef(appearancePreferences);
  appearancePreferencesRef.current = appearancePreferences;
  const [hydratedUserId, setHydratedUserId] = useState<string | null>(null);
  const savedSignatureRef = useRef('');
  const requestRef = useRef(0);

  useLayoutEffect(() => {
    if (!userId || !user) {
      setHydratedUserId(null);
      savedSignatureRef.current = '';
      return;
    }
    const remotePreferences = preferencesFromUser(user);
    const accountCache = readAccountAppearancePreferences(userId);
    let lastAccountId: string | null = null;
    try {
      lastAccountId = window.localStorage.getItem(LAST_ACCOUNT_KEY);
    } catch {
      // Use the fast in-memory theme when storage is unavailable.
    }
    const next = remotePreferences
      ?? accountCache
      ?? (!lastAccountId || lastAccountId === userId ? appearancePreferencesRef.current : defaultPreferences);
    savedSignatureRef.current = remotePreferences ? signature(next) : '';
    hydrateAccountPreferences(userId, next);
    try {
      window.localStorage.setItem(LAST_ACCOUNT_KEY, userId);
    } catch {
      // Account hydration still works in memory.
    }
    setHydratedUserId(userId);
  }, [
    hydrateAccountPreferences,
    user,
    userId
  ]);

  useEffect(() => {
    if (!userId || hydratedUserId !== userId) return;
    const nextSignature = signature(appearancePreferences);
    cacheAccountAppearancePreferences(userId, appearancePreferences);
    if (nextSignature === savedSignatureRef.current) return;

    const requestId = ++requestRef.current;
    const timeout = window.setTimeout(() => {
      const input = updateInput(appearancePreferences);
      storePending(userId, input);
      void users.update(userId, input).then((updated) => {
        if (requestId !== requestRef.current) return;
        savedSignatureRef.current = nextSignature;
        clearPending(userId);
        setResolvedUser(updated);
      }).catch(() => {
        // Keep the local preference and retry when connectivity returns.
      });
    }, 350);
    return () => window.clearTimeout(timeout);
  }, [appearancePreferences, hydratedUserId, setResolvedUser, userId, users]);

  useEffect(() => {
    if (!userId) return;
    const retryPending = () => {
      const pending = readPending(userId);
      if (!pending) return;
      void users.update(userId, pending).then((updated) => {
        clearPending(userId);
        const preferences = preferencesFromUser(updated);
        if (preferences) savedSignatureRef.current = signature(preferences);
        setResolvedUser(updated);
      }).catch(() => undefined);
    };
    window.addEventListener('online', retryPending);
    retryPending();
    return () => window.removeEventListener('online', retryPending);
  }, [setResolvedUser, userId, users]);

  return null;
}
