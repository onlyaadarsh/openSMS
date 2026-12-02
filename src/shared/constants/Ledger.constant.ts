import { DateRangePreset } from "@/store";

export const PRESET_LABEL: Record<DateRangePreset, string> = {
  all: 'All Time',
  '7d': '7D',
  '30d': '30D',
  this_month: 'This Month',
  last_month: 'Last Month',
};

export const PRESET_HEADING_LABEL: Record<DateRangePreset, string> = {
  all: 'ALL TIME',
  '7d': 'LAST 7 DAYS',
  '30d': 'LAST 30 DAYS',
  this_month: 'THIS MONTH',
  last_month: 'LAST MONTH',
};