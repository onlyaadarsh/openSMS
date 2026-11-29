import { useEffect, useState } from 'react';
import { Keyboard, Platform } from 'react-native';

/**
 * Tracks the active soft keyboard height (in dp) on Android where edge-to-edge
 * keeps the root window full-screen instead of shrinking under adjustResize.
 */
export function useAndroidKeyboardHeight(enabled = true): number {
  const [height, setHeight] = useState(0);

  useEffect(() => {
    if (Platform.OS !== 'android' || !enabled) {
      setHeight(0);
      return;
    }

    const showSub = Keyboard.addListener('keyboardDidShow', (event) => {
      const next = Math.max(0, Math.round(event.endCoordinates?.height ?? 0));
      setHeight(next);
    });
    const hideSub = Keyboard.addListener('keyboardDidHide', () => {
      setHeight(0);
    });

    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, [enabled]);

  return height;
}
