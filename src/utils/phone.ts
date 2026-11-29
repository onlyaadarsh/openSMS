/**
 * Normalizes a phone number or DLT alphanumeric sender into a canonical thread key
 * so +91 98765 43210, 09876543210, and 9876543210 share one conversation thread.
 */
export function normalizeThreadAddress(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return 'Unknown';

  // Keep alphanumeric sender IDs (banks, shortcodes, UPI apps) untouched apart from casing/spaces
  if (/[a-zA-Z]/.test(trimmed)) {
    return trimmed;
  }

  const hasPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D/g, '');
  if (!digits) return trimmed;

  // Canonicalize Indian 10-digit mobile numbers across 0 / 91 / +91 prefixes
  if (digits.length === 10 && /^[6-9]/.test(digits)) {
    return `+91${digits}`;
  }
  if (digits.length === 11 && digits.startsWith('0') && /^0[6-9]/.test(digits)) {
    return `+91${digits.slice(1)}`;
  }
  if (digits.length === 12 && digits.startsWith('91') && /^91[6-9]/.test(digits)) {
    return `+${digits}`;
  }

  return hasPlus ? `+${digits}` : digits;
}

/**
 * Formats a dialable phone number for SmsManager while preserving shortcodes.
 */
export function toDialableAddress(raw: string): string {
  const trimmed = raw.trim();
  if (/[a-zA-Z]/.test(trimmed)) return trimmed;
  const cleaned = trimmed.replace(/[\s\-().]/g, '');
  return normalizeThreadAddress(cleaned);
}

/**
 * Extracts 1-2 uppercase initials for clean conversation avatars.
 */
export function getContactInitials(nameOrAddress: string): string {
  const clean = nameOrAddress.trim();
  if (!clean) return '?';
  if (/^[+\d\s\-().]+$/.test(clean)) {
    const digits = clean.replace(/\D/g, '');
    return digits.slice(-2) || '#';
  }
  const words = clean.split(/[\s\-_]+/).filter(Boolean);
  if (words.length >= 2) {
    return `${words[0][0]}${words[1][0]}`.toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase();
}
