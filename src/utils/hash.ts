/**
 * Computes a deterministic 64-bit hex fingerprint for raw messages to prevent
 * re-ingesting identical SMS/notifications across historical backfills.
 */
export function computeMessageFingerprint(
  source: 'sms' | 'mms' | 'notification',
  sender: string,
  body: string,
  receivedAt: number,
  direction: 'inbound' | 'outbound' = 'inbound'
): string {
  const normSender = sender.trim().toLowerCase();
  const normBody = body.trim().replace(/\s+/g, ' ');
  const minuteBucket = Math.floor(receivedAt / 60_000);
  const input = `${direction}|${source}|${normSender}|${minuteBucket}|${normBody}`;

  let h1 = 0x811c9dc5;
  let h2 = 0x811c9dc5 ^ 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + i;
    h2 = Math.imul(h2, 0x01000193);
  }
  const p1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const p2 = (h2 >>> 0).toString(16).padStart(8, '0');
  return `${p1}${p2}`;
}
