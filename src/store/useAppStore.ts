import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { normalizeThreadAddress } from '@/utils/phone';

export type BackgroundSyncPhase = 'idle' | 'quick_sync' | 'deep_sync';

export interface NotificationPreferences {
  showOnLockScreen: boolean;
  deliveryStatus: boolean;
  deliverySound: boolean;
  groupNotifications: boolean;
}

export const DEFAULT_NOTIFICATION_PREFERENCES: NotificationPreferences = {
  showOnLockScreen: true,
  deliveryStatus: true,
  deliverySound: true,
  groupNotifications: true,
};

interface AppStoreState {
  hasCompletedOnboarding: boolean;
  hasAcceptedDisclosure: boolean;
  hasPromptedNotificationPermission: boolean;
  hasRunInitialBackfill: boolean;
  lastBackfillAt: number | null;
  liveListenerActive: boolean;
  isBackgroundSyncing: boolean;
  backgroundSyncPhase: BackgroundSyncPhase;
  dataVersion: number;
  messageVersion: number;
  readStateVersion: number;
  parserMigrationVersion: number;
  preferredSimSubscriptionId: number | null;
  pinnedThreads: string[];
  dismissedEmergencyAlertIds: string[];
  notificationPrefs: NotificationPreferences;
  setOnboardingComplete: (done: boolean) => void;
  setDisclosureAccepted: (accepted: boolean) => void;
  setNotificationPermissionPrompted: (prompted: boolean) => void;
  setInitialBackfillDone: (timestamp: number) => void;
  setLiveListenerActive: (active: boolean) => void;
  setBackgroundSyncState: (syncing: boolean, phase?: BackgroundSyncPhase) => void;
  setPreferredSimSubscriptionId: (subscriptionId: number | null) => void;
  setParserMigrationVersion: (version: number) => void;
  togglePinThread: (threadAddress: string) => void;
  setThreadsPinned: (threadAddresses: string[], pinned: boolean) => void;
  unpinThreads: (threadAddresses: string[]) => void;
  dismissEmergencyAlerts: (ids: string[]) => void;
  setNotificationPref: <K extends keyof NotificationPreferences>(
    key: K,
    value: NotificationPreferences[K]
  ) => void;
  bumpDataVersion: () => void;
  bumpMessageVersion: () => void;
  bumpAllReadMessage: () => void;
  resetAppState: () => void;
}

export const useAppStore = create<AppStoreState>()(
  persist(
    (set) => ({
      hasCompletedOnboarding: false,
      hasAcceptedDisclosure: false,
      hasPromptedNotificationPermission: false,
      hasRunInitialBackfill: false,
      lastBackfillAt: null,
      liveListenerActive: false,
      isBackgroundSyncing: false,
      backgroundSyncPhase: 'idle',
      dataVersion: 0,
      messageVersion: 0,
      readStateVersion: 0,
      parserMigrationVersion: 0,
      preferredSimSubscriptionId: null,
      pinnedThreads: [],
      dismissedEmergencyAlertIds: [],
      notificationPrefs: { ...DEFAULT_NOTIFICATION_PREFERENCES },
      setOnboardingComplete: (hasCompletedOnboarding) => set({ hasCompletedOnboarding }),
      setDisclosureAccepted: (hasAcceptedDisclosure) => set({ hasAcceptedDisclosure }),
      setNotificationPermissionPrompted: (hasPromptedNotificationPermission) =>
        set({ hasPromptedNotificationPermission }),
      setInitialBackfillDone: (lastBackfillAt) =>
        set({ hasRunInitialBackfill: true, lastBackfillAt }),
      setLiveListenerActive: (liveListenerActive) => set({ liveListenerActive }),
      setBackgroundSyncState: (
        isBackgroundSyncing,
        backgroundSyncPhase = isBackgroundSyncing ? 'quick_sync' : 'idle'
      ) => set({ isBackgroundSyncing, backgroundSyncPhase }),
      setPreferredSimSubscriptionId: (preferredSimSubscriptionId) =>
        set({ preferredSimSubscriptionId }),
      setParserMigrationVersion: (parserMigrationVersion) => set({ parserMigrationVersion }),
      togglePinThread: (threadAddress) =>
        set((s) => {
          const norm = normalizeThreadAddress(threadAddress) || threadAddress.trim();
          if (!norm) return s;
          const exists = s.pinnedThreads.includes(norm);
          return {
            pinnedThreads: exists
              ? s.pinnedThreads.filter((t) => t !== norm)
              : [norm, ...s.pinnedThreads],
          };
        }),
      setThreadsPinned: (threadAddresses, pinned) =>
        set((s) => {
          const norms = Array.from(
            new Set(threadAddresses.map((a) => normalizeThreadAddress(a) || a.trim()).filter(Boolean))
          );
          if (norms.length === 0) return s;
          if (!pinned) {
            const removeSet = new Set(norms);
            return {
              pinnedThreads: s.pinnedThreads.filter((t) => !removeSet.has(t)),
            };
          }
          const existing = new Set(s.pinnedThreads);
          const toAdd = norms.filter((n) => !existing.has(n));
          return toAdd.length > 0
            ? { pinnedThreads: [...toAdd, ...s.pinnedThreads] }
            : s;
        }),
      unpinThreads: (threadAddresses) =>
        set((s) => {
          const removeSet = new Set(
            threadAddresses.map((a) => normalizeThreadAddress(a) || a.trim()).filter(Boolean)
          );
          if (removeSet.size === 0) return s;
          return {
            pinnedThreads: s.pinnedThreads.filter((t) => !removeSet.has(t)),
          };
        }),
      dismissEmergencyAlerts: (ids) =>
        set((s) => {
          const clean = ids.map((id) => id.trim()).filter(Boolean);
          if (clean.length === 0) return s;
          const existing = new Set(s.dismissedEmergencyAlertIds);
          const next = [...s.dismissedEmergencyAlertIds];
          let changed = false;
          for (const id of clean) {
            if (!existing.has(id)) {
              existing.add(id);
              next.push(id);
              changed = true;
            }
          }
          return changed ? { dismissedEmergencyAlertIds: next } : s;
        }),
      setNotificationPref: (key, value) =>
        set((s) => ({
          notificationPrefs: {
            ...DEFAULT_NOTIFICATION_PREFERENCES,
            ...s.notificationPrefs,
            [key]: value,
          },
        })),
      bumpDataVersion: () =>
        set((s) => ({
          dataVersion: s.dataVersion + 1,
          messageVersion: s.messageVersion + 1,
        })),
      bumpMessageVersion: () =>
        set((s) => ({
          messageVersion: s.messageVersion + 1,
        })),
      bumpAllReadMessage: () =>
        set((s) => ({
          readStateVersion: s.readStateVersion + 1,
        })),
      resetAppState: () =>
        set((s) => ({
          hasRunInitialBackfill: false,
          lastBackfillAt: null,
          pinnedThreads: [],
          dataVersion: s.dataVersion + 1,
          messageVersion: s.messageVersion + 1,
        })),
    }),
    {
      name: 'opensms-app-state',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (state) => ({
        hasCompletedOnboarding: state.hasCompletedOnboarding,
        hasAcceptedDisclosure: state.hasAcceptedDisclosure,
        hasPromptedNotificationPermission: state.hasPromptedNotificationPermission,
        hasRunInitialBackfill: state.hasRunInitialBackfill,
        lastBackfillAt: state.lastBackfillAt,
        parserMigrationVersion: state.parserMigrationVersion,
        preferredSimSubscriptionId: state.preferredSimSubscriptionId,
        pinnedThreads: state.pinnedThreads,
        dismissedEmergencyAlertIds: state.dismissedEmergencyAlertIds,
        notificationPrefs: state.notificationPrefs,
      }),
    }
  )
);
