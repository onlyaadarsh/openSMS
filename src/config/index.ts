// src/config/index.ts
import { useConfigStore } from '../store/useConfigStore';
import { AppConfig } from './defaults';

export { appConfig } from './remoteConfig';

export function useConfig<K extends keyof AppConfig>(section: K): AppConfig[K] {
  return useConfigStore((s) => s.config[section]);
}