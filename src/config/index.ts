import { useConfigStore } from '../store/useConfigStore';
import type { AppConfig } from './defaults';

export { appConfig } from './remoteConfig';

export function useConfig<K extends keyof AppConfig>(section: K): AppConfig[K] {
  return useConfigStore((state) => state.config[section]);
}
