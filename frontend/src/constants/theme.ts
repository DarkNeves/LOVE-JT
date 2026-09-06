export type LoveAccentPresetId = 'wine' | 'pink' | 'purple' | 'blue' | 'green';

export interface LoveAccentColors {
  primary: string;
  primaryPressed: string;
  primarySoft: string;
  primaryMuted: string;
  primaryBorder: string;
  selected: string;
  onPrimary: string;
}

export interface LoveAccentPreset {
  id: LoveAccentPresetId;
  label: string;
  colors: LoveAccentColors;
}

export const LOVE_JT_ACCENT_PRESETS: readonly LoveAccentPreset[] = [
  {
    id: 'wine',
    label: 'Vinho',
    colors: {
      primary: '#7A3148',
      primaryPressed: '#64283B',
      primarySoft: '#F5E4E8',
      primaryMuted: '#A66F7E',
      primaryBorder: '#64283B',
      selected: '#7A3148',
      onPrimary: '#FFFFFF',
    },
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
      selected: '#B8326A',
      onPrimary: '#FFFFFF',
    },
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
      selected: '#6741A5',
      onPrimary: '#FFFFFF',
    },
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
      selected: '#2F5F91',
      onPrimary: '#FFFFFF',
    },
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
      selected: '#376B5A',
      onPrimary: '#FFFFFF',
    },
  },
] as const;

export const DEFAULT_LOVE_JT_ACCENT = LOVE_JT_ACCENT_PRESETS[0];

// Default-only compatibility export for legacy surfaces not yet theme-aware.
export const LOVE_JT_COLORS = {
  primaryAction: DEFAULT_LOVE_JT_ACCENT.colors.primary,
  primaryActionBorder: DEFAULT_LOVE_JT_ACCENT.colors.primaryBorder,
  primaryActionDisabled: DEFAULT_LOVE_JT_ACCENT.colors.primaryMuted,
  primaryActionDisabledBorder: DEFAULT_LOVE_JT_ACCENT.colors.primaryMuted,
  primaryActionLoading: DEFAULT_LOVE_JT_ACCENT.colors.primaryPressed,
  onPrimary: DEFAULT_LOVE_JT_ACCENT.colors.onPrimary,
} as const;
