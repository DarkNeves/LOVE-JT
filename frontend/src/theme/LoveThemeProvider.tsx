import React, { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  DEFAULT_LOVE_JT_ACCENT,
  LOVE_JT_ACCENT_PRESETS,
} from '@/constants/theme';
import type { LoveAccentColors, LoveAccentPresetId } from '@/constants/theme';

const LOVE_JT_ACCENT_STORAGE_KEY = '@love-jt/personal-accent-v1';

interface LoveThemeContextValue {
  accent: LoveAccentColors;
  presetId: LoveAccentPresetId;
  setPreset: (presetId: LoveAccentPresetId) => void;
}

const defaultContext: LoveThemeContextValue = {
  accent: DEFAULT_LOVE_JT_ACCENT.colors,
  presetId: DEFAULT_LOVE_JT_ACCENT.id,
  setPreset: () => undefined,
};

const LoveThemeContext = createContext<LoveThemeContextValue>(defaultContext);

function isPresetId(value: string): value is LoveAccentPresetId {
  return LOVE_JT_ACCENT_PRESETS.some((preset) => preset.id === value);
}

export function LoveThemeProvider({ children }: { children: ReactNode }) {
  const [presetId, setPresetId] = useState<LoveAccentPresetId>(DEFAULT_LOVE_JT_ACCENT.id);

  useEffect(() => {
    let isActive = true;
    void AsyncStorage.getItem(LOVE_JT_ACCENT_STORAGE_KEY)
      .then((storedPreset) => {
        if (isActive && storedPreset && isPresetId(storedPreset)) setPresetId(storedPreset);
      })
      .catch(() => {
        // Keep the default accent if local preferences cannot be read.
      });

    return () => {
      isActive = false;
    };
  }, []);

  const setPreset = useCallback((nextPresetId: LoveAccentPresetId) => {
    setPresetId(nextPresetId);
    void AsyncStorage.setItem(LOVE_JT_ACCENT_STORAGE_KEY, nextPresetId).catch(() => {
      // The selected color remains active for this session if persistence is unavailable.
    });
  }, []);

  const preset =
    LOVE_JT_ACCENT_PRESETS.find((candidate) => candidate.id === presetId) ??
    DEFAULT_LOVE_JT_ACCENT;
  const value = useMemo(
    () => ({ accent: preset.colors, presetId, setPreset }),
    [preset.colors, presetId, setPreset],
  );

  return <LoveThemeContext.Provider value={value}>{children}</LoveThemeContext.Provider>;
}

export function useLoveTheme() {
  return useContext(LoveThemeContext);
}

export { LOVE_JT_ACCENT_STORAGE_KEY };
