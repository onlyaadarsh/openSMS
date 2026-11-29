import { Platform } from 'react-native';

export type ThemeMode = 'light' | 'dark' | 'amoled' | 'system';
export type ResolvedThemeMode = 'light' | 'dark' | 'amoled';
export type AccentPaletteId =
  | 'volt'
  | 'emerald'
  | 'cobalt'
  | 'violet'
  | 'amber'
  | 'monochrome';

export interface AccentDefinition {
  id: AccentPaletteId;
  label: string;
  swatch: string;
  light: {
    primary: string;
    primaryMuted: string;
    onPrimary: string;
  };
  dark: {
    primary: string;
    primaryMuted: string;
    onPrimary: string;
  };
}

export const ACCENT_PALETTES: Record<AccentPaletteId, AccentDefinition> = {
  volt: {
    id: 'volt',
    label: 'Volt',
    swatch: '#C4F536',
    light: {
      primary: '#4D7C0F',
      primaryMuted: 'rgba(132, 204, 22, 0.16)',
      onPrimary: '#FFFFFF',
    },
    dark: {
      primary: '#C4F536',
      primaryMuted: 'rgba(196, 245, 54, 0.16)',
      onPrimary: '#090B06',
    },
  },
  emerald: {
    id: 'emerald',
    label: 'Emerald',
    swatch: '#10B981',
    light: {
      primary: '#059669',
      primaryMuted: 'rgba(5, 150, 105, 0.12)',
      onPrimary: '#FFFFFF',
    },
    dark: {
      primary: '#10B981',
      primaryMuted: 'rgba(16, 185, 129, 0.16)',
      onPrimary: '#032016',
    },
  },
  cobalt: {
    id: 'cobalt',
    label: 'Cobalt',
    swatch: '#3B82F6',
    light: {
      primary: '#2563EB',
      primaryMuted: 'rgba(37, 99, 235, 0.12)',
      onPrimary: '#FFFFFF',
    },
    dark: {
      primary: '#60A5FA',
      primaryMuted: 'rgba(96, 165, 250, 0.16)',
      onPrimary: '#08172E',
    },
  },
  violet: {
    id: 'violet',
    label: 'Violet',
    swatch: '#8B5CF6',
    light: {
      primary: '#7C3AED',
      primaryMuted: 'rgba(124, 58, 237, 0.12)',
      onPrimary: '#FFFFFF',
    },
    dark: {
      primary: '#A78BFA',
      primaryMuted: 'rgba(167, 139, 250, 0.16)',
      onPrimary: '#190B36',
    },
  },
  amber: {
    id: 'amber',
    label: 'Amber',
    swatch: '#F59E0B',
    light: {
      primary: '#D97706',
      primaryMuted: 'rgba(217, 119, 6, 0.12)',
      onPrimary: '#FFFFFF',
    },
    dark: {
      primary: '#FBBF24',
      primaryMuted: 'rgba(251, 191, 36, 0.16)',
      onPrimary: '#261702',
    },
  },
  monochrome: {
    id: 'monochrome',
    label: 'Mono',
    swatch: '#52525B',
    light: {
      primary: '#18181B',
      primaryMuted: 'rgba(24, 24, 27, 0.08)',
      onPrimary: '#FFFFFF',
    },
    dark: {
      primary: '#F4F4F5',
      primaryMuted: 'rgba(244, 244, 245, 0.14)',
      onPrimary: '#09090B',
    },
  },
};

export interface SurfacePalette {
  background: string;
  surface: string;
  surfaceElevated: string;
  surfaceMuted: string;
  border: string;
  borderStrong: string;
  text: string;
  textSecondary: string;
  textMuted: string;
  positive: string;
  positiveMuted: string;
  negative: string;
  negativeMuted: string;
  warning: string;
  warningMuted: string;
}

const SURFACES: Record<ResolvedThemeMode, SurfacePalette> = {
  light: {
    background: '#FAFAFA',
    surface: '#FFFFFF',
    surfaceElevated: '#F4F4F5',
    surfaceMuted: '#EFEFF1',
    border: '#E4E4E7',
    borderStrong: '#D4D4D8',
    text: '#09090B',
    textSecondary: '#52525B',
    textMuted: '#71717A',
    positive: '#059669',
    positiveMuted: 'rgba(5, 150, 105, 0.10)',
    negative: '#DC2626',
    negativeMuted: 'rgba(220, 38, 38, 0.10)',
    warning: '#D97706',
    warningMuted: 'rgba(217, 119, 6, 0.12)',
  },
  dark: {
    background: '#0D0F0D',
    surface: '#151814',
    surfaceElevated: '#1C201B',
    surfaceMuted: '#242922',
    border: '#252A23',
    borderStrong: '#343B31',
    text: '#F5F7F4',
    textSecondary: '#A3A8A0',
    textMuted: '#727870',
    positive: '#34D399',
    positiveMuted: 'rgba(52, 211, 153, 0.14)',
    negative: '#F87171',
    negativeMuted: 'rgba(248, 113, 113, 0.14)',
    warning: '#FBBF24',
    warningMuted: 'rgba(251, 191, 36, 0.14)',
  },
  amoled: {
    background: '#000000',
    surface: '#0A0C0A',
    surfaceElevated: '#131612',
    surfaceMuted: '#1A1E19',
    border: '#1E221D',
    borderStrong: '#2D332B',
    text: '#FAFAFA',
    textSecondary: '#A1A69F',
    textMuted: '#70756E',
    positive: '#34D399',
    positiveMuted: 'rgba(52, 211, 153, 0.15)',
    negative: '#F87171',
    negativeMuted: 'rgba(248, 113, 113, 0.15)',
    warning: '#FBBF24',
    warningMuted: 'rgba(251, 191, 36, 0.15)',
  },
};

export interface AppTheme {
  mode: ResolvedThemeMode;
  isDark: boolean;
  accentId: AccentPaletteId;
  colors: SurfacePalette & {
    primary: string;
    primaryMuted: string;
    onPrimary: string;
  };
  spacing: {
    xs: number;
    sm: number;
    md: number;
    lg: number;
    xl: number;
    xxl: number;
  };
  radius: {
    sm: number;
    md: number;
    lg: number;
    xl: number;
    full: number;
  };
  fonts: {
    sans: string;
    mono: string;
  };
}

export function buildTheme(
  resolvedMode: ResolvedThemeMode,
  accentId: AccentPaletteId
): AppTheme {
  const surface = SURFACES[resolvedMode];
  const accentDef = ACCENT_PALETTES[accentId];
  const accent = resolvedMode === 'light' ? accentDef.light : accentDef.dark;

  return {
    mode: resolvedMode,
    isDark: resolvedMode !== 'light',
    accentId,
    colors: {
      ...surface,
      ...accent,
    },
    spacing: {
      xs: 4,
      sm: 8,
      md: 12,
      lg: 16,
      xl: 24,
      xxl: 32,
    },
    radius: {
      sm: 8,
      md: 12,
      lg: 16,
      xl: 20,
      full: 9999,
    },
    fonts: {
      sans: Platform.select({ ios: 'System', android: 'sans-serif', default: 'System' }) ?? 'System',
      mono:
        Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' }) ?? 'monospace',
    },
  };
}
