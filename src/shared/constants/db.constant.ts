export type MessageFilterCategory =
  | 'all'
  | 'personal'
  | 'finance'
  | 'otp'
  | 'promo'
  | 'fav';
export type MessageBucket = 'personal' | 'transaction' | 'otp' | 'bill' | 'promo';

export const INITIAL_THREAD_PAGE_SIZE = 25;
export const THREAD_PAGE_STEP = 25;