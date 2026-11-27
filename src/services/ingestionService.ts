import { type BatchIngestSummary, ingestBatchMessages, ingestMessage } from '@/db/queries';
import type { RawInputMessage } from '@/parser';

import {
  drainPendingNativeMessages,
  readAndroidHistoricalSms,
  subscribeIncomingNativeMessages,
} from './nativeBridge';

function toRawInput(payload: {
  source: 'sms' | 'notification';
  sender: string;
  body: string;
  receivedAt: number;
  packageName?: string | null;
}): RawInputMessage {
  return {
    source: payload.source,
    sender: payload.sender,
    body: payload.body,
    receivedAt: payload.receivedAt,
    packageName: payload.packageName ?? undefined,
  };
}

export async function syncPendingNativeEvents(): Promise<BatchIngestSummary> {
  const pending = await drainPendingNativeMessages();
  if (pending.length === 0) {
    return { inserted: 0, deduplicated: 0, otp: 0, bill: 0, promo: 0, skipped: 0 };
  }
  return ingestBatchMessages(pending.map(toRawInput));
}

export async function runHistoricalSmsBackfill(monthsBack = 3): Promise<BatchIngestSummary> {
  const historical = await readAndroidHistoricalSms(monthsBack);
  if (historical.length === 0) {
    return { inserted: 0, deduplicated: 0, otp: 0, bill: 0, promo: 0, skipped: 0 };
  }
  return ingestBatchMessages(historical.map(toRawInput));
}

export function startNativeIngestionListeners(onIngested: () => void): () => void {
  return subscribeIncomingNativeMessages(async (payload) => {
    try {
      await ingestMessage(toRawInput(payload));
      onIngested();
    } catch {
      // Keep background listener resilient if a single malformed message arrives.
    }
  });
}
