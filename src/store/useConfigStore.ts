// src/store/useConfigStore.ts
import { create } from 'zustand';
import { AppConfig, DeepPartial } from '../config/defaults';
import {
  applyLocalConfigOverrides,
  fetchAndMergeRemoteConfig,
  getCurrentConfig,
  resetRemoteConfig,
} from '../config/remoteConfig';

const REMOTE_CONFIG_URL = 'https://api.yourdomain.com/v1/opensms/config';

interface ConfigStoreState {
  config: AppConfig;
  isSyncing: boolean;
  syncConfig: () => Promise<void>;
  overrideLocally: (overrides: DeepPartial<AppConfig>) => void;
  resetConfig: () => void;
}

export const useConfigStore = create<ConfigStoreState>((set, get) => ({
  config: getCurrentConfig(),
  isSyncing: false,

  syncConfig: async () => {
    if (get().isSyncing) return;
    set({ isSyncing: true });
    const updated = await fetchAndMergeRemoteConfig(REMOTE_CONFIG_URL);
    set({ config: updated, isSyncing: false });
  },

  overrideLocally: (overrides) => {
    const updated = applyLocalConfigOverrides(overrides);
    set({ config: updated });
  },

  resetConfig: () => {
    const restored = resetRemoteConfig();
    set({ config: restored });
  },
}));