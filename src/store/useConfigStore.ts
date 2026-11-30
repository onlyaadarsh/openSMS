// src/store/useConfigStore.ts
import { create } from 'zustand';
import { AppConfig } from '../config/defaults';
import { fetchAndMergeRemoteConfig, loadCachedConfig } from '../config/remoteConfig';

const REMOTE_CONFIG_URL = 'https://api.yourdomain.com/v1/opensms/config';

interface ConfigStoreState {
  config: AppConfig;
  isSyncing: boolean;
  syncConfig: () => Promise<void>;
}

export const useConfigStore = create<ConfigStoreState>((set, get) => ({
  config: loadCachedConfig(),
  isSyncing: false,
  syncConfig: async () => {
    if (get().isSyncing) return;
    set({ isSyncing: true });
    const updated = await fetchAndMergeRemoteConfig(REMOTE_CONFIG_URL);
    set({ config: updated, isSyncing: false });
  },
}));