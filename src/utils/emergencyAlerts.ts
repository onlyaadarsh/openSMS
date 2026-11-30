export type EmergencyAlertSeverity = 'extreme' | 'severe' | 'public' | 'test';

const GOV_ALERT_SENDER_PATTERNS: RegExp[] = [
  /^([A-Z]{2}-)?NDMA/i,
  /^([A-Z]{2}-)?SDMA/i,
  /^([A-Z]{2}-)?SACHET/i,
  /CELLBROADCAST/i,
  /CELL[\s_-]?BROADCAST/i,
  /WIRELESS[\s_-]?EMERGENCY/i,
  /EMERGENCY[\s_-]?ALERT/i,
  /GOV[\s_-]?ALERT/i,
  /^(?:112|1070|1077|1078)$/,
];

const STRONG_ALERT_BODY_PATTERNS: RegExp[] = [
  /\b(?:presidential|national|extreme|severe|public safety|amber|wireless emergency)\s+alert\b/i,
  /\bemergency\s+alert\s*[:\-]/i,
  /\bcell\s+broadcasting?\s+system\b/i,
  /\bnational\s+disaster\s+management\s+authority\b/i,
  /\bstate\s+disaster\s+management\s+authority\b/i,
  /\bdepartment\s+of\s+telecommunications?\b.*\b(?:alert|broadcast|test\s+message)\b/i,
  /\b(?:sachet|ndma)\b.*\b(?:alert|warning|evacuate|cyclone|flood|earthquake|tsunami|test\s+message)\b/i,
  /\b(?:tsunami|earthquake|flash\s+flood|cyclone|landslide)\s+(?:warning|alert)\b.*\b(?:govt|government|authority|evacuate|shelter)\b/i,
];

/**
 * Returns true when an SMS/broadcast originates from a government emergency
 * broadcast channel or contains an official emergency alert payload.
 */
export function isEmergencyAlertMessage(sender: string, body: string): boolean {
  const cleanSender = sender.trim();
  const cleanBody = body.trim();
  if (!cleanBody) return false;

  if (GOV_ALERT_SENDER_PATTERNS.some((re) => re.test(cleanSender))) {
    // Require alert/warning/broadcast language unless sender is explicitly a broadcast channel
    if (
      /CELLBROADCAST|WIRELESS[\s_-]?EMERGENCY|EMERGENCY[\s_-]?ALERT|NDMA|SACHET|SDMA/i.test(
        cleanSender
      )
    ) {
      return true;
    }
    return /\b(alert|warning|emergency|evacuate|disaster|cyclone|flood|earthquake|tsunami)\b/i.test(
      cleanBody
    );
  }

  return STRONG_ALERT_BODY_PATTERNS.some((re) => re.test(cleanBody));
}

export function classifyEmergencyAlertSeverity(
  sender: string,
  body: string
): EmergencyAlertSeverity {
  const text = `${sender} ${body}`;
  if (/\b(test(?:ing)?\s+(?:message|alert)|sample\s+test(?:ing)?(?:\s+message)?|mock\s+drill)\b/i.test(text)) {
    return 'test';
  }
  if (/\b(extreme|presidential|national\s+alert|tsunami|earthquake|evacuate\s+immediately)\b/i.test(text)) {
    return 'extreme';
  }
  if (/\b(severe|cyclone|flood|landslide|storm|amber\s+alert)\b/i.test(text)) {
    return 'severe';
  }
  return 'public';
}

export function extractEmergencyAlertTitle(sender: string, body: string): string {
  const firstLine = body
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find(Boolean);

  if (firstLine) {
    const colonMatch = firstLine.match(/^([^:]{3,48}):\s+/);
    if (colonMatch) {
      return colonMatch[1].trim();
    }
  }

  if (/NDMA|SACHET/i.test(`${sender} ${body}`)) {
    return 'NDMA Emergency Alert';
  }
  if (/CELL\s*BROADCAST/i.test(`${sender} ${body}`)) {
    return 'Wireless Emergency Alert';
  }
  return sender.trim() || 'Government Emergency Alert';
}
