import type { RawInputMessage } from '@/parser';

/**
 * Generates realistic Indian bank SMS and UPI notification payloads across
 * the current month and previous month for immediate testing & onboarding demos.
 */
export function buildSampleMessages(now = Date.now()): RawInputMessage[] {
  const hour = 3_600_000;
  const day = 86_400_000;
  const d = (daysBack: number, hourOffset = 0) => now - daysBack * day + hourOffset * hour;

  const d0 = new Date(now);
  const lastMonthDate = new Date(d0.getFullYear(), d0.getMonth() - 1, Math.min(d0.getDate(), 25), 14, 15);
  const lm = (daysOffsetFromLastMonthAnchor: number) =>
    lastMonthDate.getTime() - daysOffsetFromLastMonthAnchor * day;

  return [
    // Current month salary & income
    {
      source: 'sms',
      sender: 'AX-HDFCBK',
      body: 'INR 92,000.00 credited to HDFC Bank A/c **1234 on 01-11-26. Info: ACME TECH SALARY. Avl Bal: INR 1,24,680.50.',
      receivedAt: new Date(d0.getFullYear(), d0.getMonth(), 1, 10, 5).getTime(),
    },
    // Deduplication pair: GPay notification + HDFC Bank SMS 8 seconds apart!
    {
      source: 'notification',
      sender: 'Google Pay',
      packageName: 'com.google.android.apps.nbu.paisa.user',
      body: 'Paid ₹485.00 to Swiggy via Google Pay',
      receivedAt: d(0, -3),
    },
    {
      source: 'sms',
      sender: 'AX-HDFCBK',
      body: 'Rs.485.00 debited from a/c **1234 on 27-11-26 to VPA swiggy@okhdfcbank (UPI Ref No 432788991100). Avl Bal: INR 1,10,420.50.',
      receivedAt: d(0, -3) + 8_000,
    },
    {
      source: 'sms',
      sender: 'VM-AXISBK',
      body: 'Spent INR 340.00 Axis Bank Card no. XX6612 26-11-26 18:10:00 BLUE TOKAI Avl Limit: INR 1,38,400.00',
      receivedAt: d(1, -2),
    },
    {
      source: 'sms',
      sender: 'SBIUPI',
      body: 'Dear UPI user A/C X5678 debited by 245.0 on date 25Nov26 trf to UBER INDIA Refno 432511223344.',
      receivedAt: d(2, -4),
    },
    {
      source: 'sms',
      sender: 'VM-ICICIB',
      body: 'ICICI Bank Acct XX4312 debited for Rs 649.00 on 24-Nov-26; NETFLIX INDIA credited. UPI:432412233445.',
      receivedAt: d(3, -1),
    },
    {
      source: 'sms',
      sender: 'AX-KOTAKB',
      body: 'Sent Rs.799.00 from Kotak Bank AC X3490 to blinkit@kotak via UPI. Ref 432333445566.',
      receivedAt: d(4, -5),
    },
    {
      source: 'sms',
      sender: 'VM-ICICIB',
      body: 'INR 2,499.00 spent using ICICI Bank Card XX9012 on 22-Nov-26 on AMAZON PAY.',
      receivedAt: d(5, -2),
    },
    {
      source: 'sms',
      sender: 'AX-HDFCBK',
      body: 'Spent Rs.1,680.00 On HDFC Bank Card 8821 At APOLLO PHARMACY on 20-11-26.',
      receivedAt: d(6, -3),
    },
    {
      source: 'sms',
      sender: 'VM-AXISBK',
      body: 'INR 199.00 debited from A/c no. XX7789 on 19-11-26 via UPI/P2M/431999887766/SPOTIFY INDIA.',
      receivedAt: d(7, -1),
    },
    {
      source: 'sms',
      sender: 'AX-HDFCBK',
      body: 'Amt Sent Rs.1,499.00 From HDFC Bank A/C *1234 To ACT FIBERNET On 18-11-26 Ref 431800991122.',
      receivedAt: d(8, -2),
    },
    {
      source: 'sms',
      sender: 'SBIINB',
      body: 'Your A/C X5678 has a debit by transfer of Rs 1,250.00 on 16/11/26 to HPCL PETROL PUMP. Avl Bal Rs 41,890.00.',
      receivedAt: d(9, -4),
    },
    {
      source: 'notification',
      sender: 'PhonePe',
      packageName: 'com.phonepe.app',
      body: 'Paid ₹620.00 to Zomato via PhonePe',
      receivedAt: d(10, -2),
    },
    {
      source: 'sms',
      sender: 'AX-KOTAKB',
      body: 'Rs.1,890.00 spent via Kotak Credit Card XX2204 at MYNTRA on 14-Nov-26.',
      receivedAt: d(11, -3),
    },
    {
      source: 'sms',
      sender: 'AX-HDFCBK',
      body: 'INR 450.00 credited to HDFC Bank A/c **1234 on 13-11-26. Info: SWIGGY REFUND.',
      receivedAt: d(12, -1),
    },
    {
      source: 'sms',
      sender: 'AX-HDFCBK',
      body: 'Amt Sent Rs.5,000.00 From HDFC Bank A/C *1234 To SELF TRANSFER On 11-11-26 Ref 431100991122.',
      receivedAt: d(13, -2),
    },

    // Previous month transactions (for month-over-month comparisons & recurring detection)
    {
      source: 'sms',
      sender: 'AX-HDFCBK',
      body: 'INR 92,000.00 credited to HDFC Bank A/c **1234 on 01-10-26. Info: ACME TECH SALARY.',
      receivedAt: lm(20),
    },
    {
      source: 'sms',
      sender: 'VM-ICICIB',
      body: 'ICICI Bank Acct XX4312 debited for Rs 649.00 on 24-Oct-26; NETFLIX INDIA credited. UPI:429812233445.',
      receivedAt: lm(1),
    },
    {
      source: 'sms',
      sender: 'VM-AXISBK',
      body: 'INR 199.00 debited from A/c no. XX7789 on 19-Oct-26 via UPI/P2M/429399887766/SPOTIFY INDIA.',
      receivedAt: lm(5),
    },
    {
      source: 'sms',
      sender: 'AX-HDFCBK',
      body: 'Amt Sent Rs.1,499.00 From HDFC Bank A/C *1234 To ACT FIBERNET On 18-Oct-26 Ref 429200991122.',
      receivedAt: lm(6),
    },
    {
      source: 'sms',
      sender: 'AX-HDFCBK',
      body: 'Spent Rs.3,450.00 On HDFC Bank Card 8821 At DECATHLON on 15-10-26.',
      receivedAt: lm(8),
    },
    {
      source: 'sms',
      sender: 'SBIUPI',
      body: 'Dear UPI user A/C X5678 debited by 540.0 on date 14Oct26 trf to SWIGGY Refno 428811223344.',
      receivedAt: lm(10),
    },
    {
      source: 'sms',
      sender: 'VM-AXISBK',
      body: 'Spent INR 1,850.00 Axis Bank Card no. XX6612 10-10-26 20:15:00 INDIGO AIRLINES Avl Limit: INR 1,40,000.',
      receivedAt: lm(12),
    },

    // Smart Triage Inbox: Active OTP (2 mins ago) + Expired OTP (45 mins ago)
    {
      source: 'sms',
      sender: 'AX-HDFCBK',
      body: '482910 is your OTP for transaction of INR 1,499.00 on HDFC Bank Card XX8821 at Amazon. Do not share OTP with anyone.',
      receivedAt: now - 2 * 60_000,
    },
    {
      source: 'sms',
      sender: 'VM-ICICIB',
      body: 'Your verification code is 739204 for ICICI NetBanking login. Valid for 10 mins. Do not share.',
      receivedAt: now - 45 * 60_000,
    },

    // Smart Triage Inbox: Bills & Due Dates
    {
      source: 'sms',
      sender: 'AX-HDFCBK',
      body: 'HDFC Bank Credit Card XX8821 Statement generated. Total Due: Rs.14,250.00, Min Due: Rs.715.00, Due Date: 05 Dec 2026.',
      receivedAt: d(1, -1),
    },
    {
      source: 'sms',
      sender: 'JD-BESCOM',
      body: 'Dear Customer, your BESCOM electricity bill of Rs.1,840.00 has been generated. Due on 03 Dec 2026.',
      receivedAt: d(2, -1),
    },

    // Smart Triage Inbox: Muted / Promos
    {
      source: 'sms',
      sender: 'AD-HDFCLN',
      body: 'Congratulations! You are eligible for a Pre-approved Personal Loan of Rs.8,00,000 at zero processing fee. Apply now: bit.ly/hdfc-offer',
      receivedAt: d(0, -5),
    },
    {
      source: 'sms',
      sender: 'DM-MYNTRA',
      body: 'Exclusive Offer: Flat 50% off on winter wear! Use code SAVE50 and claim now before midnight.',
      receivedAt: d(3, -3),
    },
  ];
}
