// src/shared/constants/filter.constants.ts
export type MessageFilterCategory = 'all' | 'personal' | 'finance' | 'otp' | 'promo';

export const BASE_FILTER_CHIPS: ReadonlyArray<{ id: MessageFilterCategory; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'personal', label: 'Personal' },
  { id: 'finance', label: 'Finance' },
  { id: 'otp', label: 'OTPs' },
  { id: 'promo', label: 'Promotions' },
];