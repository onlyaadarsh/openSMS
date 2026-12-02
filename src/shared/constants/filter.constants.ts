// src/shared/constants/filter.constants.ts
export enum MessageFilterCategory{
  ALL = 'all',
  PERSONAL = 'personal',
  FINANCE = 'finance',
  OTP = 'otp',
  PROMO = 'promo',
  FAV = 'fav',
}
// export type MessageFilterCategory = 'all' | 'personal' | 'finance' | 'otp' | 'promo';
export const messageFilterCategoryValues = Object.values(MessageFilterCategory);

export const BASE_FILTER_CHIPS: ReadonlyArray<{ id: typeof MessageFilterCategory[keyof typeof MessageFilterCategory]; label: string }> = [
  { id: MessageFilterCategory.ALL, label: 'All' },
  { id: MessageFilterCategory.PERSONAL, label: 'Personal' },
  { id: MessageFilterCategory.FINANCE, label: 'Finance' },
  { id: MessageFilterCategory.OTP, label: 'OTPs' },
  { id: MessageFilterCategory.PROMO, label: 'Promotions' },
];