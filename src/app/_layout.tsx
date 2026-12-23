import '../global.css';

import { useMigrations } from 'drizzle-orm/expo-sqlite/migrator';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { memo, useEffect, useRef, useState } from 'react';
import { AppState, StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AppText } from '@/components';
import { appConfig } from '@/config';
import { DASHBOARD_PREFETCH_DELAY_MS } from '@/shared/constants';
import {
    CURRENT_PARSER_MIGRATION_VERSION,
    ensureBaseSeeds,
    initDatabase,
    type OpenSmsDatabase,
    prefetchDashboardSummary,
    runParserReclassificationMigration,
} from '@/db';
import {
    ensureDefaultSmsRoleOnLaunch,
    getNativePermissionState,
    startBackgroundProgressiveSync,
    startNativeIngestionListeners,
    syncNativeNotificationPreferences,
    syncPendingNativeEvents,
} from '@/services';
import { DEFAULT_NOTIFICATION_PREFERENCES, useAppStore, useThemeStore } from '@/store';
import { useConfigStore } from '@/store/useConfigStore';
import { AppThemeProvider, useTheme } from '@/theme';
import migrations from '@drizzle/migrations';

SplashScreen.preventAutoHideAsync().catch(() => { });

export const unstable_settings = {
  anchor: '(tabs)',
};

const AppNavigator = memo(function AppNavigator({
  hasCompletedOnboarding,
}: {
  hasCompletedOnboarding: boolean;
}) {
  const { theme } = useTheme();

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: {
          backgroundColor: theme.colors.background,
        },
        animation: 'slide_from_right',
      }}
    >
      <Stack.Protected guard={hasCompletedOnboarding}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="chat/[address]" />
        <Stack.Screen name="compose" />
        <Stack.Screen name="settings/theme" />
        <Stack.Screen name="settings/budgets" />
        <Stack.Screen name="settings/notifications" />
        <Stack.Screen name="settings/permissions" />
        <Stack.Screen name="settings/privacy" />
        <Stack.Screen name="settings/emergency-alerts" />
        <Stack.Screen name="settings/privacy-policy" />
        <Stack.Screen name="settings/user-agreement" />
      </Stack.Protected>

      <Stack.Protected guard={!hasCompletedOnboarding}>
        <Stack.Screen name="onboarding" />
      </Stack.Protected>
    </Stack>
  );
});

function AppRootNavigator({ readyDb }: { readyDb: OpenSmsDatabase }) {
  const { theme } = useTheme();
  const { success, error } = useMigrations(readyDb, migrations);
  const hasCompletedOnboarding = useAppStore((s) => s.hasCompletedOnboarding);
  const hasRunInitialBackfill = useAppStore((s) => s.hasRunInitialBackfill);
  const setInitialBackfillDone = useAppStore((s) => s.setInitialBackfillDone);
  const setBackgroundSyncState = useAppStore((s) => s.setBackgroundSyncState);
  const bumpDataVersion = useAppStore((s) => s.bumpDataVersion);
  const setLiveListenerActive = useAppStore((s) => s.setLiveListenerActive);
  const [hydrated, setHydrated] = useState(
    () => useAppStore.persist.hasHydrated() && useThemeStore.persist.hasHydrated()
  );
  const [dbReady, setDbReady] = useState(false);
  const syncConfig = useConfigStore((state) => state.syncConfig);
  const configHydrated = useConfigStore((state) => state.isHydrated);
  const hasRunLaunchRoleCheckRef = useRef(false);

  useEffect(() => {
    syncConfig().catch((configError) => {
      console.error('[Config] Failed to load local configuration', configError);
    });
  }, [syncConfig]);

  useEffect(() => {
    const check = () => {
      if (useAppStore.persist.hasHydrated() && useThemeStore.persist.hasHydrated()) {
        setHydrated(true);
      }
    };
    const u1 = useAppStore.persist.onFinishHydration(check);
    const u2 = useThemeStore.persist.onFinishHydration(check);
    check();
    return () => {
      u1();
      u2();
    };
  }, []);

  useEffect(() => {
    if (!success || !hydrated || !configHydrated) return;
    let mounted = true;
    const migrateIfNeeded = async () => {
      await ensureBaseSeeds();
      let didMigrate = false;
      const store = useAppStore.getState();
      syncNativeNotificationPreferences({
        ...DEFAULT_NOTIFICATION_PREFERENCES,
        ...store.notificationPrefs,
      });
      if (store.parserMigrationVersion < CURRENT_PARSER_MIGRATION_VERSION) {
        const mig = await runParserReclassificationMigration();
        store.setParserMigrationVersion(CURRENT_PARSER_MIGRATION_VERSION);
        didMigrate = mig.updated > 0 || mig.removed > 0;
      }
      const res = await syncPendingNativeEvents();
      if (!mounted) return;
      if (didMigrate || res.inserted + res.deduplicated + res.otp + res.bill + res.actionsApplied > 0) {
        bumpDataVersion();
      }
      setDbReady(true);
    };

    migrateIfNeeded().catch((error) => {
      console.error('App database initialization failed:', error);
      if (mounted) {
        setDbReady(true);
      }
    });
    return () => {
      mounted = false;
    };
  }, [success, hydrated, configHydrated, bumpDataVersion]);

  useEffect(() => {
    if (!dbReady) return;

    const warmTimer = setTimeout(() => {
      prefetchDashboardSummary().catch(() => { });
    }, DASHBOARD_PREFETCH_DELAY_MS);

    syncPendingNativeEvents()
      .then((res) => {
        if (res.inserted + res.deduplicated + res.otp + res.bill + res.actionsApplied > 0) {
          bumpDataVersion();
        }
      })
      .catch(() => { });

    let stopNative: (() => void) | null = startNativeIngestionListeners(() => {
      bumpDataVersion();
    });
    setLiveListenerActive(true);

    const appSub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        if (!stopNative) {
          stopNative = startNativeIngestionListeners(() => {
            bumpDataVersion();
          });
          setLiveListenerActive(true);
        }
        syncPendingNativeEvents()
          .then((res) => {
            if (res.inserted + res.deduplicated + res.otp + res.bill + res.actionsApplied > 0) {
              bumpDataVersion();
            }
          })
          .catch(() => { });
      } else if (state === 'background') {
        stopNative?.();
        stopNative = null;
        setLiveListenerActive(false);
      }
    });

    return () => {
      clearTimeout(warmTimer);
      stopNative?.();
      stopNative = null;
      setLiveListenerActive(false);
      appSub.remove();
    };
  }, [dbReady, bumpDataVersion, setLiveListenerActive]);

  // If onboarding is finished and deep backfill hasn't run yet, sync the configured ranges.
  useEffect(() => {
    if (!dbReady || !hasCompletedOnboarding || hasRunInitialBackfill) return;
    let cancelled = false;
    getNativePermissionState()
      .then((perms) => {
        if (cancelled) return;
        if (perms.nativeAvailable && perms.readSms) {
          startBackgroundProgressiveSync({
            onDataUpdated: bumpDataVersion,
            onComplete: setInitialBackfillDone,
            onPhaseChange: setBackgroundSyncState,
            deepDays: appConfig.services.deepBackfillDays,
          }).catch(() => { });
        }
      })
      .catch(() => { });
    return () => {
      cancelled = true;
    };
  }, [
    dbReady,
    hasCompletedOnboarding,
    hasRunInitialBackfill,
    bumpDataVersion,
    setInitialBackfillDone,
    setBackgroundSyncState,
  ]);

  useEffect(() => {
    if (hydrated && configHydrated && (dbReady || error)) {
      SplashScreen.hideAsync().catch(() => { });
    }
  }, [hydrated, configHydrated, dbReady, error]);

  // Immediately check Default SMS role on launch without interrupting the welcome screen;
  // runtime permissions remain gated until the user triggers and resolves the Default SMS prompt.
  useEffect(() => {
    if (!hydrated || !configHydrated || !dbReady) return;
    if (hasRunLaunchRoleCheckRef.current) return;
    hasRunLaunchRoleCheckRef.current = true;

    let cancelled = false;
    const runLaunchRoleCheck = async () => {
      await SplashScreen.hideAsync().catch(() => { });
      if (cancelled) return;
      await ensureDefaultSmsRoleOnLaunch({
        promptIfMissing: false,
      });
    };

    runLaunchRoleCheck().catch(() => { });
    return () => {
      cancelled = true;
    };
  }, [hydrated, configHydrated, dbReady]);

  if (error) {
    return (
      <View style={[styles.center, { backgroundColor: theme.colors.background }]}>
        <AppText variant="subtitle" colorRole="negative">
          Local SQLite Migration Error
        </AppText>
        <AppText variant="body" colorRole="secondary" style={{ marginTop: 8, textAlign: 'center' }}>
          {error.message}
        </AppText>
      </View>
    );
  }

  if (!hydrated || !dbReady) {
    return <View style={[styles.center, { backgroundColor: theme.colors.background }]} />;
  }

  return (
    <>
      <StatusBar style={theme.isDark ? 'light' : 'dark'} />
      <AppNavigator hasCompletedOnboarding={hasCompletedOnboarding} />
    </>
  );
}

function DatabaseBootstrap() {
  const { theme } = useTheme();
  const [readyDb, setReadyDb] = useState<OpenSmsDatabase | null>(null);
  const [initError, setInitError] = useState<Error | null>(null);

  useEffect(() => {
    let active = true;
    initDatabase()
      .then((instance) => {
        if (active) setReadyDb(instance);
      })
      .catch((err) => {
        if (active) {
          setInitError(err instanceof Error ? err : new Error(String(err)));
          // SplashScreen.hideAsync().catch(() => { });
        }
      });
    return () => {
      active = false;
    };
  }, []);

  if (initError) {
    return (
      <View style={[styles.center, { backgroundColor: theme.colors.background }]}>
        <AppText variant="subtitle" colorRole="negative">
          SQLite Initialization Error
        </AppText>
        <AppText variant="body" colorRole="secondary" style={{ marginTop: 8, textAlign: 'center' }}>
          {initError.message}
        </AppText>
      </View>
    );
  }

  if (!readyDb) {
    return <View style={[styles.center, { backgroundColor: theme.colors.background }]} />;
  }

  return <AppRootNavigator readyDb={readyDb} />;
}

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={styles.root}>
      <SafeAreaProvider>
        <AppThemeProvider>
          <DatabaseBootstrap />
        </AppThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
});
