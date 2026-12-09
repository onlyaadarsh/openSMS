import { beforeEach, describe, expect, it, vi } from 'vitest';

const events: string[] = [];

let mockIsDefaultSmsApp = false;
let mockHasResolvedPrompt = false;
let mockRoleGrantOnRequest = true;
const mockPermissionsState: Record<string, boolean> = {
  'android.permission.READ_SMS': false,
  'android.permission.RECEIVE_SMS': false,
  'android.permission.SEND_SMS': false,
  'android.permission.READ_CONTACTS': false,
  'android.permission.POST_NOTIFICATIONS': false,
  'android.permission.READ_PHONE_STATE': false,
};

const requestDefaultSmsRoleDetailedMock = vi.fn(async () => {
  events.push('native:requestDefaultSmsRoleDetailed');
  mockHasResolvedPrompt = true;
  if (mockRoleGrantOnRequest) {
    mockIsDefaultSmsApp = true;
    // Android 10+ grants SMS permissions automatically with ROLE_SMS
    mockPermissionsState['android.permission.READ_SMS'] = true;
    mockPermissionsState['android.permission.RECEIVE_SMS'] = true;
    mockPermissionsState['android.permission.SEND_SMS'] = true;
  }
  return {
    isDefaultSmsApp: mockIsDefaultSmsApp,
    alreadyDefault: false,
    promptShown: true,
    activityResultReceived: true,
    resultCode: mockIsDefaultSmsApp ? -1 : 0,
  };
});

const mockNativeModule = {
  isDefaultSmsApp: vi.fn(() => mockIsDefaultSmsApp),
  isDefaultSmsRoleSupported: vi.fn(() => true),
  hasResolvedDefaultSmsPrompt: vi.fn(() => mockHasResolvedPrompt || mockIsDefaultSmsApp),
  requestDefaultSmsRole: vi.fn(async () => {
    const res = await requestDefaultSmsRoleDetailedMock();
    return res.isDefaultSmsApp;
  }),
  requestDefaultSmsRoleDetailed: requestDefaultSmsRoleDetailedMock,
  canPostNotifications: vi.fn(
    () => mockPermissionsState['android.permission.POST_NOTIFICATIONS']
  ),
  openDefaultSmsSettings: vi.fn(() => true),
  sendSms: vi.fn(async () => ({
    status: 'sent',
    persistedToSystem: true,
    systemSmsIds: ['sms:1'],
    recipientCount: 1,
  })),
};

const permissionsRequestMock = vi.fn(async (perm: string) => {
  events.push(`PermissionsAndroid.request:${perm}`);
  mockPermissionsState[perm] = true;
  return 'granted';
});

const permissionsRequestMultipleMock = vi.fn(async (perms: string[]) => {
  events.push(`PermissionsAndroid.requestMultiple:${perms.join(',')}`);
  const result: Record<string, string> = {};
  for (const p of perms) {
    mockPermissionsState[p] = true;
    result[p] = 'granted';
  }
  return result;
});

const expoContactsRequestMock = vi.fn(async () => {
  events.push('expo-contacts.requestPermissionsAsync');
  mockPermissionsState['android.permission.READ_CONTACTS'] = true;
  return { granted: true };
});

vi.mock('react-native', () => ({
  Platform: { OS: 'android', Version: 34 },
  AppState: {
    currentState: 'active',
    addEventListener: vi.fn(() => ({ remove: vi.fn() })),
  },
  Linking: { openSettings: vi.fn(async () => undefined) },
  PermissionsAndroid: {
    PERMISSIONS: {
      READ_SMS: 'android.permission.READ_SMS',
      RECEIVE_SMS: 'android.permission.RECEIVE_SMS',
      SEND_SMS: 'android.permission.SEND_SMS',
      READ_CONTACTS: 'android.permission.READ_CONTACTS',
      READ_PHONE_STATE: 'android.permission.READ_PHONE_STATE',
    },
    RESULTS: {
      GRANTED: 'granted',
      DENIED: 'denied',
      NEVER_ASK_AGAIN: 'never_ask_again',
    },
    check: vi.fn(async (perm: string) => Boolean(mockPermissionsState[perm])),
    request: permissionsRequestMock,
    requestMultiple: permissionsRequestMultipleMock,
  },
}));

vi.mock('expo', () => ({
  requireNativeModule: vi.fn(() => mockNativeModule),
}));

vi.mock('expo-contacts', () => ({
  ContactField: {
    FULL_NAME: 'fullName',
    GIVEN_NAME: 'givenName',
    FAMILY_NAME: 'familyName',
    PHONES: 'phones',
  },
  ContactsSortOrder: { GivenName: 'givenName' },
  Contact: { getAllDetails: vi.fn(async () => []) },
  getPermissionsAsync: vi.fn(async () => ({
    granted: Boolean(mockPermissionsState['android.permission.READ_CONTACTS']),
  })),
  requestPermissionsAsync: expoContactsRequestMock,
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

describe('Default SMS handler prompt ordering and runtime permission gates', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    events.length = 0;
    mockIsDefaultSmsApp = false;
    mockHasResolvedPrompt = false;
    mockRoleGrantOnRequest = true;
    for (const k of Object.keys(mockPermissionsState)) {
      mockPermissionsState[k] = false;
    }
  });

  it('triggers Default SMS prompt on launch and avoids redundant SMS runtime dialogs once role is held', async () => {
    const ingestion = await import('../ingestionService');

    const launchPerms = await ingestion.ensureDefaultSmsRoleOnLaunch({ promptIfMissing: true });
    expect(launchPerms.defaultSmsApp).toBe(true);
    expect(launchPerms.readSms).toBe(true);
    expect(ingestion.isDefaultSmsRolePromptResolved()).toBe(true);
    expect(events).toEqual(['native:requestDefaultSmsRoleDetailed']);

    // Subsequent call to requestAndroidSmsPermissions on Android 10+ should be a complete no-op
    const afterSms = await ingestion.requestAndroidSmsPermissions();
    expect(afterSms.readSms).toBe(true);
    expect(permissionsRequestMultipleMock).not.toHaveBeenCalled();

    // Optional notifications can now run strictly AFTER Default SMS prompt resolved
    const afterNotif = await ingestion.requestPostNotificationPermission();
    expect(afterNotif.postNotifications).toBe(true);
    expect(events).toEqual([
      'native:requestDefaultSmsRoleDetailed',
      'PermissionsAndroid.request:android.permission.POST_NOTIFICATIONS',
    ]);
  });

  it('never requests READ_SMS/RECEIVE_SMS/SEND_SMS when Default SMS role is declined', async () => {
    mockRoleGrantOnRequest = false;
    const ingestion = await import('../ingestionService');

    const launchPerms = await ingestion.ensureDefaultSmsRoleOnLaunch({ promptIfMissing: true });
    expect(launchPerms.defaultSmsApp).toBe(false);
    expect(ingestion.isDefaultSmsRolePromptResolved()).toBe(true);

    const smsAttempt = await ingestion.requestAndroidSmsPermissions(true, true);
    expect(smsAttempt.defaultSmsApp).toBe(false);
    expect(permissionsRequestMultipleMock).not.toHaveBeenCalled();
    expect(permissionsRequestMock).not.toHaveBeenCalled();

    const sendOutcome = await ingestion.sendConversationMessage({
      addresses: ['+919876543210'],
      body: 'Hello',
    });
    expect(sendOutcome.ok).toBe(false);
    expect(sendOutcome.errorMessage).toContain('Default SMS');
    expect(permissionsRequestMultipleMock).not.toHaveBeenCalled();
  });

  it('gates optional runtime permissions (notifications, contacts, phone state) behind Default SMS prompt if called early', async () => {
    const ingestion = await import('../ingestionService');
    const contacts = await import('../contactsService');

    await ingestion.requestPostNotificationPermission();
    await contacts.requestContactsPermission();
    await ingestion.requestSimPhonePermission();

    expect(events).toEqual([
      'native:requestDefaultSmsRoleDetailed',
      'PermissionsAndroid.request:android.permission.POST_NOTIFICATIONS',
      'expo-contacts.requestPermissionsAsync',
      'PermissionsAndroid.request:android.permission.READ_PHONE_STATE',
    ]);
  });

  it('coalesces concurrent Default SMS role requests into a single native prompt', async () => {
    const ingestion = await import('../ingestionService');

    const [a, b, c] = await Promise.all([
      ingestion.requestDefaultSmsRole(),
      ingestion.ensureDefaultSmsPromptResolved(),
      ingestion.requestDefaultSmsRole(),
    ]);

    expect(a.defaultSmsApp).toBe(true);
    expect(b.defaultSmsApp).toBe(true);
    expect(c.defaultSmsApp).toBe(true);
    expect(requestDefaultSmsRoleDetailedMock).toHaveBeenCalledTimes(1);
  });
});
