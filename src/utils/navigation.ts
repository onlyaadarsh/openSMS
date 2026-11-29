import { router } from 'expo-router';

let lastBackDispatchAt = 0;

/**
 * Safely navigates back when Stack history exists, avoiding direct `router.dismiss`
 * dispatches that emit unhandled `POP { count: 1 }` errors during Fast Refresh or on tabs.
 */
export function navigateBackSafe(): void {
  const now = Date.now();
  if (now >= lastBackDispatchAt && now - lastBackDispatchAt < 350) {
    return;
  }
  lastBackDispatchAt = now;

  try {
    if (router.canGoBack()) {
      router.back();
      return;
    }
  } catch {
    // Fall through to safe root replacement
  }
  router.replace('/(tabs)');
}
