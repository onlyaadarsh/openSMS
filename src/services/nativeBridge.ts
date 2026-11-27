import { Platform } from 'react-native';

import OpenSmsNativeModule, {
  type NativeIncomingMessagePayload,
  type NativePermissionStatus,
} from '../../modules/opensms-native';

export interface BridgePermissionState extends NativePermissionStatus {
  nativeAvailable: boolean;
}

export function isNativeBridgeAvailable(): boolean {
  if (Platform.OS !== 'android' || !OpenSmsNativeModule) {
    return false;
  }
  try {
    return Boolean(OpenSmsNativeModule.isAvailable());
  } catch {
    return false;
  }
}

export async function getNativePermissionState(): Promise<BridgePermissionState> {
  if (!isNativeBridgeAvailable() || !OpenSmsNativeModule) {
    return {
      nativeAvailable: false,
      readSms: false,
      receiveSms: false,
      notificationAccess: false,
    };
  }
  try {
    const status = await OpenSmsNativeModule.getPermissionStatus();
    return {
      nativeAvailable: true,
      ...status,
    };
  } catch {
    return {
      nativeAvailable: false,
      readSms: false,
      receiveSms: false,
      notificationAccess: false,
    };
  }
}

export async function requestAndroidSmsPermissions(): Promise<BridgePermissionState> {
  if (!isNativeBridgeAvailable() || !OpenSmsNativeModule) {
    return getNativePermissionState();
  }
  try {
    await OpenSmsNativeModule.requestSmsPermissions();
  } catch {
    // Permission request may be cancelled or unavailable in Expo Go.
  }
  return getNativePermissionState();
}

export async function openAndroidNotificationAccessSettings(): Promise<boolean> {
  if (!isNativeBridgeAvailable() || !OpenSmsNativeModule) {
    return false;
  }
  try {
    return await OpenSmsNativeModule.openNotificationListenerSettings();
  } catch {
    return false;
  }
}

export async function readAndroidHistoricalSms(
  monthsBack = 3
): Promise<NativeIncomingMessagePayload[]> {
  if (!isNativeBridgeAvailable() || !OpenSmsNativeModule) {
    return [];
  }
  return OpenSmsNativeModule.readHistoricalSms(monthsBack);
}

export async function drainPendingNativeMessages(): Promise<NativeIncomingMessagePayload[]> {
  if (!isNativeBridgeAvailable() || !OpenSmsNativeModule) {
    return [];
  }
  try {
    return await OpenSmsNativeModule.drainPendingMessages();
  } catch {
    return [];
  }
}

export function subscribeIncomingNativeMessages(
  onMessage: (payload: NativeIncomingMessagePayload) => void
): () => void {
  if (!isNativeBridgeAvailable() || !OpenSmsNativeModule) {
    return () => {};
  }
  const subscription = OpenSmsNativeModule.addListener('onIncomingMessage', onMessage);
  return () => {
    subscription.remove();
  };
}
