import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { normalizeThreadAddress } from '@/utils/phone';

export type BackgroundSyncPhase = 'idle' | 'quick_30d' | 'deep_180d';

interface AppStoreState {
  hasCompletedOnboarding: boolean;
  hasAcceptedDisclosure: boolean;
  hasRunInitialBackfill: boolean;
  lastBackfillAt: number | null;
  liveListenerActive: boolean;
  isBackgroundSyncing: boolean;
  backgroundSyncPhase: BackgroundSyncPhase;
  dataVersion: number;
  messageVersion: number;
  parserMigrationVersion: number;
  preferredSimSubscriptionId: number | null;
  pinnedThreads: string[];
  setOnboardingComplete: (done: boolean) => void;
  setDisclosureAccepted: (accepted: boolean) => void;
  setInitialBackfillDone: (timestamp: number) => void;
  setLiveListenerActive: (active: boolean) => void;
  setBackgroundSyncState: (syncing: boolean, phase?: BackgroundSyncPhase) => void;
  setPreferredSimSubscriptionId: (subscriptionId: number | null) => void;
  setParserMigrationVersion: (version: number) => void;
  togglePinThread: (threadAddress: string) => void;
  setThreadsPinned: (threadAddresses: string[], pinned: boolean) => void;
  unpinThreads: (threadAddresses: string[]) => void;
  bumpDataVersion: () => void;
  bumpMessageVersion: () => void;
  resetAppState: () => void;
}

export const useAppStore = create<AppStoreState>()(
  persist(
    (set) => ({
      hasCompletedOnboarding: false,
      hasAcceptedDisclosure: false,
      hasRunInitialBackfill: false,
      lastBackfillAt: null,
      liveListenerActive: false,
      isBackgroundSyncing: false,
      backgroundSyncPhase: 'idle',
      dataVersion: 0,
      messageVersion: 0,
      parserMigrationVersion: 0,
      preferredSimSubscriptionId: null,
      pinnedThreads: [],
      setOnboardingComplete: (hasCompletedOnboarding) => set({ hasCompletedOnboarding }),
      setDisclosureAccepted: (hasAcceptedDisclosure) => set({ hasAcceptedDisclosure }),
      setInitialBackfillDone: (lastBackfillAt) =>
        set({ hasRunInitialBackfill: true, lastBackfillAt }),
      setLiveListenerActive: (liveListenerActive) => set({ liveListenerActive }),
      setBackgroundSyncState: (isBackgroundSyncing, backgroundSyncPhase = isBackgroundSyncing ? 'quick_30d' : 'idle') =>
        set({ isBackgroundSyncing, backgroundSyncPhase }),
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
      bumpDataVersion: () =>
        set((s) => ({
          dataVersion: s.dataVersion + 1,
          messageVersion: s.messageVersion + 1,
        })),
      bumpMessageVersion: () =>
        set((s) => ({
          messageVersion: s.messageVersion + 1,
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
        hasRunInitialBackfill: state.hasRunInitialBackfill,
        lastBackfillAt: state.lastBackfillAt,
        parserMigrationVersion: state.parserMigrationVersion,
        preferredSimSubscriptionId: state.preferredSimSubscriptionId,
        pinnedThreads: state.pinnedThreads,
      }),
    }
  )
);
