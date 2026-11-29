import { describe, expect, it, vi } from 'vitest';

vi.mock('react-native', () => ({
  Platform: { OS: 'ios' },
  PermissionsAndroid: {
    PERMISSIONS: {
      READ_SMS: 'android.permission.READ_SMS',
      RECEIVE_SMS: 'android.permission.RECEIVE_SMS',
      SEND_SMS: 'android.permission.SEND_SMS',
      READ_CONTACTS: 'android.permission.READ_CONTACTS',
    },
    check: vi.fn(async () => false),
    request: vi.fn(async () => 'denied'),
    requestMultiple: vi.fn(async () => ({})),
  },
}));

vi.mock('expo', () => ({
  requireNativeModule: vi.fn(() => {
    throw new Error('Native module AndroidIngest is unavailable');
  }),
}));

vi.mock('expo-contacts', () => ({
  ContactField: {
    FULL_NAME: 'fullName',
    GIVEN_NAME: 'givenName',
    FAMILY_NAME: 'familyName',
    PHONES: 'phones',
  },
  ContactsSortOrder: { GivenName: 'givenName' },
  Contact: {
    getAllDetails: vi.fn(async () => []),
  },
  getPermissionsAsync: vi.fn(async () => ({ granted: false })),
  requestPermissionsAsync: vi.fn(async () => ({ granted: false })),
}));

vi.mock('@/db/queries', () => ({
  ensureBaseSeeds: vi.fn(async () => undefined),
  ingestMessage: vi.fn(async () => ({
    status: 'inserted',
    rawMessageId: 1,
    transactionId: 1,
    parseResult: { bucket: 'transaction', reason: 'ok', matchedParserId: 'mock' },
  })),
  insertOutboundMessage: vi.fn(async () => 101),
  markThreadMessagesRead: vi.fn(async () => undefined),
  updateRawMessageDeliveryStatus: vi.fn(async () => undefined),
}));

import {
  loadDeviceContacts,
  resolveContactDisplayName,
} from '../contactsService';
import { formatSimBadgeLabel } from '../simService';
import {
  drainPendingQueue,
  getAndroidIngestModule,
  getAvailableSimCards,
  getNativePermissionState,
  isNativeBridgeAvailable,
  normalizeNativePayload,
  requestPostNotificationPermission,
  runHistoricalBackfill,
  sendConversationMessage,
  startBackgroundProgressiveSync,
} from '../ingestionService';

describe('ingestionService safe native guard and payload normalization', () => {
  it('degrades gracefully when native AndroidIngest module is unavailable', async () => {
    expect(getAndroidIngestModule()).toBeNull();
    expect(isNativeBridgeAvailable()).toBe(false);

    const perms = await getNativePermissionState();
    expect(perms).toEqual({
      nativeAvailable: false,
      defaultSmsApp: false,
      readSms: false,
      receiveSms: false,
      sendSms: false,
      readContacts: false,
      postNotifications: false,
      notificationAccess: false,
    });

    await expect(drainPendingQueue()).resolves.toEqual({
      inserted: 0,
      deduplicated: 0,
      otp: 0,
      bill: 0,
      promo: 0,
      skipped: 0,
    });

    await expect(runHistoricalBackfill(90)).resolves.toEqual({
      inserted: 0,
      deduplicated: 0,
      otp: 0,
      bill: 0,
      promo: 0,
      skipped: 0,
    });

    await expect(
      startBackgroundProgressiveSync({
        onDataUpdated: vi.fn(),
        onComplete: vi.fn(),
        onPhaseChange: vi.fn(),
      })
    ).resolves.toBeUndefined();

    const sendRes = await sendConversationMessage({
      addresses: ['9876543210'],
      body: 'Hello',
    });
    expect(sendRes.ok).toBe(false);
    expect(sendRes.errorMessage).toContain('native Android build');
  });

  it('normalizes SMS, MMS, and Notification native payloads accurately', () => {
    const sms = normalizeNativePayload({
      source: 'sms',
      originatingAddress: 'AX-HDFCBK',
      messageBody: 'Rs.450.00 debited via UPI Ref 123456',
      timestampMillis: 1_764_220_000_000,
    });
    expect(sms).toMatchObject({
      source: 'sms',
      sender: 'AX-HDFCBK',
      body: 'Rs.450.00 debited via UPI Ref 123456',
      receivedAt: 1_764_220_000_000,
      direction: 'inbound',
    });

    const mms = normalizeNativePayload({
      source: 'mms',
      originatingAddress: '+919876543210',
      messageBody: 'Check this receipt',
      timestampMillis: 1_764_220_020_000,
      direction: 'outbound',
      mediaUri: 'file:///tmp/photo.jpg',
      mediaMimeType: 'image/jpeg',
      systemSmsId: 'mms:12',
    });
    expect(mms).toMatchObject({
      source: 'mms',
      sender: '+919876543210',
      direction: 'outbound',
      mediaUri: 'file:///tmp/photo.jpg',
      mediaMimeType: 'image/jpeg',
      systemSmsId: 'mms:12',
    });

    const notif = normalizeNativePayload({
      source: 'notification',
      packageName: 'com.google.android.apps.nbu.paisa.user',
      title: 'Swiggy',
      text: 'Paid ₹485.00 via Google Pay',
      postTime: 1_764_220_050_000,
    });
    expect(notif).toMatchObject({
      source: 'notification',
      sender: 'Swiggy',
      body: 'Swiggy: Paid ₹485.00 via Google Pay',
      receivedAt: 1_764_220_050_000,
      packageName: 'com.google.android.apps.nbu.paisa.user',
    });
  });

  it('loads and resolves contacts via expo-contacts v58 Contact.getAllDetails API', async () => {
    const Contacts = await import('expo-contacts');
    vi.mocked(Contacts.getPermissionsAsync).mockResolvedValueOnce({
      granted: true,
      canAskAgain: true,
      expires: 'never',
      status: 'granted' as any,
    });
    vi.mocked(Contacts.Contact.getAllDetails).mockResolvedValueOnce([
      {
        id: 'c1',
        fullName: 'Aarav Sharma',
        givenName: 'Aarav',
        familyName: 'Sharma',
        phones: [{ id: 'p1', label: 'mobile', number: '+91 98765 43210' }],
      } as any,
    ]);

    const res = await loadDeviceContacts(true);
    expect(res.contacts).toHaveLength(1);
    expect(res.contacts[0].name).toBe('Aarav Sharma');
    expect(resolveContactDisplayName('+919876543210', res.nameMap)).toBe('Aarav Sharma');
  });

  it('degrades SIM lookup safely and formats compact operator pill labels', async () => {
    await expect(getAvailableSimCards()).resolves.toEqual({
      hasPermission: false,
      defaultSubscriptionId: -1,
      sims: [],
    });

    expect(formatSimBadgeLabel(null, false)).toBe('SIM');
    expect(
      formatSimBadgeLabel(
        {
          subscriptionId: 2,
          slotIndex: 1,
          carrierName: 'Jio 4G',
          displayName: 'Jio',
          isDefault: true,
        },
        true
      )
    ).toBe('1 · Jio');
    expect(
      formatSimBadgeLabel(
        {
          subscriptionId: 5,
          slotIndex: 2,
          carrierName: 'Airtel India',
          displayName: 'SIM 2',
          isDefault: false,
        },
        true
      )
    ).toBe('2 · Airtel');
  });

  it('returns postNotifications false when native module is unavailable on non-Android', async () => {
    const res = await requestPostNotificationPermission();
    expect(res.nativeAvailable).toBe(false);
    expect(res.postNotifications).toBe(false);
  });
});
