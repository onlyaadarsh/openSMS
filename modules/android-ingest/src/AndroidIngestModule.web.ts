import { NativeModule, registerWebModule } from 'expo';

import type {
  AndroidIngestModuleEvents,
  DefaultSmsRoleRequestResult,
  DeleteSystemSmsResult,
  NativeIncomingMessagePayload,
  NativeNotificationActionPayload,
  SendMmsNativeResult,
  SendSmsNativeResult,
  SimCardsNativeResult,
} from './AndroidIngest.types';

class AndroidIngestWebModule extends NativeModule<AndroidIngestModuleEvents> {
  isDefaultSmsApp(): boolean {
    return false;
  }

  isDefaultSmsRoleSupported(): boolean {
    return false;
  }

  hasResolvedDefaultSmsPrompt(): boolean {
    return true;
  }

  async requestDefaultSmsRole(): Promise<boolean> {
    return false;
  }

  async requestDefaultSmsRoleDetailed(): Promise<DefaultSmsRoleRequestResult> {
    return {
      isDefaultSmsApp: false,
      alreadyDefault: false,
      promptShown: false,
      activityResultReceived: false,
      resultCode: 0,
    };
  }

  openDefaultSmsSettings(): boolean {
    return false;
  }

  canPostNotifications(): boolean {
    return false;
  }

  openAppNotificationSettings(): void {
    // No-op on web.
  }

  async getHistoricalSms(): Promise<NativeIncomingMessagePayload[]> {
    return [];
  }

  async drainPendingQueue(): Promise<NativeIncomingMessagePayload[]> {
    return [];
  }

  async drainPendingNotificationActions(): Promise<NativeNotificationActionPayload[]> {
    return [];
  }

  async getSimCards(): Promise<SimCardsNativeResult> {
    return {
      hasPermission: false,
      defaultSubscriptionId: -1,
      sims: [],
    };
  }

  async sendSms(): Promise<SendSmsNativeResult> {
    return {
      status: 'failed',
      persistedToSystem: false,
      systemSmsIds: [],
      recipientCount: 0,
    };
  }

  async sendMms(): Promise<SendMmsNativeResult> {
    return {
      status: 'carrier_unavailable',
      usedFallbackIntent: false,
      message: 'MMS unavailable on web',
    };
  }

  async launchMmsIntentFallback(): Promise<boolean> {
    return false;
  }

  async markThreadRead(): Promise<boolean> {
    return false;
  }

  async deleteSystemMessages(): Promise<DeleteSystemSmsResult> {
    return { deletedCount: 0, isDefaultSmsApp: false };
  }

  async deleteSystemThread(): Promise<DeleteSystemSmsResult> {
    return { deletedCount: 0, isDefaultSmsApp: false };
  }
}

export function getAndroidIngestNativeModule(): null {
  return null;
}

export default registerWebModule(AndroidIngestWebModule, 'AndroidIngest');
