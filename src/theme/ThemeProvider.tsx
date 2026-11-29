import { DarkTheme, DefaultTheme, ThemeProvider as NavThemeProvider } from 'expo-router';
import * as SystemUI from 'expo-system-ui';
import { vars } from 'nativewind';
import React, { createContext, useContext, useEffect, useMemo } from 'react';
import { useColorScheme, View } from 'react-native';

import { useThemeStore } from '@/store/useThemeStore';

import {
  type AccentPaletteId,
  type AppTheme,
  buildTheme,
  type ResolvedThemeMode,
  type ThemeMode,
} from './tokens';

interface ThemeContextValue {
  theme: AppTheme;
  mode: ThemeMode;
  resolvedMode: ResolvedThemeMode;
  accentId: AccentPaletteId;
  setMode: (mode: ThemeMode) => void;
  setAccentId: (accentId: AccentPaletteId) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function AppThemeProvider({ children }: { children: React.ReactNode }) {
  const systemScheme = useColorScheme();
  const mode = useThemeStore((s) => s.mode);
  const accentId = useThemeStore((s) => s.accentId);
  const setMode = useThemeStore((s) => s.setMode);
  const setAccentId = useThemeStore((s) => s.setAccentId);

  const resolvedMode: ResolvedThemeMode = useMemo(() => {
    if (mode === 'system') {
      return systemScheme === 'dark' ? 'dark' : 'light';
    }
    return mode;
  }, [mode, systemScheme]);

  const theme = useMemo(() => buildTheme(resolvedMode, accentId), [resolvedMode, accentId]);

  const cssVars = useMemo(
    () =>
      vars({
        '--color-bg': theme.colors.background,
        '--color-surface': theme.colors.surface,
        '--color-elevated': theme.colors.surfaceElevated,
        '--color-surface-muted': theme.colors.surfaceMuted,
        '--color-border': theme.colors.border,
        '--color-border-strong': theme.colors.borderStrong,
        '--color-text': theme.colors.text,
        '--color-text-secondary': theme.colors.textSecondary,
        '--color-text-muted': theme.colors.textMuted,
        '--color-primary': theme.colors.primary,
        '--color-primary-muted': theme.colors.primaryMuted,
        '--color-on-primary': theme.colors.onPrimary,
        '--color-positive': theme.colors.positive,
        '--color-positive-muted': theme.colors.positiveMuted,
        '--color-negative': theme.colors.negative,
        '--color-negative-muted': theme.colors.negativeMuted,
        '--color-warning': theme.colors.warning,
        '--color-warning-muted': theme.colors.warningMuted,
      }),
    [theme]
  );

  useEffect(() => {
    SystemUI.setBackgroundColorAsync(theme.colors.background).catch(() => {});
  }, [theme.colors.background]);

  const navTheme = useMemo(() => {
    const base = theme.isDark ? DarkTheme : DefaultTheme;
    return {
      ...base,
      colors: {
        ...base.colors,
        primary: theme.colors.primary,
        background: theme.colors.background,
        card: theme.colors.surface,
        text: theme.colors.text,
        border: theme.colors.border,
        notification: theme.colors.primary,
      },
    };
  }, [theme]);

  const value = useMemo<ThemeContextValue>(
    () => ({
      theme,
      mode,
      resolvedMode,
      accentId,
      setMode,
      setAccentId,
    }),
    [theme, mode, resolvedMode, accentId, setMode, setAccentId]
  );

  return (
    <ThemeContext.Provider value={value}>
      <NavThemeProvider value={navTheme}>
        <View style={[{ flex: 1 }, cssVars]}>{children}</View>
      </NavThemeProvider>
    </ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useTheme must be used inside AppThemeProvider');
  }
  return ctx;
}
