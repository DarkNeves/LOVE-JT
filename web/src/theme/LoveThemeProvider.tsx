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

export type AppearanceMode = 'light' | 'dark' | 'system';
export type ResolvedAppearance = Exclude<AppearanceMode, 'system'>;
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
const HOME_CARD_STORAGE_KEY = 'love-jt/filled-home-card-v1';
const DEFAULT_PRESET = LOVE_ACCENTS[0];
const DEFAULT_CUSTOM_COLOR = '#A94262';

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
  customColor: string;
  isHomeCardFilled: boolean;
  setAppearanceMode: (mode: AppearanceMode) => void;
  setCustomColor: (color: string) => void;
  setPreset: (presetId: LoveAccentPresetId) => void;
  setHomeCardFilled: (isFilled: boolean) => void;
  presets: readonly LoveAccentPreset[];
}

const LoveThemeContext = createContext<LoveThemeValue>({
  presetId: DEFAULT_PRESET.id,
  accent: DEFAULT_PRESET.colors,
  appearanceMode: 'system',
  resolvedAppearance: 'light',
  customColor: DEFAULT_CUSTOM_COLOR,
  isHomeCardFilled: false,
  setAppearanceMode: () => undefined,
  setCustomColor: () => undefined,
  setPreset: () => undefined,
  setHomeCardFilled: () => undefined,
  presets: LOVE_ACCENTS
});

function isPresetId(value: string | null): value is LoveAccentPresetId {
  return LOVE_ACCENTS.some((preset) => preset.id === value);
}

function isAccentSelectionId(value: string | null): value is LoveAccentSelectionId {
  return value === 'custom' || isPresetId(value);
}

function isAppearanceMode(value: string | null): value is AppearanceMode {
  return value === 'light' || value === 'dark' || value === 'system';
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
  const surface = appearance === 'dark' ? '#121012' : '#FFFDFC';
  let adjusted = primary;

  for (let step = 1; contrastRatio(adjusted, '#FFFFFF') < 4.5 && step <= 40; step += 1) {
    adjusted = mixHex(primary, '#151012', step * 0.025);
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
    primaryPressed: mixHex(primary, '#130D0F', isDark ? 0.1 : 0.16),
    primarySoft: mixHex(primary, isDark ? '#191517' : '#FFFDFC', isDark ? 0.76 : 0.86),
    primaryMuted: mixHex(primary, isDark ? '#FFFFFF' : '#FFFDFC', isDark ? 0.28 : 0.38),
    primaryBorder: mixHex(primary, '#130D0F', isDark ? 0.06 : 0.14),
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

export function LoveThemeProvider({ children }: PropsWithChildren) {
  const [presetId, setPresetId] = useState<LoveAccentSelectionId>(readStoredAccentSelection);
  const [customColor, setCustomColorValue] = useState(readStoredCustomColor);
  const [appearanceMode, setAppearanceModeValue] = useState<AppearanceMode>(readStoredAppearanceMode);
  const [systemAppearance, setSystemAppearance] = useState<ResolvedAppearance>(readSystemAppearance);
  const [isHomeCardFilled, setIsHomeCardFilled] = useState(readStoredHomeCardPreference);
  const resolvedAppearance = appearanceMode === 'system' ? systemAppearance : appearanceMode;
  const preset = LOVE_ACCENTS.find((item) => item.id === presetId) ?? DEFAULT_PRESET;
  const primarySource = presetId === 'custom' ? customColor : preset.colors.primary;
  const accent = useMemo(
    () => deriveAccent(primarySource, resolvedAppearance),
    [primarySource, resolvedAppearance]
  );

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
    root.style.setProperty('--color-primary', accent.primary);
    root.style.setProperty('--color-primary-pressed', accent.primaryPressed);
    root.style.setProperty('--color-primary-soft', accent.primarySoft);
    root.style.setProperty('--color-primary-muted', accent.primaryMuted);
    root.style.setProperty('--color-primary-border', accent.primaryBorder);
    root.style.setProperty('--color-on-primary', accent.onPrimary);

    let themeColor = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (!themeColor) {
      themeColor = document.createElement('meta');
      themeColor.name = 'theme-color';
      document.head.appendChild(themeColor);
    }
    themeColor.content = primarySource;
  }, [accent, primarySource, resolvedAppearance]);

  const setAppearanceMode = useCallback((mode: AppearanceMode) => {
    setAppearanceModeValue(mode);
    try {
      window.localStorage.setItem(APPEARANCE_STORAGE_KEY, mode);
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

  const value = useMemo<LoveThemeValue>(
    () => ({
      presetId,
      accent,
      appearanceMode,
      resolvedAppearance,
      customColor,
      isHomeCardFilled,
      setAppearanceMode,
      setCustomColor,
      setPreset,
      setHomeCardFilled,
      presets: LOVE_ACCENTS
    }),
    [
      accent,
      appearanceMode,
      customColor,
      isHomeCardFilled,
      presetId,
      resolvedAppearance,
      setAppearanceMode,
      setCustomColor,
      setHomeCardFilled,
      setPreset
    ]
  );

  return <LoveThemeContext.Provider value={value}>{children}</LoveThemeContext.Provider>;
}

export function useLoveTheme() {
  return useContext(LoveThemeContext);
}
