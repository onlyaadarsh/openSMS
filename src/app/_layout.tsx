import '../global.css';

import { useMigrations } from 'drizzle-orm/expo-sqlite/migrator';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useState } from 'react';
import { AppState, StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import migrations from '@drizzle/migrations';
import { AppText } from '@/components';
import { ensureBaseSeeds, initDatabase, type OpenSmsDatabase } from '@/db';
import { startNativeIngestionListeners, syncPendingNativeEvents } from '@/services';
import { useAppStore, useThemeStore } from '@/store';
import { AppThemeProvider, useTheme } from '@/theme';

SplashScreen.preventAutoHideAsync().catch(() => {});

function AppRootNavigator({ readyDb }: { readyDb: OpenSmsDatabase }) {
  const { theme } = useTheme();
  const { success, error } = useMigrations(readyDb, migrations);
  const bumpDataVersion = useAppStore((s) => s.bumpDataVersion);
  const setLiveListenerActive = useAppStore((s) => s.setLiveListenerActive);
  const [hydrated, setHydrated] = useState(
    () => useAppStore.persist.hasHydrated() && useThemeStore.persist.hasHydrated()
  );
  const [dbReady, setDbReady] = useState(false);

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
    if (!success) return;
    let mounted = true;
    ensureBaseSeeds()
      .then(() => syncPendingNativeEvents())
      .then((res) => {
        if (!mounted) return;
        if (res.inserted + res.deduplicated + res.otp + res.bill > 0) {
          bumpDataVersion();
        }
        setDbReady(true);
      })
      .catch(() => {
        if (mounted) setDbReady(true);
      });
    return () => {
      mounted = false;
    };
  }, [success, bumpDataVersion]);

  useEffect(() => {
    if (!dbReady) return;
    const stopNative = startNativeIngestionListeners(() => {
      bumpDataVersion();
    });
    setLiveListenerActive(true);

    const appSub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        syncPendingNativeEvents()
          .then((res) => {
            if (res.inserted + res.deduplicated + res.otp + res.bill > 0) {
              bumpDataVersion();
            }
          })
          .catch(() => {});
      }
    });

    return () => {
      stopNative();
      setLiveListenerActive(false);
      appSub.remove();
    };
  }, [dbReady, bumpDataVersion, setLiveListenerActive]);

  useEffect(() => {
    if (hydrated && (dbReady || error)) {
      SplashScreen.hideAsync().catch(() => {});
    }
  }, [hydrated, dbReady, error]);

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
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: theme.colors.background },
          animation: 'slide_from_right',
        }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="onboarding" />
        <Stack.Screen name="disclosure" />
        <Stack.Screen
          name="parser-lab"
          options={{
            presentation: 'modal',
            animation: 'slide_from_bottom',
          }}
        />
      </Stack>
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
          SplashScreen.hideAsync().catch(() => {});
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
