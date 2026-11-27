export type NativeIncomingMessagePayload = {
  source: 'sms' | 'notification';
  sender: string;
  body: string;
  receivedAt: number;
  packageName?: string | null;
};

export type NativePermissionStatus = {
  readSms: boolean;
  receiveSms: boolean;
  notificationAccess: boolean;
};

export type OpenSmsNativeModuleEvents = {
  onIncomingMessage: (params: NativeIncomingMessagePayload) => void;
};
