import type { ThemeMode } from '@/theme';

export const ONBOARDING_TOTAL_STEPS = 1;

export const THEME_MODES: Array<{ id: ThemeMode; label: string }> = [
  { id: 'light', label: 'Light' },
  { id: 'dark', label: 'Dark' },
  { id: 'amoled', label: 'AMOLED' },
  { id: 'system', label: 'System' },
];