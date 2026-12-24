import { requireNativeModule } from 'expo';
import { AppState, Linking, type Permission, PermissionsAndroid, Platform } from 'react-native';

import { appConfig } from '@/config';
import {
  type BatchIngestSummary,
  deleteMessageByNativeAction,
  deleteMessagesByIds,
  deleteThreadsByAddresses,
  ensureBaseSeeds,
  getEmergencyAlertRawMessages,
  ingestMessage,
  insertOutboundMessage,
  markThreadMessagesRead,
  updateRawMessageDeliveryStatus,
} from '@/db/queries';
import type { RawInputMessage } from '@/parser';
import {
  classifyEmergencyAlertSeverity,
  type EmergencyAlertSeverity,
  extractEmergencyAlertTitle,
} from '@/utils/emergencyAlerts';
import { toDialableAddress } from '@/utils/phone';

import type {
  AndroidIngestNativeModule,
  NativeIncomingMessagePayload,
  NativeNotificationActionPayload,
  SimCardInfo,
  SimCardsNativeResult,
} from '../../modules/android-ingest';

export type {
  AndroidIngestNativeModule,
  NativeIncomingMessagePayload,
  NativeNotificationActionPayload,
  SimCardInfo,
  SimCardsNativeResult,
} from '../../modules/android-ingest';

export interface BridgePermissionState {
  nativeAvailable: boolean;
  defaultSmsApp: boolean;
  readSms: boolean;
  receiveSms: boolean;
  sendSms: boolean;
  readContacts: boolean;
  postNotifications: boolean;
  neverAskAgain?: boolean;
  notificationNeverAskAgain?: boolean;
}

export interface SendMessageOutcome {
  ok: boolean;
  messageIds: number[];
  persistedToSystem: boolean;
  carrierFallbackAvailable?: boolean;
  errorMessage?: string;
}

const EMPTY_SUMMARY: BatchIngestSummary = {
  inserted: 0,
  deduplicated: 0,
  otp: 0,
  bill: 0,
  promo: 0,
  skipped: 0,
};

let cachedNativeModule: AndroidIngestNativeModule | null | undefined;
let ingestionQueue: Promise<unknown> = Promise.resolve();
let defaultSmsPromptResolved = false;
let inFlightDefaultSmsRequest: Promise<BridgePermissionState> | null = null;
const defaultSmsStateListeners = new Set<(state: BridgePermissionState) => void>();

function notifyDefaultSmsStateListeners(state: BridgePermissionState): void {
  for (const listener of defaultSmsStateListeners) {
    try {
      listener(state);
    } catch {
      // Ignore listener errors
    }
  }
}

export function subscribeDefaultSmsRoleState(
  listener: (state: BridgePermissionState) => void
): () => void {
  defaultSmsStateListeners.add(listener);
  return () => {
    defaultSmsStateListeners.delete(listener);
  };
}

export function isDefaultSmsRolePromptResolved(): boolean {
  if (Platform.OS !== 'android') return true;
  const mod = getAndroidIngestModule();
  if (!mod) return true;
  if (defaultSmsPromptResolved) return true;
  try {
    if (mod.isDefaultSmsApp() || mod.hasResolvedDefaultSmsPrompt?.()) {
      defaultSmsPromptResolved = true;
      return true;
    }
  } catch {
    // Ignore native check error
  }
  return false;
}

async function waitForAppActive(timeoutMs = 2500): Promise<void> {
  if (Platform.OS !== 'android') return;
  if (!AppState || AppState.currentState === 'active') return;
  await new Promise<void>((resolve) => {
    let settled = false;
    let sub: { remove?: () => void } | undefined;
    const done = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      sub?.remove?.();
      resolve();
    };
    const timer = setTimeout(done, timeoutMs);
    sub = AppState.addEventListener?.('change', (nextState) => {
      if (nextState === 'active') {
        done();
      }
    });
    if (!sub) {
      done();
    }
  });
}

function serializeIngestion<T>(task: () => Promise<T>): Promise<T> {
  const next = ingestionQueue.then(task, task);
  ingestionQueue = next.catch(() => undefined);
  return next;
}

/**
 * Safely wraps requireNativeModule('AndroidIngest') so Expo Go, iOS, Web, and
 * Node test environments degrade gracefully without throwing.
 */
export function getAndroidIngestModule(): AndroidIngestNativeModule | null {
  if (Platform.OS !== 'android') {
    return null;
  }
  if (cachedNativeModule !== undefined) {
    return cachedNativeModule;
  }
  try {
    const mod = requireNativeModule<AndroidIngestNativeModule>('AndroidIngest');
    cachedNativeModule = mod ?? null;
  } catch {
    cachedNativeModule = null;
  }
  return cachedNativeModule;
}

export function isNativeBridgeAvailable(): boolean {
  return getAndroidIngestModule() !== null;
}

export function normalizeNativePayload(payload: NativeIncomingMessagePayload): RawInputMessage {
  return {
    source: payload.source,
    sender: (payload.originatingAddress ?? payload.sender ?? 'SMS').trim(),
    body: (payload.messageBody ?? payload.body ?? '').trim(),
    receivedAt: payload.timestampMillis ?? payload.receivedAt ?? Date.now(),
    direction: payload.direction ?? 'inbound',
    isRead: payload.isRead ?? false,
    deliveryStatus: payload.deliveryStatus ?? 'received',
    mediaUri: payload.mediaUri ?? null,
    mediaMimeType: payload.mediaMimeType ?? null,
    systemSmsId: payload.systemSmsId ?? null,
    subscriptionId: payload.subscriptionId ?? null,
  };
}

const POST_NOTIFICATIONS_PERMISSION = 'android.permission.POST_NOTIFICATIONS' as Permission;

function isAndroidApi33Plus(): boolean {
  return Platform.OS === 'android' && Number(Platform.Version) >= 33;
}

export async function getNativePermissionState(): Promise<BridgePermissionState> {
  const mod = getAndroidIngestModule();
  if (!mod) {
    return {
      nativeAvailable: false,
      defaultSmsApp: false,
      readSms: false,
      receiveSms: false,
      sendSms: false,
      readContacts: false,
      postNotifications: false,
    };
  }

  let readSms = false;
  let receiveSms = false;
  let sendSms = false;
  let readContacts = false;
  let postNotifications = !isAndroidApi33Plus();
  let defaultSmsApp = false;

  try {
    [readSms, receiveSms, sendSms, readContacts] = await Promise.all([
      PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.READ_SMS),
      PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.RECEIVE_SMS),
      PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.SEND_SMS),
      PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.READ_CONTACTS),
    ]);
  } catch {
    // Keep defaults
  }

  try {
    if (typeof mod.canPostNotifications === 'function') {
      postNotifications = Boolean(mod.canPostNotifications());
    } else if (isAndroidApi33Plus()) {
      postNotifications = await PermissionsAndroid.check(POST_NOTIFICATIONS_PERMISSION);
    }
  } catch {
    // Keep default for Android version
  }

  try {
    defaultSmsApp = Boolean(mod.isDefaultSmsApp());
    if (defaultSmsApp) {
      defaultSmsPromptResolved = true;
    }
  } catch {
    defaultSmsApp = false;
  }

  return {
    nativeAvailable: true,
    defaultSmsApp,
    readSms,
    receiveSms,
    sendSms,
    readContacts,
    postNotifications,
  };
}

export async function requestDefaultSmsRole(): Promise<BridgePermissionState> {
  const mod = getAndroidIngestModule();
  if (!mod) return getNativePermissionState();

  if (inFlightDefaultSmsRequest) {
    return inFlightDefaultSmsRequest;
  }

  inFlightDefaultSmsRequest = (async () => {
    try {
      if (mod.isDefaultSmsApp()) {
        defaultSmsPromptResolved = true;
        const alreadyState = await getNativePermissionState();
        notifyDefaultSmsStateListeners(alreadyState);
        return alreadyState;
      }

      await waitForAppActive();

      if (typeof mod.requestDefaultSmsRoleDetailed === 'function') {
        for (let attempt = 0; attempt < 6; attempt++) {
          const detail = await mod.requestDefaultSmsRoleDetailed();
          if (
            detail?.isDefaultSmsApp ||
            detail?.alreadyDefault ||
            detail?.activityResultReceived ||
            detail?.promptShown
          ) {
            defaultSmsPromptResolved = true;
            break;
          }
          if (typeof mod.isDefaultSmsRoleSupported === 'function' && !mod.isDefaultSmsRoleSupported()) {
            defaultSmsPromptResolved = true;
            break;
          }
          await new Promise((resolve) => setTimeout(resolve, 180));
          await waitForAppActive();
        }
      } else {
        await mod.requestDefaultSmsRole();
        defaultSmsPromptResolved = true;
      }
    } catch {
      // Role dialog dismissed or unavailable.
    }

    const updated = await getNativePermissionState();
    if (updated.defaultSmsApp) {
      defaultSmsPromptResolved = true;
    }
    notifyDefaultSmsStateListeners(updated);
    return updated;
  })().finally(() => {
    inFlightDefaultSmsRequest = null;
  });

  return inFlightDefaultSmsRequest;
}

export async function ensureDefaultSmsPromptResolved(): Promise<BridgePermissionState> {
  if (isDefaultSmsRolePromptResolved()) {
    return getNativePermissionState();
  }
  return requestDefaultSmsRole();
}

export async function ensureDefaultSmsRoleOnLaunch(options?: {
  promptIfMissing?: boolean;
}): Promise<BridgePermissionState> {
  const state = await getNativePermissionState();
  if (!state.nativeAvailable) {
    return state;
  }
  if (state.defaultSmsApp) {
    defaultSmsPromptResolved = true;
    notifyDefaultSmsStateListeners(state);
    return state;
  }
  if (options?.promptIfMissing !== false) {
    return requestDefaultSmsRole();
  }
  return state;
}

export function openAndroidDefaultSmsSettings(): boolean {
  const mod = getAndroidIngestModule();
  if (!mod || typeof mod.openDefaultSmsSettings !== 'function') {
    return false;
  }
  try {
    return Boolean(mod.openDefaultSmsSettings());
  } catch {
    return false;
  }
}

export async function requestAndroidSmsPermissions(
  includeContacts = false,
  includeNotifications = false
): Promise<BridgePermissionState> {
  const mod = getAndroidIngestModule();
  if (!mod) {
    return getNativePermissionState();
  }

  const afterRole = await ensureDefaultSmsPromptResolved();
  // Never request READ_SMS / RECEIVE_SMS / SEND_SMS runtime permissions when not Default SMS app.
  if (!afterRole.defaultSmsApp) {
    return afterRole;
  }

  const perms: Permission[] = [];
  if (!afterRole.readSms) perms.push(PermissionsAndroid.PERMISSIONS.READ_SMS);
  if (!afterRole.receiveSms) perms.push(PermissionsAndroid.PERMISSIONS.RECEIVE_SMS);
  if (!afterRole.sendSms) perms.push(PermissionsAndroid.PERMISSIONS.SEND_SMS);
  if (includeContacts && !afterRole.readContacts) {
    perms.push(PermissionsAndroid.PERMISSIONS.READ_CONTACTS);
  }
  if (includeNotifications && isAndroidApi33Plus() && !afterRole.postNotifications) {
    perms.push(POST_NOTIFICATIONS_PERMISSION);
  }

  if (perms.length === 0) {
    return afterRole;
  }

  let neverAskAgain = false;
  let notificationNeverAskAgain = false;
  try {
    const results = await PermissionsAndroid.requestMultiple(perms);
    const readSmsResult = results?.[PermissionsAndroid.PERMISSIONS.READ_SMS];
    if (readSmsResult === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN) {
      neverAskAgain = true;
    }
    if (
      includeNotifications &&
      isAndroidApi33Plus() &&
      results?.[POST_NOTIFICATIONS_PERMISSION] === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN
    ) {
      notificationNeverAskAgain = true;
    }
  } catch {
    // User cancelled or OS denied permissions.
  }

  const state = await getNativePermissionState();
  return {
    ...state,
    neverAskAgain,
    notificationNeverAskAgain,
  };
}

export async function requestAndroidContactsPermission(): Promise<BridgePermissionState> {
  const mod = getAndroidIngestModule();
  if (!mod) return getNativePermissionState();

  const afterRole = await ensureDefaultSmsPromptResolved();
  if (afterRole.readContacts) {
    return afterRole;
  }

  try {
    await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.READ_CONTACTS);
  } catch {
    // Ignore cancel
  }
  return getNativePermissionState();
}

export async function requestPostNotificationPermission(): Promise<BridgePermissionState> {
  const mod = getAndroidIngestModule();
  if (!mod) return getNativePermissionState();

  const afterRole = await ensureDefaultSmsPromptResolved();
  if (afterRole.postNotifications) {
    return afterRole;
  }

  let notificationNeverAskAgain = false;
  if (isAndroidApi33Plus()) {
    try {
      const result = await PermissionsAndroid.request(POST_NOTIFICATIONS_PERMISSION);
      if (result === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN) {
        notificationNeverAskAgain = true;
      }
    } catch {
      // Ignore cancel
    }
  }

  const state = await getNativePermissionState();
  if (!state.postNotifications && !isAndroidApi33Plus()) {
    notificationNeverAskAgain = true;
  }
  return {
    ...state,
    notificationNeverAskAgain,
  };
}

export async function openAndroidAppNotificationSettings(): Promise<boolean> {
  const mod = getAndroidIngestModule();
  if (!mod) {
    return false;
  }
  try {
    mod.openAppNotificationSettings();
    return true;
  } catch {
    return false;
  }
}

async function runPipelineBatch(
  messages: RawInputMessage[],
  onProgress?: (processed: number, total: number) => void,
  onChunkCommitted?: () => void
): Promise<BatchIngestSummary> {
  const valid = messages
    .filter((m) => m.body.trim().length > 0 || Boolean(m.mediaUri))
    .sort((a, b) => a.receivedAt - b.receivedAt);

  if (valid.length === 0) {
    return { ...EMPTY_SUMMARY };
  }

  await ensureBaseSeeds();

  const summary: BatchIngestSummary = { ...EMPTY_SUMMARY };

  for (let i = 0; i < valid.length; i++) {
    const res = await ingestMessage(valid[i]);
    if (res.status === 'skipped_existing') {
      summary.skipped++;
    } else if (res.status === 'inserted') {
      summary.inserted++;
    } else if (res.status === 'deduplicated') {
      summary.deduplicated++;
    } else if (res.parseResult.bucket === 'otp') {
      summary.otp++;
    } else if (res.parseResult.bucket === 'bill') {
      summary.bill++;
    } else {
      summary.promo++;
    }

    onProgress?.(i + 1, valid.length);

    if ((i + 1) % appConfig.services.pipelineYieldInterval === 0) {
      if ((i + 1) % appConfig.services.pipelineProgressInterval === 0) {
        onChunkCommitted?.();
      }
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  }

  if (summary.inserted + summary.deduplicated + summary.otp + summary.bill + summary.promo > 0) {
    onChunkCommitted?.();
  }

  return summary;
}

export async function applyNativeNotificationAction(
  action: NativeNotificationActionPayload
): Promise<boolean> {
  if (!action?.address) return false;
  return serializeIngestion(async () => {
    if (action.type === 'mark_read') {
      const updated = await markThreadMessagesRead(action.address);
      return updated > 0;
    }
    if (action.type === 'delete') {
      const deleted = await deleteMessageByNativeAction({
        address: action.address,
        systemSmsId: action.systemSmsId,
        body: action.body,
        receivedAt: action.receivedAt,
      });
      return deleted > 0;
    }
    return false;
  });
}

export async function drainPendingNotificationActions(): Promise<number> {
  const mod = getAndroidIngestModule();
  if (!mod || typeof mod.drainPendingNotificationActions !== 'function') {
    return 0;
  }
  try {
    const actions = await mod.drainPendingNotificationActions();
    if (!actions || actions.length === 0) {
      return 0;
    }
    let applied = 0;
    for (const action of actions) {
      const ok = await applyNativeNotificationAction(action);
      if (ok) applied++;
    }
    return applied;
  } catch {
    return 0;
  }
}

/**
 * Drains background-captured SMS/MMS/notifications from SharedPreferences and
 * routes them through classifier -> bankParser -> deduplicator -> categorizer -> SQLite.
 */
export async function drainPendingQueue(): Promise<BatchIngestSummary> {
  const mod = getAndroidIngestModule();
  if (!mod) {
    return { ...EMPTY_SUMMARY };
  }

  try {
    const pending = await mod.drainPendingQueue();
    if (!pending || pending.length === 0) {
      return { ...EMPTY_SUMMARY };
    }
    const normalized = pending
      .filter((payload) => payload.source === 'sms' || payload.source === 'mms')
      .map(normalizeNativePayload);
    return serializeIngestion(() => runPipelineBatch(normalized));
  } catch {
    return { ...EMPTY_SUMMARY };
  }
}

export async function syncPendingNativeEvents(): Promise<
  BatchIngestSummary & { actionsApplied: number }
> {
  const summary = await drainPendingQueue();
  const actionsApplied = await drainPendingNotificationActions();
  return { ...summary, actionsApplied };
}

/**
 * Scans historical SMS & MMS messages from Android's standard content://sms + content://mms
 * providers (inbox & sent) so Google Messages history and openSMS stay in sync.
 */
export async function runHistoricalBackfill(
  days = appConfig.services.defaultBackfillDays,
  onProgress?: (processed: number, total: number) => void,
  limit = appConfig.services.defaultBackfillLimit,
  onChunkCommitted?: () => void
): Promise<BatchIngestSummary> {
  const mod = getAndroidIngestModule();
  if (!mod) {
    return { ...EMPTY_SUMMARY };
  }

  const clampedDays = Math.max(
    appConfig.services.minimumBackfillDays,
    Math.min(appConfig.services.maximumBackfillDays, Math.round(days))
  );
  const sinceTimestamp = Date.now() - clampedDays * 86_400_000;

  const historical = await mod.getHistoricalSms(sinceTimestamp, limit);
  if (!historical || historical.length === 0) {
    onProgress?.(0, 0);
    return { ...EMPTY_SUMMARY };
  }

  const normalized = historical.map(normalizeNativePayload);
  return serializeIngestion(() => runPipelineBatch(normalized, onProgress, onChunkCommitted));
}

let activeProgressiveSync: Promise<void> | null = null;
let scheduledDeepSyncTimer: ReturnType<typeof setTimeout> | null = null;

/**
 * Progressive silent background sync:
 *  1) Immediately imports the configured quick-sync period so Messages & Analytics populate quickly.
 *  2) Schedules the deeper history backfill in the background without blocking UI.
 */
export function startBackgroundProgressiveSync(params: {
  onDataUpdated: () => void;
  onComplete: (timestamp: number) => void;
  onPhaseChange?: (syncing: boolean, phase: 'idle' | 'quick_sync' | 'deep_sync') => void;
  deepDays?: number;
}): Promise<void> {
  if (activeProgressiveSync) {
    return activeProgressiveSync;
  }

  const mod = getAndroidIngestModule();
  if (!mod) {
    return Promise.resolve();
  }

  const deepDays = params.deepDays ?? appConfig.services.deepBackfillDays;

  activeProgressiveSync = (async () => {
    try {
      params.onPhaseChange?.(true, 'quick_sync');
      await runHistoricalBackfill(
        appConfig.services.quickBackfillDays,
        undefined,
        appConfig.services.quickBackfillLimit,
        params.onDataUpdated
      );
      params.onDataUpdated();

      if (scheduledDeepSyncTimer) {
        clearTimeout(scheduledDeepSyncTimer);
      }
      await new Promise<void>((resolve) => {
        scheduledDeepSyncTimer = setTimeout(async () => {
          scheduledDeepSyncTimer = null;
          try {
            params.onPhaseChange?.(true, 'deep_sync');
            await runHistoricalBackfill(
              deepDays,
              undefined,
              appConfig.services.deepBackfillLimit,
              params.onDataUpdated
            );
            params.onComplete(Date.now());
            params.onDataUpdated();
          } finally {
            params.onPhaseChange?.(false, 'idle');
            resolve();
          }
        }, appConfig.services.deepBackfillDelayMs);
      });
    } catch {
      params.onPhaseChange?.(false, 'idle');
    } finally {
      activeProgressiveSync = null;
    }
  })();

  return activeProgressiveSync;
}

export async function getAvailableSimCards(): Promise<SimCardsNativeResult> {
  const mod = getAndroidIngestModule();
  if (!mod || typeof mod.getSimCards !== 'function') {
    return { hasPermission: false, defaultSubscriptionId: -1, sims: [] };
  }
  try {
    return await mod.getSimCards();
  } catch {
    return { hasPermission: false, defaultSubscriptionId: -1, sims: [] };
  }
}

export async function requestSimPhonePermission(): Promise<SimCardsNativeResult> {
  const mod = getAndroidIngestModule();
  if (!mod) {
    return { hasPermission: false, defaultSubscriptionId: -1, sims: [] };
  }
  await ensureDefaultSmsPromptResolved();
  try {
    await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.READ_PHONE_STATE);
  } catch {
    // Ignore permission prompt cancellation
  }
  return getAvailableSimCards();
}

export async function sendConversationMessage(params: {
  addresses: string[];
  body: string;
  mediaUri?: string | null;
  mediaMimeType?: string | null;
  subscriptionId?: number | null;
}): Promise<SendMessageOutcome> {
  const dialable = Array.from(
    new Set(params.addresses.map((a) => toDialableAddress(a)).filter(Boolean))
  );
  const body = params.body.trim();
  const hasMedia = Boolean(params.mediaUri);

  if (dialable.length === 0) {
    return { ok: false, messageIds: [], persistedToSystem: false, errorMessage: 'Select a valid recipient.' };
  }
  if (!body && !hasMedia) {
    return { ok: false, messageIds: [], persistedToSystem: false, errorMessage: 'Enter a message or attach media.' };
  }

  const mod = getAndroidIngestModule();
  if (!mod) {
    return {
      ok: false,
      messageIds: [],
      persistedToSystem: false,
      errorMessage: 'SMS/MMS sending requires a native Android build.',
    };
  }

  // Ensure openSMS holds Default SMS role (and SEND_SMS on legacy Android < 10)
  let perms = await getNativePermissionState();
  if (!perms.defaultSmsApp) {
    perms = await requestDefaultSmsRole();
  }
  if (!perms.defaultSmsApp) {
    return {
      ok: false,
      messageIds: [],
      persistedToSystem: false,
      errorMessage: 'Set openSMS as your Default SMS app to send messages.',
    };
  }
  if (!perms.sendSms) {
    perms = await requestAndroidSmsPermissions();
    if (!perms.sendSms) {
      return {
        ok: false,
        messageIds: [],
        persistedToSystem: false,
        errorMessage: 'SEND_SMS permission is required to send messages.',
      };
    }
  }

  const now = Date.now();
  const source: 'sms' | 'mms' = hasMedia ? 'mms' : 'sms';
  const storedBody = body || (hasMedia ? 'Photo attachment' : '');

  const subId = params.subscriptionId ?? null;
  const localIds: number[] = [];
  for (const addr of dialable) {
    const id = await insertOutboundMessage({
      source,
      recipientAddress: addr,
      body: storedBody,
      mediaUri: params.mediaUri ?? null,
      mediaMimeType: params.mediaMimeType ?? (hasMedia ? 'image/jpeg' : null),
      deliveryStatus: 'sending',
      receivedAt: now,
      subscriptionId: subId,
    });
    localIds.push(id);
  }

  try {
    if (hasMedia) {
      const res = await mod.sendMms(dialable, body, params.mediaUri, subId);
      if (res.status === 'sent') {
        await Promise.all(localIds.map((id) => updateRawMessageDeliveryStatus(id, 'sent')));
        return { ok: true, messageIds: localIds, persistedToSystem: false };
      }

      await Promise.all(localIds.map((id) => updateRawMessageDeliveryStatus(id, 'failed')));
      return {
        ok: false,
        messageIds: localIds,
        persistedToSystem: false,
        carrierFallbackAvailable: res.status === 'carrier_unavailable',
        errorMessage: res.message || 'Carrier MMS configuration unavailable.',
      };
    }

    const res = await mod.sendSms(dialable, body, subId);
    const sysIds = res.systemSmsIds ?? [];
    const nextStatus = res.status === 'failed' ? 'failed' : 'sending';
    await Promise.all(
      localIds.map((id, idx) => updateRawMessageDeliveryStatus(id, nextStatus, sysIds[idx] ?? null))
    );
    return {
      ok: res.status !== 'failed',
      messageIds: localIds,
      persistedToSystem: Boolean(res.persistedToSystem),
      ...(res.status === 'failed' ? { error: 'Failed to send SMS.' } : {}),
    };
  } catch (err) {
    await Promise.all(localIds.map((id) => updateRawMessageDeliveryStatus(id, 'failed')));
    return {
      ok: false,
      messageIds: localIds,
      persistedToSystem: false,
      errorMessage: err instanceof Error ? err.message : 'Failed to send message.',
    };
  }
}

export async function launchSystemMmsFallback(
  addresses: string[],
  body: string,
  mediaUri?: string | null
): Promise<boolean> {
  const mod = getAndroidIngestModule();
  if (!mod) return false;
  try {
    return await mod.launchMmsIntentFallback(
      addresses.map(toDialableAddress).filter(Boolean),
      body,
      mediaUri
    );
  } catch {
    return false;
  }
}

export interface DeleteMessagesOutcome {
  deletedLocalCount: number;
  deletedSystemCount: number;
  isDefaultSmsApp: boolean;
}

export async function deleteMessagesEverywhere(
  messageIds: number[]
): Promise<DeleteMessagesOutcome> {
  const deletedRows = await deleteMessagesByIds(messageIds);
  const mod = getAndroidIngestModule();
  if (!mod || typeof mod.deleteSystemMessages !== 'function') {
    return {
      deletedLocalCount: deletedRows.length,
      deletedSystemCount: 0,
      isDefaultSmsApp: false,
    };
  }

  try {
    const res = await mod.deleteSystemMessages(
      deletedRows.map((r) => ({
        systemSmsId: r.systemSmsId,
        address: r.address,
        body: r.body,
        receivedAt: r.receivedAt,
      }))
    );
    return {
      deletedLocalCount: deletedRows.length,
      deletedSystemCount: Number(res?.deletedCount ?? 0),
      isDefaultSmsApp: Boolean(res?.isDefaultSmsApp),
    };
  } catch {
    return {
      deletedLocalCount: deletedRows.length,
      deletedSystemCount: 0,
      isDefaultSmsApp: false,
    };
  }
}

export async function deleteThreadsEverywhere(
  threadAddresses: string[]
): Promise<DeleteMessagesOutcome> {
  const { deletedCount, systemSmsIds, addresses } =
    await deleteThreadsByAddresses(threadAddresses);
  const mod = getAndroidIngestModule();
  if (!mod || typeof mod.deleteSystemThread !== 'function') {
    return {
      deletedLocalCount: deletedCount,
      deletedSystemCount: 0,
      isDefaultSmsApp: false,
    };
  }

  try {
    const res = await mod.deleteSystemThread(addresses, systemSmsIds);
    return {
      deletedLocalCount: deletedCount,
      deletedSystemCount: Number(res?.deletedCount ?? 0),
      isDefaultSmsApp: Boolean(res?.isDefaultSmsApp),
    };
  } catch {
    return {
      deletedLocalCount: deletedCount,
      deletedSystemCount: 0,
      isDefaultSmsApp: false,
    };
  }
}

export async function markConversationRead(address: string): Promise<boolean> {
  const updated = await markThreadMessagesRead(address);
  const mod = getAndroidIngestModule();
  const nativeUpdated = mod ? await mod.markThreadRead(address).catch(() => false) : false;
  return Number(updated ?? 0) > 0 || Boolean(nativeUpdated);
}

export function subscribeIncomingNativeMessages(
  onMessage: (payload: NativeIncomingMessagePayload) => void
): () => void {
  const mod = getAndroidIngestModule();
  if (!mod) {
    return () => {};
  }
  const subscription = mod.addListener('onIncomingMessage', onMessage);
  return () => {
    subscription.remove();
  };
}

export function subscribeNativeNotificationActions(
  onAction: (payload: NativeNotificationActionPayload) => void
): () => void {
  const mod = getAndroidIngestModule();
  if (!mod) {
    return () => {};
  }
  const subscription = mod.addListener('onNotificationAction', onAction);
  return () => {
    subscription.remove();
  };
}

/**
 * Subscribes to live native `onIncomingMessage` and `onNotificationAction` events
 * while the app is open and updates local SQLite sequentially.
 */
export function startNativeIngestionListeners(onIngested: () => void): () => void {
  const stopMessages = subscribeIncomingNativeMessages((payload) => {
    const raw = normalizeNativePayload(payload);
    if (!raw.body && !raw.mediaUri) return;

    serializeIngestion(async () => {
      await ensureBaseSeeds();
      await ingestMessage(raw);
    })
      .then(() => {
        onIngested();
      })
      .catch(() => {
        // Keep listener resilient if an individual payload fails.
      });
  });

  const stopActions = subscribeNativeNotificationActions((action) => {
    applyNativeNotificationAction(action)
      .then((changed) => {
        if (changed) {
          onIngested();
        }
      })
      .catch(() => {
        // Keep listener resilient
      });
  });

  return () => {
    stopMessages();
    stopActions();
  };
}

export interface EmergencyAlertItem {
  key: string;
  title: string;
  body: string;
  sender: string;
  receivedAt: number;
  severity: EmergencyAlertSeverity;
  source: 'cell_broadcast' | 'sms';
  rawMessageId?: number;
  broadcastId?: string;
}

export async function loadEmergencyAlerts(
  dismissedIds: string[] = []
): Promise<EmergencyAlertItem[]> {
  const dismissedSet = new Set(dismissedIds);
  const mod = getAndroidIngestModule();

  const [nativeRows, smsRows] = await Promise.all([
    mod && typeof mod.getEmergencyAlerts === 'function'
      ? mod.getEmergencyAlerts().catch(() => [])
      : Promise.resolve([]),
    getEmergencyAlertRawMessages().catch(() => []),
  ]);

  const combined: EmergencyAlertItem[] = [];
  const seenKeys = new Set<string>();

  for (const row of nativeRows) {
    if (!row?.id || !row?.body || dismissedSet.has(row.id)) continue;
    const dedupSig = `${Math.floor(Number(row.receivedAt || 0) / 60_000)}:${row.body.trim().toLowerCase()}`;
    if (seenKeys.has(dedupSig)) continue;
    seenKeys.add(dedupSig);
    combined.push({
      key: row.id,
      title: row.title || 'Government Emergency Alert',
      body: row.body,
      sender: 'Cell Broadcast',
      receivedAt: Number(row.receivedAt || Date.now()),
      severity: row.severity || classifyEmergencyAlertSeverity('Cell Broadcast', row.body),
      source: 'cell_broadcast',
      broadcastId: row.id,
    });
  }

  for (const row of smsRows) {
    const itemKey = `sms:${row.id}`;
    if (dismissedSet.has(itemKey)) continue;
    const dedupSig = `${Math.floor(row.receivedAt / 60_000)}:${row.body.trim().toLowerCase()}`;
    if (seenKeys.has(dedupSig)) continue;
    seenKeys.add(dedupSig);
    combined.push({
      key: itemKey,
      title: extractEmergencyAlertTitle(row.sender, row.body),
      body: row.body,
      sender: row.sender,
      receivedAt: row.receivedAt,
      severity: classifyEmergencyAlertSeverity(row.sender, row.body),
      source: 'sms',
      rawMessageId: row.id,
    });
  }

  return combined.sort((a, b) => b.receivedAt - a.receivedAt);
}

export async function deleteEmergencyAlerts(
  alerts: EmergencyAlertItem[]
): Promise<{ deletedCount: number; dismissedBroadcastIds: string[] }> {
  if (alerts.length === 0) {
    return { deletedCount: 0, dismissedBroadcastIds: [] };
  }

  const rawIds: number[] = [];
  const broadcastIds: string[] = [];

  for (const alert of alerts) {
    if (typeof alert.rawMessageId === 'number') {
      rawIds.push(alert.rawMessageId);
    }
    if (alert.broadcastId) {
      broadcastIds.push(alert.broadcastId);
    }
  }

  let deletedCount = 0;
  if (rawIds.length > 0) {
    const outcome = await deleteMessagesEverywhere(rawIds);
    deletedCount += outcome.deletedLocalCount;
  }

  const mod = getAndroidIngestModule();
  for (const broadcastId of broadcastIds) {
    if (mod && typeof mod.deleteSystemEmergencyAlert === 'function') {
      await mod.deleteSystemEmergencyAlert(broadcastId).catch(() => false);
    }
    deletedCount += 1;
  }

  return {
    deletedCount,
    dismissedBroadcastIds: broadcastIds,
  };
}

export async function openSystemEmergencyAlertsSettings(): Promise<boolean> {
  const mod = getAndroidIngestModule();
  if (mod && typeof mod.openEmergencyAlertsSettings === 'function') {
    try {
      const opened = mod.openEmergencyAlertsSettings();
      if (opened) return true;
    } catch {
      // Fallback below
    }
  }
  try {
    await Linking.openSettings();
    return true;
  } catch {
    return false;
  }
}

export function syncNativeNotificationPreferences(prefs: {
  showOnLockScreen: boolean;
  deliveryStatus: boolean;
  deliverySound: boolean;
  groupNotifications: boolean;
}): void {
  const mod = getAndroidIngestModule();
  if (!mod || typeof mod.setNotificationPreferences !== 'function') {
    return;
  }
  try {
    mod.setNotificationPreferences(prefs);
  } catch {
    // Keep JS preferences non-blocking on older native builds
  }
}

export function previewSendFeedbackSound(): void {
  const mod = getAndroidIngestModule();
  if (!mod || typeof mod.playSendFeedbackSound !== 'function') {
    return;
  }
  try {
    mod.playSendFeedbackSound();
  } catch {
    // Safe no-op
  }
}
