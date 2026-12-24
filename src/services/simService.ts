import { useCallback, useEffect, useMemo, useState } from 'react';

import { appConfig } from '@/config';
import { useAppStore } from '@/store';

import {
  getAvailableSimCards,
  requestSimPhonePermission,
  type SimCardInfo,
  type SimCardsNativeResult,
} from './ingestionService';

let cachedSimState: SimCardsNativeResult | null = null;
let inFlightSimLoad: Promise<SimCardsNativeResult> | null = null;

async function fetchSimState(force = false): Promise<SimCardsNativeResult> {
  if (cachedSimState && !force) {
    return cachedSimState;
  }
  if (inFlightSimLoad && !force) {
    return inFlightSimLoad;
  }

  inFlightSimLoad = getAvailableSimCards()
    .then((res) => {
      cachedSimState = res;
      return res;
    })
    .finally(() => {
      inFlightSimLoad = null;
    });

  return inFlightSimLoad;
}

export function formatSimBadgeLabel(
  sim: SimCardInfo | null,
  hasPermission: boolean
): string {
  if (!sim) {
    return hasPermission ? 'SIM' : 'SIM';
  }
  const shortCarrier = (sim.carrierName || sim.displayName || '')
    .trim()
    .split(/[\s\-_]+/)[0]
    ?.slice(0, appConfig.ui.simCarrierLabelMaxLength);
  if (shortCarrier) {
    return `${sim.slotIndex} · ${shortCarrier}`;
  }
  return `SIM ${sim.slotIndex}`;
}

export function formatSimOperatorLabel(sim: SimCardInfo): string {
  const shortCarrier = (sim.carrierName || sim.displayName || '')
    .trim()
    .split(/[\s\-_]+/)[0]
    ?.slice(0, appConfig.ui.simCarrierLabelMaxLength);
  return shortCarrier || `SIM ${sim.slotIndex}`;
}

export function buildSimLabelMap(
  sims: SimCardInfo[],
  _hasPermission: boolean
): Record<number, string> {
  if (sims.length <= 1) return {};
  const map: Record<number, string> = {};
  for (const sim of sims) {
    map[sim.subscriptionId] = formatSimOperatorLabel(sim);
  }
  return map;
}

export function useSimCards() {
  const preferredSubId = useAppStore((s) => s.preferredSimSubscriptionId);
  const setPreferredSubId = useAppStore((s) => s.setPreferredSimSubscriptionId);

  const [simState, setSimState] = useState<SimCardsNativeResult>(
    () =>
      cachedSimState ?? {
        hasPermission: false,
        defaultSubscriptionId: -1,
        sims: [],
      }
  );

  const refresh = useCallback(async (force = false) => {
    const res = await fetchSimState(force);
    setSimState((prev) =>
      prev.hasPermission === res.hasPermission &&
      prev.defaultSubscriptionId === res.defaultSubscriptionId &&
      prev.sims.length === res.sims.length &&
      prev.sims.every(
        (s, idx) =>
          s.subscriptionId === res.sims[idx]?.subscriptionId &&
          s.carrierName === res.sims[idx]?.carrierName
      )
        ? prev
        : res
    );
    return res;
  }, []);

  const requestPermissionAndRefresh = useCallback(async () => {
    const res = await requestSimPhonePermission();
    cachedSimState = res;
    setSimState(res);
    return res;
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const activeSim = useMemo(() => {
    if (simState.sims.length === 0) return null;
    if (preferredSubId != null) {
      const preferred = simState.sims.find((s) => s.subscriptionId === preferredSubId);
      if (preferred) return preferred;
    }
    const def = simState.sims.find(
      (s) => s.subscriptionId === simState.defaultSubscriptionId || s.isDefault
    );
    return def ?? simState.sims[0];
  }, [simState, preferredSubId]);

  const badgeLabel = useMemo(
    () => formatSimBadgeLabel(activeSim, simState.hasPermission),
    [activeSim, simState.hasPermission]
  );

  return {
    sims: simState.sims,
    hasPermission: simState.hasPermission,
    defaultSubscriptionId: simState.defaultSubscriptionId,
    activeSim,
    selectedSubscriptionId: activeSim?.subscriptionId ?? preferredSubId,
    badgeLabel,
    setSelectedSubscriptionId: setPreferredSubId,
    refresh,
    requestPermissionAndRefresh,
  };
}
