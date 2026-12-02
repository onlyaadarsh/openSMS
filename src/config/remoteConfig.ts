// src/config/remoteConfig.ts
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { AppConfig, DeepPartial } from './defaults';
import { DEFAULT_CONFIG } from './defaults';

const STORAGE_KEY = 'remote_config_overrides_v1';
const DEFAULT_TIMEOUT_MS = 8_000;

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

/**
 * Safely deep-merges partial server overrides onto local defaults.
 * - Ignores unknown keys, null, and undefined
 * - Validates primitive and array item types so malformed server JSON cannot crash the app
 */
export function deepMerge<T extends Record<string, any>>(
  base: T,
  override?: DeepPartial<T>
): T {
  if (!isPlainObject(override)) return base;

  const result: Record<string, any> = { ...base };

  for (const key of Object.keys(override)) {
    if (!Object.prototype.hasOwnProperty.call(base, key)) continue;

    const overrideVal = (override as Record<string, unknown>)[key];
    const baseVal = base[key];

    if (overrideVal === undefined || overrideVal === null) continue;

    if (isPlainObject(baseVal) && isPlainObject(overrideVal)) {
      result[key] = deepMerge(baseVal, overrideVal as DeepPartial<typeof baseVal>);
    } else if (Array.isArray(baseVal) && Array.isArray(overrideVal)) {
      const expectedItemType = baseVal.length > 0 ? typeof baseVal[0] : null;
      const validArray =
        expectedItemType === null ||
        overrideVal.every((item) => typeof item === expectedItemType);

      if (validArray) {
        result[key] = overrideVal;
      }
    } else if (typeof overrideVal === typeof baseVal) {
      result[key] = overrideVal;
    }
  }

  return result as T;
}

/**
 * Loads cached overrides and merges them onto local defaults.
 */
export async function loadCachedConfig(): Promise<AppConfig> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_CONFIG;

    const parsed: unknown = JSON.parse(raw);
    if (!isPlainObject(parsed)) return DEFAULT_CONFIG;

    return deepMerge(DEFAULT_CONFIG, parsed as DeepPartial<AppConfig>);
  } catch {
    return DEFAULT_CONFIG;
  }
}

let currentConfig: AppConfig = DEFAULT_CONFIG;

export async function initializeConfig(): Promise<AppConfig> {
  currentConfig = await loadCachedConfig();
  return currentConfig;
}

/**
 * Live read-only config object for services, parser, and non-React utilities.
 * Dynamically mirrors every module key registered in DEFAULT_CONFIG.
 *
 * Usage: const { deepBackfillDays } = appConfig.services;
 */
export const appConfig = {} as Readonly<AppConfig>;

for (const key of Object.keys(DEFAULT_CONFIG) as (keyof AppConfig)[]) {
  Object.defineProperty(appConfig, key, {
    enumerable: true,
    get: () => currentConfig[key],
  });
}

export function getCurrentConfig(): AppConfig {
  return currentConfig;
}

interface FetchConfigOptions {
  timeoutMs?: number;
  headers?: Record<string, string>;
}

/**
 * Fetches partial JSON overrides from your backend, persists them locally,
 * and updates the live in-memory config. Fails silently if offline or timed out.
 */
export async function fetchAndMergeRemoteConfig(
  endpoint: string,
  options: FetchConfigOptions = {}
): Promise<AppConfig> {
  const { timeoutMs = DEFAULT_TIMEOUT_MS, headers } = options;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(endpoint, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        ...headers,
      },
      signal: controller.signal,
    });

    if (!response.ok) return currentConfig;

    const overrides: unknown = await response.json();
    if (!isPlainObject(overrides)) return currentConfig;

    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(overrides));
    currentConfig = deepMerge(DEFAULT_CONFIG, overrides as DeepPartial<AppConfig>);
  } catch {
    // Offline, timed out, or malformed JSON: keep existing cached/default config
  } finally {
    clearTimeout(timer);
  }

  return currentConfig;
}

/**
 * Applies overrides locally (useful for unit tests or a hidden dev/debug screen).
 */
export async function applyLocalConfigOverrides(
  overrides: DeepPartial<AppConfig>
): Promise<AppConfig> {
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(overrides));
  currentConfig = deepMerge(DEFAULT_CONFIG, overrides);
  return currentConfig;
}

/**
 * Clears cached server overrides and restores local DEFAULT_CONFIG.
 */
export async function resetRemoteConfig(): Promise<AppConfig> {
  await AsyncStorage.removeItem(STORAGE_KEY);
  currentConfig = DEFAULT_CONFIG;
  return currentConfig;
}