import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

interface AppStoreState {
  hasCompletedOnboarding: boolean;
  hasAcceptedDisclosure: boolean;
  hasSeededDemo: boolean;
  hasRunInitialBackfill: boolean;
  lastBackfillAt: number | null;
  liveListenerActive: boolean;
  dataVersion: number;
  setOnboardingComplete: (done: boolean) => void;
  setDisclosureAccepted: (accepted: boolean) => void;
  setDemoSeeded: (seeded: boolean) => void;
  setInitialBackfillDone: (timestamp: number) => void;
  setLiveListenerActive: (active: boolean) => void;
  bumpDataVersion: () => void;
  resetAppState: () => void;
}

export const useAppStore = create<AppStoreState>()(
  persist(
    (set) => ({
      hasCompletedOnboarding: false,
      hasAcceptedDisclosure: false,
      hasSeededDemo: false,
      hasRunInitialBackfill: false,
      lastBackfillAt: null,
      liveListenerActive: false,
      dataVersion: 0,
      setOnboardingComplete: (hasCompletedOnboarding) => set({ hasCompletedOnboarding }),
      setDisclosureAccepted: (hasAcceptedDisclosure) => set({ hasAcceptedDisclosure }),
      setDemoSeeded: (hasSeededDemo) => set({ hasSeededDemo }),
      setInitialBackfillDone: (lastBackfillAt) =>
        set({ hasRunInitialBackfill: true, lastBackfillAt }),
      setLiveListenerActive: (liveListenerActive) => set({ liveListenerActive }),
      bumpDataVersion: () => set((s) => ({ dataVersion: s.dataVersion + 1 })),
      resetAppState: () =>
        set((s) => ({
          hasSeededDemo: false,
          hasRunInitialBackfill: false,
          lastBackfillAt: null,
          dataVersion: s.dataVersion + 1,
        })),
    }),
    {
      name: 'opensms-app-state',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (state) => ({
        hasCompletedOnboarding: state.hasCompletedOnboarding,
        hasAcceptedDisclosure: state.hasAcceptedDisclosure,
        hasSeededDemo: state.hasSeededDemo,
        hasRunInitialBackfill: state.hasRunInitialBackfill,
        lastBackfillAt: state.lastBackfillAt,
      }),
    }
  )
);
