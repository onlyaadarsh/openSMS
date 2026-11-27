import { NativeModule, registerWebModule } from 'expo';

import type {
  NativeIncomingMessagePayload,
  NativePermissionStatus,
  OpenSmsNativeModuleEvents,
} from './OpenSmsNative.types';

class OpenSmsNativeWebModule extends NativeModule<OpenSmsNativeModuleEvents> {
  isAvailable(): boolean {
    return false;
  }

  async getPermissionStatus(): Promise<NativePermissionStatus> {
    return { readSms: false, receiveSms: false, notificationAccess: false };
  }

  async requestSmsPermissions(): Promise<Record<string, unknown>> {
    return { status: 'unavailable' };
  }

  async openNotificationListenerSettings(): Promise<boolean> {
    return false;
  }

  async drainPendingMessages(): Promise<NativeIncomingMessagePayload[]> {
    return [];
  }

  async readHistoricalSms(): Promise<NativeIncomingMessagePayload[]> {
    return [];
  }
}

export default registerWebModule(OpenSmsNativeWebModule, 'OpenSmsNative');
