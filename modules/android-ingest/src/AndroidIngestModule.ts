import { NativeModule, requireNativeModule } from 'expo';
import { Platform } from 'react-native';

import type {
  AndroidIngestModuleEvents,
  DefaultSmsRoleRequestResult,
  DeleteSystemMessagesNativeInput,
  DeleteSystemSmsResult,
  EmergencyAlertNativeRecord,
  NativeIncomingMessagePayload,
  NativeNotificationActionPayload,
  NotificationPreferencesNativeInput,
  SendMmsNativeResult,
  SendSmsNativeResult,
  SimCardsNativeResult,
} from './AndroidIngest.types';

export declare class AndroidIngestNativeModule extends NativeModule<AndroidIngestModuleEvents> {
  isDefaultSmsApp(): boolean;
  isDefaultSmsRoleSupported(): boolean;
  hasResolvedDefaultSmsPrompt(): boolean;
  requestDefaultSmsRole(): Promise<boolean>;
  requestDefaultSmsRoleDetailed(): Promise<DefaultSmsRoleRequestResult>;
  openDefaultSmsSettings(): boolean;
  canPostNotifications(): boolean;
  openAppNotificationSettings(): void;
  getHistoricalSms(
    sinceTimestamp?: number,
    limit?: number
  ): Promise<NativeIncomingMessagePayload[]>;
  drainPendingQueue(): Promise<NativeIncomingMessagePayload[]>;
  drainPendingNotificationActions(): Promise<NativeNotificationActionPayload[]>;
  getSimCards(): Promise<SimCardsNativeResult>;
  sendSms(
    addresses: string[],
    body: string,
    subscriptionId?: number | null
  ): Promise<SendSmsNativeResult>;
  sendMms(
    addresses: string[],
    body: string,
    mediaUri?: string | null,
    subscriptionId?: number | null
  ): Promise<SendMmsNativeResult>;
  launchMmsIntentFallback(
    addresses: string[],
    body: string,
    mediaUri?: string | null
  ): Promise<boolean>;
  markThreadRead(address: string): Promise<boolean>;
  deleteSystemMessages(
    items: DeleteSystemMessagesNativeInput[]
  ): Promise<DeleteSystemSmsResult>;
  deleteSystemThread(
    addresses: string[],
    systemSmsIds: string[]
  ): Promise<DeleteSystemSmsResult>;
  getEmergencyAlerts(): Promise<EmergencyAlertNativeRecord[]>;
  deleteSystemEmergencyAlert(broadcastId: string): Promise<boolean>;
  openEmergencyAlertsSettings(): boolean;
  setNotificationPreferences(prefs: NotificationPreferencesNativeInput): void;
  getNotificationPreferences(): NotificationPreferencesNativeInput;
  playSendFeedbackSound(): void;
}

let cachedModule: AndroidIngestNativeModule | null | undefined;

export function getAndroidIngestNativeModule(): AndroidIngestNativeModule | null {
  if (Platform.OS !== 'android') {
    return null;
  }
  if (cachedModule !== undefined) {
    return cachedModule;
  }
  try {
    cachedModule = requireNativeModule<AndroidIngestNativeModule>('AndroidIngest');
  } catch {
    cachedModule = null;
  }
  return cachedModule;
}

export default getAndroidIngestNativeModule();
