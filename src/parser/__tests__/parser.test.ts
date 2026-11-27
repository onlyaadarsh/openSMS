import { describe, expect, it } from 'vitest';

import {
  classifyMessage,
  computeEnrichmentPatch,
  DEFAULT_CATEGORIES,
  findDuplicateTransaction,
  parseMessage,
  resolveCategoryId,
} from '@/parser';

const NOW = 1_764_220_000_000;

describe('Bank & UPI Parser Registry (15+ realistic Indian SMS & UPI samples)', () => {
  it('1. parses HDFC Bank card debit and avoids trailing balance/helpline', () => {
    const res = parseMessage({
      source: 'sms',
      sender: 'AX-HDFCBK',
      body: 'Spent Rs.1,240.00 On HDFC Bank Card 8821 At SWIGGY on 27-11-26. Avl Bal: INR 45,200.00. Not You? Call 18002586161.',
      receivedAt: NOW,
    });
    expect(res.bucket).toBe('transaction');
    expect(res.transaction).toMatchObject({
      amount: 1240,
      type: 'debit',
      merchant: 'Swiggy',
      paymentMethod: 'Card',
      bankName: 'HDFC Bank',
      accountLast4: '8821',
      balance: 45200,
      matchedBankId: 'hdfc',
    });
  });

  it('2. parses HDFC Bank UPI debit with VPA and reference ID', () => {
    const res = parseMessage({
      source: 'sms',
      sender: 'VM-HDFCBK',
      body: 'Rs.1,850.00 debited from a/c **1234 on 25-11-26 to VPA uber@okaxis (UPI Ref No 432188776655).',
      receivedAt: NOW,
    });
    expect(res.bucket).toBe('transaction');
    expect(res.transaction).toMatchObject({
      amount: 1850,
      type: 'debit',
      merchant: 'Uber',
      paymentMethod: 'UPI',
      accountLast4: '1234',
      referenceId: '432188776655',
    });
  });

  it('3. parses HDFC Bank salary credit', () => {
    const res = parseMessage({
      source: 'sms',
      sender: 'AX-HDFCBK',
      body: 'INR 92,000.00 credited to HDFC Bank A/c **1234 on 01-11-26. Info: ACME TECH SALARY. Avl Bal: INR 1,24,680.50.',
      receivedAt: NOW,
    });
    expect(res.bucket).toBe('transaction');
    expect(res.transaction).toMatchObject({
      amount: 92000,
      type: 'credit',
      bankName: 'HDFC Bank',
      accountLast4: '1234',
      balance: 124680.5,
    });
  });

  it('4. parses ICICI Bank UPI debit', () => {
    const res = parseMessage({
      source: 'sms',
      sender: 'VM-ICICIB',
      body: 'ICICI Bank Acct XX4312 debited for Rs 599.00 on 26-Nov-26; NETFLIX INDIA credited. UPI:432112233445.',
      receivedAt: NOW,
    });
    expect(res.bucket).toBe('transaction');
    expect(res.transaction).toMatchObject({
      amount: 599,
      type: 'debit',
      merchant: 'Netflix India',
      paymentMethod: 'UPI',
      bankName: 'ICICI Bank',
      accountLast4: '4312',
      referenceId: '432112233445',
    });
  });

  it('5. parses ICICI Bank refund credit cleanly without bleeding verbs', () => {
    const res = parseMessage({
      source: 'sms',
      sender: 'VM-ICICIB',
      body: 'Refund of Rs.499.00 from AMAZON PAY credited to your ICICI Bank Acct XX4312 on 26-11-26. Ref 432699112233.',
      receivedAt: NOW,
    });
    expect(res.bucket).toBe('transaction');
    expect(res.transaction).toMatchObject({
      amount: 499,
      type: 'credit',
      merchant: 'Amazon Pay',
      bankName: 'ICICI Bank',
      accountLast4: '4312',
      referenceId: '432699112233',
    });
  });

  it('6. parses SBI UPI bare decimal format', () => {
    const res = parseMessage({
      source: 'sms',
      sender: 'SBIUPI',
      body: 'Dear UPI user A/C X5678 debited by 180.0 on date 26Nov26 trf to CHAI POINT Refno 432155667788.',
      receivedAt: NOW,
    });
    expect(res.bucket).toBe('transaction');
    expect(res.transaction).toMatchObject({
      amount: 180,
      type: 'debit',
      merchant: 'Chai Point',
      paymentMethod: 'UPI',
      bankName: 'SBI',
      accountLast4: '5678',
      referenceId: '432155667788',
    });
  });

  it('7. parses SBI ATM cash withdrawal', () => {
    const res = parseMessage({
      source: 'sms',
      sender: 'ATMSBI',
      body: 'Your A/C X5678 has a debit by ATM withdrawal of Rs 3,000.00 on 25/11/26. Avl Bal Rs 38,890.00.',
      receivedAt: NOW,
    });
    expect(res.bucket).toBe('transaction');
    expect(res.transaction).toMatchObject({
      amount: 3000,
      type: 'debit',
      paymentMethod: 'ATM',
      bankName: 'SBI',
      accountLast4: '5678',
      balance: 38890,
    });
  });

  it('8. parses Axis Bank credit card spend with available limit', () => {
    const res = parseMessage({
      source: 'sms',
      sender: 'VM-AXISBK',
      body: 'Spent INR 760.00 Axis Bank Card no. XX6612 25-11-26 19:42:10 BLUE TOKAI Avl Limit: INR 1,42,000.',
      receivedAt: NOW,
    });
    expect(res.bucket).toBe('transaction');
    expect(res.transaction).toMatchObject({
      amount: 760,
      type: 'debit',
      merchant: 'Blue Tokai',
      paymentMethod: 'Card',
      bankName: 'Axis Bank',
      accountLast4: '6612',
      accountType: 'credit_card',
      balance: 142000,
    });
  });

  it('9. parses Axis Bank UPI P2M transaction', () => {
    const res = parseMessage({
      source: 'sms',
      sender: 'AXISBK',
      body: 'INR 320.00 debited from A/c no. XX7789 on 26-11-26 via UPI/P2M/432199887766/RAPIDO.',
      receivedAt: NOW,
    });
    expect(res.bucket).toBe('transaction');
    expect(res.transaction).toMatchObject({
      amount: 320,
      type: 'debit',
      merchant: 'Rapido',
      paymentMethod: 'UPI',
      bankName: 'Axis Bank',
      accountLast4: '7789',
      referenceId: '432199887766',
    });
  });

  it('10. parses Kotak Bank UPI debit', () => {
    const res = parseMessage({
      source: 'sms',
      sender: 'AX-KOTAKB',
      body: 'Sent Rs.649.00 from Kotak Bank AC X3490 to blinkit@kotak via UPI. Ref 432133445566.',
      receivedAt: NOW,
    });
    expect(res.bucket).toBe('transaction');
    expect(res.transaction).toMatchObject({
      amount: 649,
      type: 'debit',
      merchant: 'Blinkit',
      paymentMethod: 'UPI',
      bankName: 'Kotak Bank',
      accountLast4: '3490',
      referenceId: '432133445566',
    });
  });

  it('11. parses Google Pay, PhonePe, Paytm, and BHIM UPI notifications', () => {
    const gpay = parseMessage({
      source: 'notification',
      sender: 'Google Pay',
      packageName: 'com.google.android.apps.nbu.paisa.user',
      body: 'Paid ₹340.00 to Zepto',
      receivedAt: NOW,
    });
    expect(gpay.transaction).toMatchObject({
      amount: 340,
      type: 'debit',
      merchant: 'Zepto',
      paymentMethod: 'UPI',
      bankName: 'Google Pay',
    });

    const phonepe = parseMessage({
      source: 'notification',
      sender: 'PhonePe',
      packageName: 'com.phonepe.app',
      body: 'Paid ₹620.00 to Zomato via PhonePe',
      receivedAt: NOW,
    });
    expect(phonepe.transaction).toMatchObject({
      amount: 620,
      type: 'debit',
      merchant: 'Zomato',
      paymentMethod: 'UPI',
      bankName: 'PhonePe',
    });

    const paytm = parseMessage({
      source: 'notification',
      sender: 'Paytm',
      packageName: 'net.one97.paytm',
      body: 'Paid Rs.199 to Jio Prepaid',
      receivedAt: NOW,
    });
    expect(paytm.transaction).toMatchObject({
      amount: 199,
      type: 'debit',
      merchant: 'Jio Prepaid',
      paymentMethod: 'UPI',
      bankName: 'Paytm',
    });

    const bhim = parseMessage({
      source: 'notification',
      sender: 'BHIM',
      packageName: 'in.org.npci.upiapp',
      body: 'Received ₹1,500.00 from Ananya via BHIM UPI',
      receivedAt: NOW,
    });
    expect(bhim.transaction).toMatchObject({
      amount: 1500,
      type: 'credit',
      merchant: 'Ananya',
      paymentMethod: 'UPI',
      bankName: 'BHIM',
    });
  });

  it('12. parses self-transfer SMS and categorizes into Transfer', () => {
    const res = parseMessage({
      source: 'sms',
      sender: 'AX-HDFCBK',
      body: 'Amt Sent Rs.10,000.00 From HDFC Bank A/C *1234 To SELF TRANSFER On 26-11-26 Ref 432611223344.',
      receivedAt: NOW,
    });
    expect(res.bucket).toBe('transaction');
    expect(res.transaction?.merchant).toBe('Self Transfer');

    const cats = DEFAULT_CATEGORIES.map((c, i) => ({ id: i + 1, name: c.name }));
    const catId = resolveCategoryId(
      res.transaction!.merchant,
      'Amt Sent To SELF TRANSFER',
      res.transaction!.type,
      [],
      cats
    );
    const transferCat = cats.find((c) => c.name === 'Transfer')!;
    expect(catId).toBe(transferCat.id);
  });
});

describe('Smart Triage Classifier', () => {
  it('13. classifies OTP containing transaction amount into otp bucket, never transaction', () => {
    const res = parseMessage({
      source: 'sms',
      sender: 'AX-HDFCBK',
      body: '482910 is your OTP for transaction of INR 1,499.00 on HDFC Bank Card XX8821 at Amazon. Do not share OTP.',
      receivedAt: NOW,
    });
    expect(res.bucket).toBe('otp');
    expect(res.otp?.code).toBe('482910');
    expect(res.otp?.expiresAt).toBe(NOW + 15 * 60_000);
    expect(res.transaction).toBeUndefined();
  });

  it('14. classifies credit card statement and utility bill reminders into bill bucket', () => {
    const ccBill = parseMessage({
      source: 'sms',
      sender: 'AX-HDFCBK',
      body: 'HDFC Bank Credit Card XX8821 Statement generated. Total Due: Rs.14,250.00, Min Due: Rs.715.00, Due Date: 05 Dec 2026.',
      receivedAt: NOW,
    });
    expect(ccBill.bucket).toBe('bill');
    expect(ccBill.bill?.amount).toBe(14250);
    expect(ccBill.bill?.minDue).toBe(715);
    expect(ccBill.bill?.dueDate).toBe('05 Dec 2026');

    const utilityBill = classifyMessage({
      source: 'sms',
      sender: 'JD-BESCOM',
      body: 'Dear Customer, your BESCOM electricity bill of Rs.1,840.00 has been generated. Due on 03 Dec 2026.',
      receivedAt: NOW,
    });
    expect(utilityBill.bucket).toBe('bill');
    expect(utilityBill.bill?.amount).toBe(1840);
    expect(utilityBill.bill?.dueDate).toBe('03 Dec 2026');
  });

  it('15. mutes promotional spam while preserving real cashback credit alerts', () => {
    const spam = parseMessage({
      source: 'sms',
      sender: 'AD-HDFCLN',
      body: 'Pre-approved Personal Loan of Rs.5,00,000 at zero processing fee. Apply now: bit.ly/offer',
      receivedAt: NOW,
    });
    expect(spam.bucket).toBe('promo');

    const cashback = parseMessage({
      source: 'sms',
      sender: 'AX-HDFCBK',
      body: 'INR 150.00 credited to HDFC Bank A/c **1234. Info: Cashback credited.',
      receivedAt: NOW,
    });
    expect(cashback.bucket).toBe('transaction');
    expect(cashback.transaction?.type).toBe('credit');
  });
});

describe('Deduplication & Categorization Engine', () => {
  it('16. deduplicates GPay notification + HDFC Bank SMS within ±120s and builds enrichment patch', () => {
    const gpay = parseMessage({
      source: 'notification',
      sender: 'Google Pay',
      packageName: 'com.google.android.apps.nbu.paisa.user',
      body: 'Paid ₹485.00 to Swiggy',
      receivedAt: NOW,
    }).transaction!;

    const hdfc = parseMessage({
      source: 'sms',
      sender: 'AX-HDFCBK',
      body: 'Rs.485.00 debited from a/c **1234 on 27-11-26 to VPA swiggy@okaxis (UPI Ref No 432788991100).',
      receivedAt: NOW + 15_000,
    }).transaction!;

    const existingRow = {
      id: 42,
      amount: gpay.amount,
      type: gpay.type,
      merchant: gpay.merchant,
      paymentMethod: gpay.paymentMethod,
      accountId: null,
      referenceId: null,
      timestamp: gpay.timestamp,
    };

    const dup = findDuplicateTransaction(hdfc, [existingRow]);
    expect(dup?.matchedTransaction.id).toBe(42);
    expect(dup?.matchReason).toBe('amount_time_window');

    const patch = computeEnrichmentPatch(existingRow, hdfc, 7);
    expect(patch).toEqual({
      referenceId: '432788991100',
      accountId: 7,
    });
  });

  it('17. deduplicates by identical referenceId even across wider time drift, and rejects distinct payments', () => {
    const txnSameRef = parseMessage({
      source: 'sms',
      sender: 'AX-HDFCBK',
      body: 'Rs.485.00 debited from a/c **1234 to VPA swiggy@okaxis (UPI Ref No 432788991100).',
      receivedAt: NOW + 300_000,
    }).transaction!;

    const byRef = findDuplicateTransaction(txnSameRef, [
      {
        id: 42,
        amount: 485,
        type: 'debit',
        merchant: 'Swiggy',
        paymentMethod: 'UPI',
        accountId: 7,
        referenceId: '432788991100',
        timestamp: NOW,
      },
    ]);
    expect(byRef?.matchReason).toBe('reference_id');

    const distinctTxn = parseMessage({
      source: 'sms',
      sender: 'AX-HDFCBK',
      body: 'Rs.485.00 debited from a/c **1234 to VPA swiggy@okaxis (UPI Ref No 999988887777).',
      receivedAt: NOW + 180_000,
    }).transaction!;

    expect(
      findDuplicateTransaction(distinctTxn, [
        {
          id: 42,
          amount: 485,
          type: 'debit',
          merchant: 'Swiggy',
          paymentMethod: 'UPI',
          accountId: 7,
          referenceId: '432788991100',
          timestamp: NOW,
        },
      ])
    ).toBeNull();
  });

  it('18. maps Indian merchants to default categories and honors custom merchant_rules overrides', () => {
    const cats = DEFAULT_CATEGORIES.map((c, i) => ({ id: i + 1, name: c.name }));
    const idByName = (name: string) => cats.find((c) => c.name === name)!.id;

    expect(resolveCategoryId('Blinkit', '', 'debit', [], cats)).toBe(idByName('Food'));
    expect(resolveCategoryId('IRCTC', '', 'debit', [], cats)).toBe(idByName('Travel'));
    expect(resolveCategoryId('Flipkart', '', 'debit', [], cats)).toBe(idByName('Shopping'));
    expect(resolveCategoryId('Airtel Postpaid', '', 'debit', [], cats)).toBe(idByName('Bills'));
    expect(resolveCategoryId('Netflix India', '', 'debit', [], cats)).toBe(
      idByName('Subscriptions')
    );

    const rules = [
      { keyword: 'swiggy', categoryId: idByName('Food'), isCustom: false },
      { keyword: 'swiggy instamart', categoryId: idByName('Shopping'), isCustom: true },
    ];
    expect(
      resolveCategoryId('Swiggy Instamart', 'paid to swiggy instamart', 'debit', rules, cats)
    ).toBe(idByName('Shopping'));
  });
});
