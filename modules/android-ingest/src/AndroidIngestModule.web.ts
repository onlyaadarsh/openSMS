import { NativeModule, registerWebModule } from 'expo';

import type {
  AndroidIngestModuleEvents,
  DeleteSystemSmsResult,
  NativeIncomingMessagePayload,
  SendMmsNativeResult,
  SendSmsNativeResult,
  SimCardsNativeResult,
} from './AndroidIngest.types';

class AndroidIngestWebModule extends NativeModule<AndroidIngestModuleEvents> {
  isDefaultSmsApp(): boolean {
    return false;
  }

  async requestDefaultSmsRole(): Promise<boolean> {
    return false;
  }

  isNotificationAccessEnabled(): boolean {
    return false;
  }

  canPostNotifications(): boolean {
    return false;
  }

  openAppNotificationSettings(): void {
    // No-op on web.
  }

  openNotificationAccessSettings(): void {
    // No-op on web.
  }

  async getHistoricalSms(): Promise<NativeIncomingMessagePayload[]> {
    return [];
  }

  async drainPendingQueue(): Promise<NativeIncomingMessagePayload[]> {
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
