import { create } from 'zustand';

import type { AppConfig, DeepPartial } from '../config/defaults';
import {
    applyLocalConfigOverrides,
    getCurrentConfig,
    initializeConfig,
    resetRemoteConfig,
} from '../config/remoteConfig';

interface ConfigStoreState {
  config: AppConfig;
  isSyncing: boolean;
  isHydrated: boolean;
  syncConfig: () => Promise<void>;
  overrideLocally: (overrides: DeepPartial<AppConfig>) => Promise<void>;
  resetConfig: () => Promise<void>;
}

export const useConfigStore = create<ConfigStoreState>((set, get) => ({
  config: getCurrentConfig(),
  isSyncing: false,
  isHydrated: false,

  syncConfig: async () => {
    if (get().isSyncing) return;
    set({ isSyncing: true });
    try {
      set({ config: await initializeConfig() });
    } finally {
      set({ isSyncing: false, isHydrated: true });
    }
  },

  overrideLocally: async (overrides) => {
    set({ config: await applyLocalConfigOverrides(overrides) });
  },

  resetConfig: async () => {
    set({ config: await resetRemoteConfig() });
  },
}));
