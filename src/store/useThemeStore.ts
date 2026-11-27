import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import type { AccentPaletteId, ThemeMode } from '@/theme/tokens';

interface ThemeStoreState {
  mode: ThemeMode;
  accentId: AccentPaletteId;
  setMode: (mode: ThemeMode) => void;
  setAccentId: (accentId: AccentPaletteId) => void;
}

export const useThemeStore = create<ThemeStoreState>()(
  persist(
    (set) => ({
      mode: 'system',
      accentId: 'emerald',
      setMode: (mode) => set({ mode }),
      setAccentId: (accentId) => set({ accentId }),
    }),
    {
      name: 'opensms-theme-prefs',
      storage: createJSONStorage(() => AsyncStorage),
    }
  )
);
