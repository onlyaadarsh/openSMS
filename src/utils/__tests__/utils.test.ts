import { describe, expect, it } from 'vitest';

import { formatCurrency, formatIndianNumber } from '@/utils/currency';
import {
  createBackupPayload,
  parseBackupPayload,
  transactionsToCsv,
} from '@/utils/exportFormat';
import { computeMessageFingerprint } from '@/utils/hash';
import {
  expandThreadAddressVariants,
  getContactInitials,
  normalizeThreadAddress,
  toDialableAddress,
} from '@/utils/phone';

describe('Currency & Export Utilities', () => {
  it('formats INR with Indian lakhs/crores grouping and signs', () => {
    expect(formatIndianNumber(142850.5)).toBe('1,42,850.5');
    expect(formatCurrency(1250000, { compact: true })).toBe('₹12.5L');
    expect(formatCurrency(485, { showSign: true, type: 'debit' })).toBe('-₹485');
    expect(formatCurrency(92000, { showSign: true, type: 'credit' })).toBe('+₹92,000');
  });

  it('escapes CSV formulas and serializes/validates local JSON backup', () => {
    const csv = transactionsToCsv([
      {
        id: 1,
        timestamp: 1_764_220_000_000,
        type: 'debit',
        amount: 450,
        currency: 'INR',
        merchant: '=SUM(A1)',
        categoryName: 'Food',
        paymentMethod: 'UPI',
        bankName: 'HDFC Bank',
        accountLast4: '1234',
        referenceId: '4321',
        isExcluded: false,
        notes: 'Lunch, team',
      },
    ]);
    expect(csv).toContain("'=SUM(A1)");
    expect(csv).toContain('"Lunch, team"');

    const payloadText = createBackupPayload({
      categories: [],
      accounts: [],
      merchantRules: [],
      rawMessages: [],
      transactions: [],
    });
    const parsed = parseBackupPayload(payloadText);
    expect(parsed.app).toBe('openSMS');
    expect(parsed.version).toBe(1);
    expect(() => parseBackupPayload('{"invalid":true}')).toThrow();
  });

  it('produces deterministic fingerprints invariant to whitespace', () => {
    const a = computeMessageFingerprint('sms', 'AX-HDFCBK', 'Rs.100  debited', 1_764_220_020_000);
    const b = computeMessageFingerprint('sms', 'ax-hdfcbk', 'Rs.100 debited', 1_764_220_030_000);
    expect(a).toBe(b);
  });

  it('normalizes phone numbers and generates contact initials consistently', () => {
    expect(normalizeThreadAddress('9876543210')).toBe('+919876543210');
    expect(normalizeThreadAddress('098765 43210')).toBe('+919876543210');
    expect(normalizeThreadAddress('+91-9876543210')).toBe('+919876543210');
    expect(normalizeThreadAddress('AX-HDFCBK')).toBe('AX-HDFCBK');
    expect(toDialableAddress('098765 43210')).toBe('+919876543210');
    expect(getContactInitials('Rohan Sharma')).toBe('RS');
    expect(getContactInitials('+919876543210')).toBe('10');
    expect(expandThreadAddressVariants('+919876543210')).toEqual(
      expect.arrayContaining(['+919876543210', '9876543210', '09876543210', '919876543210'])
    );
    expect(expandThreadAddressVariants('AX-HDFCBK')).toEqual(['AX-HDFCBK']);
  });
});
