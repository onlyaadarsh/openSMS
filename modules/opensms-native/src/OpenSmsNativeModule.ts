import { NativeModule, requireOptionalNativeModule } from 'expo';

import type {
  NativeIncomingMessagePayload,
  NativePermissionStatus,
  OpenSmsNativeModuleEvents,
} from './OpenSmsNative.types';

export declare class OpenSmsNativeModule extends NativeModule<OpenSmsNativeModuleEvents> {
  isAvailable(): boolean;
  getPermissionStatus(): Promise<NativePermissionStatus>;
  requestSmsPermissions(): Promise<Record<string, unknown>>;
  openNotificationListenerSettings(): Promise<boolean>;
  drainPendingMessages(): Promise<NativeIncomingMessagePayload[]>;
  readHistoricalSms(monthsBack: number): Promise<NativeIncomingMessagePayload[]>;
}

export default requireOptionalNativeModule<OpenSmsNativeModule>('OpenSmsNative');
