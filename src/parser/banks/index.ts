import type { BankParser } from '../types';
import { axisParser } from './axis';
import { hdfcParser } from './hdfc';
import { iciciParser } from './icici';
import { kotakParser } from './kotak';
import { sbiParser } from './sbi';
import { upiGenericParser } from './upiGeneric';

/**
 * Ordered registry of bank & UPI parsers.
 * Specific banks run first; upiGeneric serves as the universal fallback for
 * GPay, PhonePe, Paytm, and other Indian banks.
 */
export const BANK_PARSERS: BankParser[] = [
  hdfcParser,
  iciciParser,
  sbiParser,
  axisParser,
  kotakParser,
  upiGenericParser,
];

export { axisParser, hdfcParser, iciciParser, kotakParser, sbiParser, upiGenericParser };
