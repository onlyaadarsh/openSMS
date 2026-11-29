import { describe, expect, it, vi } from 'vitest';

vi.mock('react-native', () => ({
  Platform: { OS: 'android' },
}));

vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: vi.fn(async () => null),
    setItem: vi.fn(async () => undefined),
    removeItem: vi.fn(async () => undefined),
  },
}));

vi.mock('expo-sqlite', () => ({
  openDatabaseSync: vi.fn(),
  addDatabaseChangeListener: vi.fn(() => ({ remove: vi.fn() })),
}));

vi.mock('drizzle-orm/expo-sqlite', () => ({
  drizzle: vi.fn(() => ({})),
  useLiveQuery: vi.fn(() => ({ data: [], updatedAt: undefined })),
}));

import {
  findMatchingContactAddresses,
  type GroupedThreadRowInput,
  mergeGroupedThreadRows,
  sortPinnedThreadsFirst,
} from '../useLiveAnalytics';

function makeGroupedRow(
  overrides: Partial<GroupedThreadRowInput> = {}
): GroupedThreadRowInput {
  return {
    id: 1,
    source: 'sms',
    sender: '+919876543210',
    threadAddress: '+919876543210',
    direction: 'inbound',
    deliveryStatus: 'received',
    body: 'Hello',
    mediaUri: null,
    mediaMimeType: null,
    receivedAt: 1_764_220_000_000,
    bucket: 'personal',
    isParsed: false,
    isRead: true,
    otpCode: null,
    billAmount: null,
    billDueDate: null,
    isArchived: false,
    systemSmsId: null,
    fingerprint: 'fp-1',
    messageCount: 1,
    unreadCount: 0,
    bucketsCsv: 'personal',
    ...overrides,
  };
}

describe('useLiveConversationThreads pagination & merge helpers', () => {
  it('merges equivalent Indian addresses within a page and sorts newest first', () => {
    const merged = mergeGroupedThreadRows([
      makeGroupedRow({
        id: 1,
        sender: '9876543210',
        threadAddress: null,
        body: 'Older note',
        receivedAt: 1000,
        messageCount: 2,
        unreadCount: 1,
      }),
      makeGroupedRow({
        id: 2,
        sender: '+91 98765 43210',
        threadAddress: '+919876543210',
        body: 'Latest note',
        receivedAt: 3000,
        messageCount: 1,
        unreadCount: 0,
      }),
      makeGroupedRow({
        id: 3,
        sender: 'AX-HDFCBK',
        threadAddress: 'AX-HDFCBK',
        bucket: 'transaction',
        bucketsCsv: 'transaction,otp',
        body: 'Rs. 250 debited',
        receivedAt: 2000,
        messageCount: 4,
        unreadCount: 2,
      }),
    ]);

    expect(merged).toHaveLength(2);
    expect(merged[0].threadAddress).toBe('+919876543210');
    expect(merged[0].latestMessage.body).toBe('Latest note');
    expect(merged[0].messageCount).toBe(3);
    expect(merged[0].unreadCount).toBe(1);
    expect(merged[1].threadAddress).toBe('AX-HDFCBK');
    expect(merged[1].buckets).toEqual(['transaction', 'otp']);
  });

  it('matches contact names cleanly for SQL contact search filtering', () => {
    const matches = findMatchingContactAddresses(
      {
        '+919876543210': 'Aarav Sharma',
        '9876543210': 'Aarav Sharma',
        '+919999988888': 'Rohan Verma',
      },
      'aarav'
    );

    expect(matches).toEqual(['+919876543210', '9876543210']);
    expect(findMatchingContactAddresses({ '+919876543210': 'Aarav' }, '')).toEqual([]);
  });

  it('orders pinned conversation threads above unpinned ones while keeping chronological order', () => {
    const merged = mergeGroupedThreadRows([
      makeGroupedRow({ id: 1, sender: '9876543210', threadAddress: '+919876543210', receivedAt: 1000 }),
      makeGroupedRow({ id: 2, sender: 'AX-HDFCBK', threadAddress: 'AX-HDFCBK', receivedAt: 5000 }),
      makeGroupedRow({ id: 3, sender: 'DM-ICICIB', threadAddress: 'DM-ICICIB', receivedAt: 3000 }),
    ]);

    const sorted = sortPinnedThreadsFirst(merged, ['+919876543210']);
    expect(sorted.map((t) => t.threadAddress)).toEqual([
      '+919876543210',
      'AX-HDFCBK',
      'DM-ICICIB',
    ]);
  });
});
