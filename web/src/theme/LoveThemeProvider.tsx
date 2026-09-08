import {
  createContext,
  type PropsWithChildren,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState
} from 'react';

export type LoveAccentPresetId = 'wine' | 'pink' | 'purple' | 'blue' | 'green';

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

export const LOVE_ACCENTS: readonly LoveAccentPreset[] = [
  {
    id: 'wine',
    label: 'Vinho',
    colors: {
      primary: '#7A3148',
      primaryPressed: '#64283B',
      primarySoft: '#F5E4E8',
      primaryMuted: '#A66F7E',
      primaryBorder: '#64283B',
      onPrimary: '#FFFFFF'
    }
  },
  {
    id: 'pink',
    label: 'Rosa',
    colors: {
      primary: '#B8326A',
      primaryPressed: '#962451',
      primarySoft: '#FBE4EE',
      primaryMuted: '#C9829F',
      primaryBorder: '#962451',
      onPrimary: '#FFFFFF'
    }
  },
  {
    id: 'purple',
    label: 'Roxo',
    colors: {
      primary: '#6741A5',
      primaryPressed: '#523285',
      primarySoft: '#EEE7FA',
      primaryMuted: '#9A83BD',
      primaryBorder: '#523285',
      onPrimary: '#FFFFFF'
    }
  },
  {
    id: 'blue',
    label: 'Azul',
    colors: {
      primary: '#2F5F91',
      primaryPressed: '#244B74',
      primarySoft: '#E4EEF8',
      primaryMuted: '#7597B8',
      primaryBorder: '#244B74',
      onPrimary: '#FFFFFF'
    }
  },
  {
    id: 'green',
    label: 'Verde',
    colors: {
      primary: '#376B5A',
      primaryPressed: '#295446',
      primarySoft: '#E4F1EC',
      primaryMuted: '#7FA294',
      primaryBorder: '#295446',
      onPrimary: '#FFFFFF'
    }
  }
] as const;

const STORAGE_KEY = 'love-jt/personal-accent-v1';
const HOME_CARD_STORAGE_KEY = 'love-jt/filled-home-card-v1';
const DEFAULT_PRESET = LOVE_ACCENTS[0];

interface LoveThemeValue {
  presetId: LoveAccentPresetId;
  accent: LoveAccentColors;
  isHomeCardFilled: boolean;
  setPreset: (presetId: LoveAccentPresetId) => void;
  setHomeCardFilled: (isFilled: boolean) => void;
  presets: readonly LoveAccentPreset[];
}

const LoveThemeContext = createContext<LoveThemeValue>({
  presetId: DEFAULT_PRESET.id,
  accent: DEFAULT_PRESET.colors,
  isHomeCardFilled: false,
  setPreset: () => undefined,
  setHomeCardFilled: () => undefined,
  presets: LOVE_ACCENTS
});

function isPresetId(value: string | null): value is LoveAccentPresetId {
  return LOVE_ACCENTS.some((preset) => preset.id === value);
}

function readStoredPreset() {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    return isPresetId(stored) ? stored : DEFAULT_PRESET.id;
  } catch {
    return DEFAULT_PRESET.id;
  }
}

function readStoredHomeCardPreference() {
  try {
    return window.localStorage.getItem(HOME_CARD_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function LoveThemeProvider({ children }: PropsWithChildren) {
  const [presetId, setPresetId] = useState<LoveAccentPresetId>(readStoredPreset);
  const [isHomeCardFilled, setIsHomeCardFilled] = useState(readStoredHomeCardPreference);
  const preset = LOVE_ACCENTS.find((item) => item.id === presetId) ?? DEFAULT_PRESET;

  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty('--color-primary', preset.colors.primary);
    root.style.setProperty('--color-primary-pressed', preset.colors.primaryPressed);
    root.style.setProperty('--color-primary-soft', preset.colors.primarySoft);
    root.style.setProperty('--color-primary-muted', preset.colors.primaryMuted);
    root.style.setProperty('--color-primary-border', preset.colors.primaryBorder);
    root.style.setProperty('--color-on-primary', preset.colors.onPrimary);
    let themeColor = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (!themeColor) {
      themeColor = document.createElement('meta');
      themeColor.name = 'theme-color';
      document.head.appendChild(themeColor);
    }
    themeColor.content = preset.colors.primary;
  }, [preset]);

  const setPreset = useCallback((nextPreset: LoveAccentPresetId) => {
    setPresetId(nextPreset);
    try {
      window.localStorage.setItem(STORAGE_KEY, nextPreset);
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
      accent: preset.colors,
      isHomeCardFilled,
      setPreset,
      setHomeCardFilled,
      presets: LOVE_ACCENTS
    }),
    [isHomeCardFilled, preset.colors, presetId, setHomeCardFilled, setPreset]
  );

  return <LoveThemeContext.Provider value={value}>{children}</LoveThemeContext.Provider>;
}

export function useLoveTheme() {
  return useContext(LoveThemeContext);
}
