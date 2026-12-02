import { MessageFilterCategory } from "./db.constant";

export const BASE_FILTER_CHIPS: Array<{ id: MessageFilterCategory; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'personal', label: 'Personal' },
  { id: 'finance', label: 'Finance' },
  { id: 'otp', label: 'OTPs' },
  { id: 'promo', label: 'Promotions' },
];


export const TIME_META_TEXT_STYLE = { fontSize: 10 } as const;
export const THREAD_FOOTER_TEXT_STYLE = { fontSize: 11 } as const;
export const MAX_MESSAGES = 400;