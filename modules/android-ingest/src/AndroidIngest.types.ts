export type NativeIncomingMessagePayload = {
  source: 'sms' | 'mms' | 'notification';
  sender?: string;
  originatingAddress?: string;
  body?: string;
  messageBody?: string;
  receivedAt?: number;
  timestampMillis?: number;
  postTime?: number;
  direction?: 'inbound' | 'outbound';
  isRead?: boolean;
  deliveryStatus?: 'received' | 'sending' | 'sent' | 'delivered' | 'failed';
  packageName?: string | null;
  title?: string;
  text?: string;
  mediaUri?: string | null;
  mediaMimeType?: string | null;
  systemSmsId?: string | null;
};

export type SendSmsNativeResult = {
  status: 'sent' | 'failed';
  persistedToSystem: boolean;
  systemSmsIds: string[];
  recipientCount: number;
};

export type SendMmsNativeResult = {
  status: 'sent' | 'carrier_unavailable' | 'failed';
  usedFallbackIntent: boolean;
  message?: string;
};

export type SimCardInfo = {
  subscriptionId: number;
  slotIndex: number;
  carrierName: string;
  displayName: string;
  isDefault: boolean;
};

export type SimCardsNativeResult = {
  hasPermission: boolean;
  defaultSubscriptionId: number;
  sims: SimCardInfo[];
};

export type DeleteSystemMessagesNativeInput = {
  systemSmsId?: string | null;
  address?: string | null;
  body?: string | null;
  receivedAt?: number;
};

export type DeleteSystemSmsResult = {
  deletedCount: number;
  isDefaultSmsApp: boolean;
};

export type EmergencyAlertNativeRecord = {
  id: string;
  title: string;
  body: string;
  receivedAt: number;
  severity: 'extreme' | 'severe' | 'public' | 'test';
  source: 'cell_broadcast';
};

export type NotificationPreferencesNativeInput = {
  showOnLockScreen: boolean;
  deliveryStatus: boolean;
  deliverySound: boolean;
  groupNotifications: boolean;
};

export type AndroidIngestModuleEvents = {
  onIncomingMessage: (params: NativeIncomingMessagePayload) => void;
};
