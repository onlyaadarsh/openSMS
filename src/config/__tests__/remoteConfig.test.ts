import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockStorage = vi.hoisted(() => {
  const values: Record<string, string> = {};
  return {
    getItem: vi.fn(async (key: string) => values[key] ?? null),
    setItem: vi.fn(async (key: string, value: string) => {
      values[key] = value;
    }),
    removeItem: vi.fn(async (key: string) => {
      delete values[key];
    }),
    clear: () => {
      for (const key of Object.keys(values)) delete values[key];
    },
  };
});

vi.mock('@react-native-async-storage/async-storage', () => ({
  default: mockStorage,
}));

import {
  applyLocalConfigOverrides,
  getCurrentConfig,
  initializeConfig,
  resetRemoteConfig,
} from '../remoteConfig';
import { classifyMessage } from '../../parser/classifier';
import {
  DEFAULT_CATEGORIES,
  resolveCategoryId,
} from '../../parser/categorizer';

describe('local config cache', () => {
  beforeEach(async () => {
    mockStorage.clear();
    await resetRemoteConfig();
    vi.clearAllMocks();
  });

  it('hydrates config overrides from AsyncStorage', async () => {
    await mockStorage.setItem(
      'remote_config_overrides_v1',
      JSON.stringify({ services: { deepBackfillDays: 45 } })
    );

    const config = await initializeConfig();

    expect(config.services.deepBackfillDays).toBe(45);
    expect(getCurrentConfig()).toEqual(config);
  });

  it('persists local overrides and clears them on reset', async () => {
    const updated = await applyLocalConfigOverrides({
      services: { deepBackfillDays: 90 },
    });

    expect(updated.services.deepBackfillDays).toBe(90);
    expect(mockStorage.setItem).toHaveBeenCalledWith(
      'remote_config_overrides_v1',
      JSON.stringify({ services: { deepBackfillDays: 90 } })
    );

    const reset = await resetRemoteConfig();
    expect(reset.services.deepBackfillDays).toBe(180);
    expect(mockStorage.removeItem).toHaveBeenCalledWith('remote_config_overrides_v1');
  });

  it('applies parser and category overrides to runtime behavior', async () => {
    const message = {
      source: 'sms' as const,
      sender: 'AX-TEST',
      body: 'specialflag',
      receivedAt: 0,
    };
    const categoryRows = DEFAULT_CATEGORIES.map((category, index) => ({
      id: index + 1,
      name: category.name,
    }));

    expect(classifyMessage(message).bucket).toBe('transaction');
    expect(resolveCategoryId('acmewidget', '', 'debit', [], categoryRows)).toBe(8);

    await applyLocalConfigOverrides({
      parser: { strongPromoPattern: '\\bspecialflag\\b' },
      categories: { keywords: { Food: ['acmewidget'] } },
    });

    expect(classifyMessage(message).bucket).toBe('promo');
    expect(resolveCategoryId('acmewidget', '', 'debit', [], categoryRows)).toBe(1);
  });
});
