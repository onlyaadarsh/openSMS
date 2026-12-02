import { DateRangePreset } from "@/store";

const MONTHS_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

const DAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function startOfDayMs(timestamp: number): number {
  const d = new Date(timestamp);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

export function startOfMonthMs(date = new Date()): number {
  return new Date(date.getFullYear(), date.getMonth(), 1, 0, 0, 0, 0).getTime();
}

export function endOfMonthMs(date = new Date()): number {
  return new Date(date.getFullYear(), date.getMonth() + 1, 0, 23, 59, 59, 999).getTime();
}

export function previousMonthRangeMs(date = new Date()): { start: number; end: number } {
  const prev = new Date(date.getFullYear(), date.getMonth() - 1, 1);
  return {
    start: startOfMonthMs(prev),
    end: endOfMonthMs(prev),
  };
}

export function daysAgoMs(days: number, fromMs = Date.now()): number {
  return fromMs - days * 86_400_000;
}

export function formatTimeOnly(timestamp: number): string {
  const d = new Date(timestamp);
  let hours = d.getHours();
  const minutes = String(d.getMinutes()).padStart(2, '0');
  const ampm = hours >= 12 ? 'PM' : 'AM';
  hours = hours % 12 || 12;
  return `${hours}:${minutes} ${ampm}`;
}

export function formatShortDate(timestamp: number): string {
  const d = new Date(timestamp);
  const day = String(d.getDate()).padStart(2, '0');
  const mon = MONTHS_SHORT[d.getMonth()];
  return `${day} ${mon}`;
}

export function formatFullDate(timestamp: number): string {
  const d = new Date(timestamp);
  const day = String(d.getDate()).padStart(2, '0');
  const mon = MONTHS_SHORT[d.getMonth()];
  return `${day} ${mon} ${d.getFullYear()}, ${formatTimeOnly(timestamp)}`;
}

export function formatRelativeDate(timestamp: number, now = Date.now()): string {
  const todayStart = startOfDayMs(now);
  const yesterdayStart = todayStart - 86_400_000;
  if (timestamp >= todayStart) {
    return `Today, ${formatTimeOnly(timestamp)}`;
  }
  if (timestamp >= yesterdayStart) {
    return `Yesterday, ${formatTimeOnly(timestamp)}`;
  }
  return `${formatShortDate(timestamp)}, ${formatTimeOnly(timestamp)}`;
}

export function formatWeekdayShort(timestamp: number): string {
  return DAYS_SHORT[new Date(timestamp).getDay()];
}

export function formatMonthYear(date = new Date()): string {
  return `${MONTHS_SHORT[date.getMonth()]} ${date.getFullYear()}`;
}

export function isWithinMinutes(timestamp: number, minutes: number, now = Date.now()): boolean {
  return now - timestamp <= minutes * 60_000;
}

export function formatThreadTime(ts: number, todayStart: number): string {
  if (ts >= todayStart) return formatTimeOnly(ts);
  if (ts >= todayStart - 86_400_000) return 'Yesterday';
  return formatShortDate(ts);
}


export function resolveDateRange(preset: DateRangePreset): { start: number | null; end: number | null } {
  const now = Date.now();
  switch (preset) {
    case '7d':
      return { start: daysAgoMs(7, now), end: now };
    case '30d':
      return { start: daysAgoMs(30, now), end: now };
    case 'this_month':
      return { start: startOfMonthMs(new Date(now)), end: endOfMonthMs(new Date(now)) };
    case 'last_month':
      return previousMonthRangeMs(new Date(now));
    default:
      return { start: null, end: null };
  }
}