import {
  createContext,
  type PropsWithChildren,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState
} from 'react';

import type { ProfileGalleryLayout } from '../types/domain';
import { readableForegroundFor } from '../utils/colorContrast';

export type AppearanceMode = 'light' | 'dark' | 'system';
export type ResolvedAppearance = Exclude<AppearanceMode, 'system'>;
export type DarkBackgroundStyle = 'black' | 'dark' | 'gray';
export type LoveAccentPresetId =
  | 'wine'
  | 'pink'
  | 'purple'
  | 'blue'
  | 'green'
  | 'coral'
  | 'lavender'
  | 'red'
  | 'deep-blue';
export type LoveAccentSelectionId = LoveAccentPresetId | 'custom';

export interface LoveAccentColors {
  primary: string;
  primaryPressed: string;
  primarySoft: string;
  primaryMuted: string;
  primaryBorder: string;
  onPrimary: string;
}

export interface LoveAccentPreset {
  id: LoveAccentPresetId;
  label: string;
  colors: LoveAccentColors;
}

function createPreset(id: LoveAccentPresetId, label: string, primary: string): LoveAccentPreset {
  return {
    id,
    label,
    colors: deriveAccent(primary, 'light')
  };
}

export const LOVE_ACCENTS: readonly LoveAccentPreset[] = [
  createPreset('wine', 'Vinho', '#7A3148'),
  createPreset('pink', 'Rosa', '#B8326A'),
  createPreset('purple', 'Roxo', '#6741A5'),
  createPreset('blue', 'Azul', '#2F5F91'),
  createPreset('green', 'Verde', '#376B5A'),
  createPreset('coral', 'Coral', '#B94F49'),
  createPreset('lavender', 'Lavanda', '#7655A6'),
  createPreset('red', 'Vermelho', '#A93642'),
  createPreset('deep-blue', 'Azul profundo', '#304A78')
] as const;

const STORAGE_KEY = 'love-jt/personal-accent-v1';
const CUSTOM_COLOR_STORAGE_KEY = 'love-jt/custom-accent-v1';
const APPEARANCE_STORAGE_KEY = 'love-jt/appearance-v1';
const DARK_BACKGROUND_STORAGE_KEY = 'love-jt/dark-background-v1';
const APP_BACKGROUND_STORAGE_KEY = 'love-jt/app-background-v1';
const HOME_CARD_STORAGE_KEY = 'love-jt/filled-home-card-v1';
const PROFILE_GALLERY_LAYOUT_STORAGE_KEY = 'love-jt/profile-gallery-layout-v1';
const DEFAULT_PRESET = LOVE_ACCENTS[0];
const DEFAULT_CUSTOM_COLOR = '#A94262';
const DEFAULT_APP_BACKGROUND = '#FFFFFF';

interface RgbColor {
  red: number;
  green: number;
  blue: number;
}

interface LoveThemeValue {
  presetId: LoveAccentSelectionId;
  accent: LoveAccentColors;
  appearanceMode: AppearanceMode;
  resolvedAppearance: ResolvedAppearance;
  darkBackgroundStyle: DarkBackgroundStyle;
  appBackgroundColor: string;
  resolvedAppBackgroundColor: string;
  appBackgroundForeground: string;
  customColor: string;
  isHomeCardFilled: boolean;
  profileGalleryLayout: ProfileGalleryLayout;
  appearancePreferences: AccountAppearancePreferences;
  hydrateAccountPreferences: (userId: string, preferences: AccountAppearancePreferences) => void;
  setAppearanceMode: (mode: AppearanceMode) => void;
  setDarkBackgroundStyle: (style: DarkBackgroundStyle) => void;
  setAppBackgroundColor: (color: string) => void;
  setCustomColor: (color: string) => void;
  setPreset: (presetId: LoveAccentPresetId) => void;
  setHomeCardFilled: (isFilled: boolean) => void;
  setProfileGalleryLayout: (layout: ProfileGalleryLayout) => void;
  presets: readonly LoveAccentPreset[];
}

const LoveThemeContext = createContext<LoveThemeValue>({
  presetId: DEFAULT_PRESET.id,
  accent: DEFAULT_PRESET.colors,
  appearanceMode: 'system',
  resolvedAppearance: 'light',
  darkBackgroundStyle: 'dark',
  appBackgroundColor: DEFAULT_APP_BACKGROUND,
  resolvedAppBackgroundColor: DEFAULT_APP_BACKGROUND,
  appBackgroundForeground: readableForegroundFor(DEFAULT_APP_BACKGROUND),
  customColor: DEFAULT_CUSTOM_COLOR,
  isHomeCardFilled: false,
  profileGalleryLayout: 'dynamic',
  appearancePreferences: {
    appearanceMode: 'system',
    darkBackgroundStyle: 'dark',
    appBackgroundColor: DEFAULT_APP_BACKGROUND,
    presetId: DEFAULT_PRESET.id,
    customColor: DEFAULT_CUSTOM_COLOR,
    isHomeCardFilled: false,
    profileGalleryLayout: 'dynamic'
  },
  hydrateAccountPreferences: () => undefined,
  setAppearanceMode: () => undefined,
  setDarkBackgroundStyle: () => undefined,
  setAppBackgroundColor: () => undefined,
  setCustomColor: () => undefined,
  setPreset: () => undefined,
  setHomeCardFilled: () => undefined,
  setProfileGalleryLayout: () => undefined,
  presets: LOVE_ACCENTS
});

function isPresetId(value: string | null | undefined): value is LoveAccentPresetId {
  return LOVE_ACCENTS.some((preset) => preset.id === value);
}

function isAccentSelectionId(value: string | null | undefined): value is LoveAccentSelectionId {
  return value === 'custom' || isPresetId(value);
}

function isAppearanceMode(value: string | null | undefined): value is AppearanceMode {
  return value === 'light' || value === 'dark' || value === 'system';
}

function isDarkBackgroundStyle(value: string | null | undefined): value is DarkBackgroundStyle {
  return value === 'black' || value === 'dark' || value === 'gray';
}

function isProfileGalleryLayout(value: string | null | undefined): value is ProfileGalleryLayout {
  return value === 'dynamic' || value === 'grid';
}

function normalizeHexColor(value: string | null) {
  if (!value || !/^#[0-9a-f]{6}$/i.test(value)) return null;
  return value.toUpperCase();
}

function hexToRgb(value: string): RgbColor {
  return {
    red: Number.parseInt(value.slice(1, 3), 16),
    green: Number.parseInt(value.slice(3, 5), 16),
    blue: Number.parseInt(value.slice(5, 7), 16)
  };
}

function rgbToHex({ red, green, blue }: RgbColor) {
  const channel = (value: number) => Math.round(value).toString(16).padStart(2, '0');
  return `#${channel(red)}${channel(green)}${channel(blue)}`.toUpperCase();
}

function mixHex(first: string, second: string, secondWeight: number) {
  const from = hexToRgb(first);
  const to = hexToRgb(second);
  return rgbToHex({
    red: from.red + (to.red - from.red) * secondWeight,
    green: from.green + (to.green - from.green) * secondWeight,
    blue: from.blue + (to.blue - from.blue) * secondWeight
  });
}

function relativeLuminance(value: string) {
  const rgb = hexToRgb(value);
  const linearChannel = (channel: number) => {
    const normalized = channel / 255;
    return normalized <= 0.04045
      ? normalized / 12.92
      : ((normalized + 0.055) / 1.055) ** 2.4;
  };
  return (
    linearChannel(rgb.red) * 0.2126
    + linearChannel(rgb.green) * 0.7152
    + linearChannel(rgb.blue) * 0.0722
  );
}

function contrastRatio(first: string, second: string) {
  const lighter = Math.max(relativeLuminance(first), relativeLuminance(second));
  const darker = Math.min(relativeLuminance(first), relativeLuminance(second));
  return (lighter + 0.05) / (darker + 0.05);
}

function ensureAccentContrast(primary: string, appearance: ResolvedAppearance) {
  const surface = appearance === 'dark' ? '#0B0B0D' : '#FCFCFD';
  let adjusted = primary;

  for (let step = 1; contrastRatio(adjusted, '#FFFFFF') < 4.5 && step <= 40; step += 1) {
    adjusted = mixHex(primary, '#171B22', step * 0.025);
  }

  if (appearance === 'dark') {
    const darkEnoughForWhiteText = adjusted;
    for (let step = 1; contrastRatio(adjusted, surface) < 4 && step <= 40; step += 1) {
      adjusted = mixHex(darkEnoughForWhiteText, '#FFFFFF', step * 0.025);
    }
  }
  return adjusted;
}

function deriveAccent(primarySource: string, appearance: ResolvedAppearance): LoveAccentColors {
  const primary = ensureAccentContrast(primarySource, appearance);
  const isDark = appearance === 'dark';

  return {
    primary,
    primaryPressed: mixHex(primary, isDark ? '#101012' : '#171B22', isDark ? 0.1 : 0.16),
    primarySoft: mixHex(primary, isDark ? '#151517' : '#FCFCFD', isDark ? 0.76 : 0.86),
    primaryMuted: mixHex(primary, isDark ? '#FFFFFF' : '#FCFCFD', isDark ? 0.28 : 0.38),
    primaryBorder: mixHex(primary, isDark ? '#101012' : '#171B22', isDark ? 0.06 : 0.14),
    onPrimary: '#FFFFFF'
  };
}

function readStoredAccentSelection() {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    return isAccentSelectionId(stored) ? stored : DEFAULT_PRESET.id;
  } catch {
    return DEFAULT_PRESET.id;
  }
}

function readStoredCustomColor() {
  try {
    return normalizeHexColor(window.localStorage.getItem(CUSTOM_COLOR_STORAGE_KEY)) ?? DEFAULT_CUSTOM_COLOR;
  } catch {
    return DEFAULT_CUSTOM_COLOR;
  }
}

function readStoredAppearanceMode() {
  try {
    const stored = window.localStorage.getItem(APPEARANCE_STORAGE_KEY);
    return isAppearanceMode(stored) ? stored : 'system';
  } catch {
    return 'system';
  }
}

function readSystemAppearance(): ResolvedAppearance {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-color-scheme: dark)').matches
    ? 'dark'
    : 'light';
}

function readStoredHomeCardPreference() {
  try {
    return window.localStorage.getItem(HOME_CARD_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

function readStoredProfileGalleryLayout(): ProfileGalleryLayout {
  try {
    const stored = window.localStorage.getItem(PROFILE_GALLERY_LAYOUT_STORAGE_KEY);
    return isProfileGalleryLayout(stored) ? stored : 'dynamic';
  } catch {
    return 'dynamic';
  }
}

function readStoredDarkBackgroundStyle(): DarkBackgroundStyle {
  try {
    const stored = window.localStorage.getItem(DARK_BACKGROUND_STORAGE_KEY);
    return isDarkBackgroundStyle(stored) ? stored : 'dark';
  } catch {
    return 'dark';
  }
}

function readStoredAppBackgroundColor() {
  try {
    return normalizeHexColor(window.localStorage.getItem(APP_BACKGROUND_STORAGE_KEY)) ?? DEFAULT_APP_BACKGROUND;
  } catch {
    return DEFAULT_APP_BACKGROUND;
  }
}

function resolveAppBackgroundColor(
  color: string,
  appearance: ResolvedAppearance,
  darkStyle: DarkBackgroundStyle
) {
  if (color !== DEFAULT_APP_BACKGROUND || appearance === 'light') return color;
  if (darkStyle === 'black') return '#000000';
  if (darkStyle === 'gray') return '#161719';
  return '#0B0B0D';
}

export interface AccountAppearancePreferences {
  appearanceMode: AppearanceMode;
  darkBackgroundStyle: DarkBackgroundStyle;
  appBackgroundColor: string;
  presetId: LoveAccentSelectionId;
  customColor: string;
  isHomeCardFilled: boolean;
  profileGalleryLayout: ProfileGalleryLayout;
}

const ACCOUNT_CACHE_KEY = 'love-jt/account-appearance-v1';

export function readAccountAppearancePreferences(userId: string): AccountAppearancePreferences | null {
  try {
    const value = JSON.parse(window.localStorage.getItem(`${ACCOUNT_CACHE_KEY}:${userId}`) ?? 'null') as Partial<AccountAppearancePreferences> | null;
    const appearanceMode = value?.appearanceMode;
    const darkBackgroundStyle = value?.darkBackgroundStyle;
    const presetId = value?.presetId;
    const customColor = normalizeHexColor(value?.customColor ?? null);
    const appBackgroundColor = normalizeHexColor(value?.appBackgroundColor ?? null);
    if (value && isAppearanceMode(appearanceMode) && isAccentSelectionId(presetId)) {
      return {
        appearanceMode,
        darkBackgroundStyle: isDarkBackgroundStyle(darkBackgroundStyle) ? darkBackgroundStyle : 'dark',
        appBackgroundColor: appBackgroundColor ?? DEFAULT_APP_BACKGROUND,
        presetId,
        customColor: customColor ?? DEFAULT_CUSTOM_COLOR,
        isHomeCardFilled: value.isHomeCardFilled === true,
        profileGalleryLayout: isProfileGalleryLayout(value.profileGalleryLayout)
          ? value.profileGalleryLayout
          : 'dynamic'
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function cacheAccountAppearancePreferences(userId: string, preferences: AccountAppearancePreferences) {
  try {
    window.localStorage.setItem(`${ACCOUNT_CACHE_KEY}:${userId}`, JSON.stringify(preferences));
    window.localStorage.setItem(APPEARANCE_STORAGE_KEY, preferences.appearanceMode);
    window.localStorage.setItem(DARK_BACKGROUND_STORAGE_KEY, preferences.darkBackgroundStyle);
    window.localStorage.setItem(APP_BACKGROUND_STORAGE_KEY, preferences.appBackgroundColor);
    window.localStorage.setItem(STORAGE_KEY, preferences.presetId);
    window.localStorage.setItem(CUSTOM_COLOR_STORAGE_KEY, preferences.customColor);
    window.localStorage.setItem(HOME_CARD_STORAGE_KEY, String(preferences.isHomeCardFilled));
    window.localStorage.setItem(PROFILE_GALLERY_LAYOUT_STORAGE_KEY, preferences.profileGalleryLayout);
  } catch {
    // The in-memory preference remains usable when storage is unavailable.
  }
}

export function LoveThemeProvider({ children }: PropsWithChildren) {
  const [presetId, setPresetId] = useState<LoveAccentSelectionId>(readStoredAccentSelection);
  const [customColor, setCustomColorValue] = useState(readStoredCustomColor);
  const [appearanceMode, setAppearanceModeValue] = useState<AppearanceMode>(readStoredAppearanceMode);
  const [darkBackgroundStyle, setDarkBackgroundStyleValue] = useState<DarkBackgroundStyle>(readStoredDarkBackgroundStyle);
  const [appBackgroundColor, setAppBackgroundColorValue] = useState(readStoredAppBackgroundColor);
  const [systemAppearance, setSystemAppearance] = useState<ResolvedAppearance>(readSystemAppearance);
  const [isHomeCardFilled, setIsHomeCardFilled] = useState(readStoredHomeCardPreference);
  const [profileGalleryLayout, setProfileGalleryLayoutValue] = useState<ProfileGalleryLayout>(readStoredProfileGalleryLayout);
  const resolvedAppearance = appearanceMode === 'system' ? systemAppearance : appearanceMode;
  const preset = LOVE_ACCENTS.find((item) => item.id === presetId) ?? DEFAULT_PRESET;
  const primarySource = presetId === 'custom' ? customColor : preset.colors.primary;
  const accent = useMemo(
    () => deriveAccent(primarySource, resolvedAppearance),
    [primarySource, resolvedAppearance]
  );
  const resolvedAppBackgroundColor = useMemo(
    () => resolveAppBackgroundColor(appBackgroundColor, resolvedAppearance, darkBackgroundStyle),
    [appBackgroundColor, darkBackgroundStyle, resolvedAppearance]
  );
  const appBackgroundForeground = useMemo(
    () => readableForegroundFor(resolvedAppBackgroundColor),
    [resolvedAppBackgroundColor]
  );
  const appearancePreferences = useMemo<AccountAppearancePreferences>(() => ({
    appearanceMode,
    darkBackgroundStyle,
    appBackgroundColor,
    presetId,
    customColor,
    isHomeCardFilled,
    profileGalleryLayout
  }), [appearanceMode, appBackgroundColor, customColor, darkBackgroundStyle, isHomeCardFilled, presetId, profileGalleryLayout]);

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return undefined;
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    const updateSystemAppearance = (event: MediaQueryListEvent | MediaQueryList) => {
      setSystemAppearance(event.matches ? 'dark' : 'light');
    };
    updateSystemAppearance(mediaQuery);
    mediaQuery.addEventListener('change', updateSystemAppearance);
    return () => mediaQuery.removeEventListener('change', updateSystemAppearance);
  }, []);

  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.appearance = resolvedAppearance;
    root.dataset.darkBackground = darkBackgroundStyle;
    root.style.setProperty('--color-primary', accent.primary);
    root.style.setProperty('--color-primary-pressed', accent.primaryPressed);
    root.style.setProperty('--color-primary-soft', accent.primarySoft);
    root.style.setProperty('--color-primary-muted', accent.primaryMuted);
    root.style.setProperty('--color-primary-border', accent.primaryBorder);
    root.style.setProperty('--color-on-primary', accent.onPrimary);
    root.style.setProperty('--app-background-color', resolvedAppBackgroundColor);
    root.style.setProperty('--app-background-foreground', appBackgroundForeground);

  }, [accent, appBackgroundForeground, darkBackgroundStyle, resolvedAppBackgroundColor, resolvedAppearance]);

  const hydrateAccountPreferences = useCallback((userId: string, preferences: AccountAppearancePreferences) => {
    setAppearanceModeValue(preferences.appearanceMode);
    setDarkBackgroundStyleValue(preferences.darkBackgroundStyle);
    setAppBackgroundColorValue(preferences.appBackgroundColor);
    setPresetId(preferences.presetId);
    setCustomColorValue(preferences.customColor);
    setIsHomeCardFilled(preferences.isHomeCardFilled);
    setProfileGalleryLayoutValue(preferences.profileGalleryLayout);
    cacheAccountAppearancePreferences(userId, preferences);
  }, []);

  const setAppearanceMode = useCallback((mode: AppearanceMode) => {
    setAppearanceModeValue(mode);
    try {
      window.localStorage.setItem(APPEARANCE_STORAGE_KEY, mode);
    } catch {
      // Keep the preference for this session if storage is unavailable.
    }
  }, []);

  const setDarkBackgroundStyle = useCallback((style: DarkBackgroundStyle) => {
    setDarkBackgroundStyleValue(style);
    try {
      window.localStorage.setItem(DARK_BACKGROUND_STORAGE_KEY, style);
    } catch {
      // Keep the preference for this session if storage is unavailable.
    }
  }, []);

  const setAppBackgroundColor = useCallback((color: string) => {
    const validColor = normalizeHexColor(color);
    if (!validColor) return;
    setAppBackgroundColorValue(validColor);
    try {
      window.localStorage.setItem(APP_BACKGROUND_STORAGE_KEY, validColor);
    } catch {
      // Keep the preference for this session if storage is unavailable.
    }
  }, []);

  const setPreset = useCallback((nextPreset: LoveAccentPresetId) => {
    setPresetId(nextPreset);
    try {
      window.localStorage.setItem(STORAGE_KEY, nextPreset);
    } catch {
      // Keep the preference for this session if storage is unavailable.
    }
  }, []);

  const setCustomColor = useCallback((nextColor: string) => {
    const validColor = normalizeHexColor(nextColor);
    if (!validColor) return;
    setCustomColorValue(validColor);
    setPresetId('custom');
    try {
      window.localStorage.setItem(CUSTOM_COLOR_STORAGE_KEY, validColor);
      window.localStorage.setItem(STORAGE_KEY, 'custom');
    } catch {
      // Keep the preference for this session if storage is unavailable.
    }
  }, []);

  const setHomeCardFilled = useCallback((isFilled: boolean) => {
    setIsHomeCardFilled(isFilled);
    try {
      window.localStorage.setItem(HOME_CARD_STORAGE_KEY, String(isFilled));
    } catch {
      // Keep the preference for this session if storage is unavailable.
    }
  }, []);

  const setProfileGalleryLayout = useCallback((layout: ProfileGalleryLayout) => {
    setProfileGalleryLayoutValue(layout);
    try {
      window.localStorage.setItem(PROFILE_GALLERY_LAYOUT_STORAGE_KEY, layout);
    } catch {
      // Keep the preference for this session if storage is unavailable.
    }
  }, []);

  const value = useMemo<LoveThemeValue>(
    () => ({
      presetId,
      accent,
      appearanceMode,
      resolvedAppearance,
      darkBackgroundStyle,
      appBackgroundColor,
      resolvedAppBackgroundColor,
      appBackgroundForeground,
      customColor,
      isHomeCardFilled,
      profileGalleryLayout,
      appearancePreferences,
      hydrateAccountPreferences,
      setAppearanceMode,
      setDarkBackgroundStyle,
      setAppBackgroundColor,
      setCustomColor,
      setPreset,
      setHomeCardFilled,
      setProfileGalleryLayout,
      presets: LOVE_ACCENTS
    }),
    [
      accent,
      appearancePreferences,
      appearanceMode,
      appBackgroundColor,
      appBackgroundForeground,
      customColor,
      darkBackgroundStyle,
      isHomeCardFilled,
      hydrateAccountPreferences,
      presetId,
      profileGalleryLayout,
      resolvedAppBackgroundColor,
      resolvedAppearance,
      setAppearanceMode,
      setAppBackgroundColor,
      setDarkBackgroundStyle,
      setCustomColor,
      setHomeCardFilled,
      setProfileGalleryLayout,
      setPreset
    ]
  );

  return <LoveThemeContext.Provider value={value}>{children}</LoveThemeContext.Provider>;
}

export function useLoveTheme() {
  return useContext(LoveThemeContext);
}
