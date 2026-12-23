import { describe, expect, it } from 'vitest';

import {
  classifyMessage,
  classifySelfTransferHeuristic,
  computeEnrichmentPatch,
  DEFAULT_CATEGORIES,
  findDuplicateTransaction,
  findPairedSelfTransfers,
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

  it('treats a completed mobile recharge as a Bills debit even when the SMS says credited', () => {
    const body =
      'Jio mobile recharge of Rs.349.00 was successful. The amount has been credited to your prepaid number.';
    const result = parseMessage({
      source: 'sms',
      sender: 'VM-JIO',
      body,
      receivedAt: NOW,
    });

    expect(result.bucket).toBe('transaction');
    expect(result.transaction).toMatchObject({
      amount: 349,
      type: 'debit',
      merchant: 'Jio Recharge',
    });

    const categories = DEFAULT_CATEGORIES.map((category, index) => ({
      id: index + 1,
      name: category.name,
    }));
    expect(
      resolveCategoryId(
        result.transaction!.merchant,
        body,
        result.transaction!.type,
        [],
        categories
      )
    ).toBe(categories.find((category) => category.name === 'Bills')!.id);

    const refund = parseMessage({
      source: 'sms',
      sender: 'VM-JIO',
      body: 'Refund of Rs.349 for Jio mobile recharge was credited back to your account.',
      receivedAt: NOW,
    });
    expect(refund.transaction).toMatchObject({ amount: 349, type: 'credit' });
  });
});

describe('Smart Triage Classifier', () => {
  it('13. classifies OTP containing transaction amount and Indian phrasing into otp bucket', () => {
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

    const spaced = parseMessage({
      source: 'sms',
      sender: 'AD-SWIGGY',
      body: 'Your OTP for Swiggy login is 739104. Valid for 10 mins.',
      receivedAt: NOW,
    });
    expect(spaced.bucket).toBe('otp');
    expect(spaced.otp?.code).toBe('739104');

    const branded = parseMessage({
      source: 'sms',
      sender: 'JD-AMAZON',
      body: '619420 is your Amazon verification code. Do not share OTP.',
      receivedAt: NOW,
    });
    expect(branded.bucket).toBe('otp');
    expect(branded.otp?.code).toBe('619420');

    const aadhaar = parseMessage({
      source: 'sms',
      sender: 'AD-ADHAAR-T',
      body: '598662 is OTP for Aadhaar (XX8013) (valid for 10 mins) at NIC. Use Aadhaar app/myaadhaar.uidai.gov.in to avail Aadhaar services -UIDAI',
      receivedAt: NOW,
    });
    expect(aadhaar.bucket).toBe('otp');
    expect(aadhaar.otp?.code).toBe('598662');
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

    const personal = parseMessage({
      source: 'sms',
      sender: '+919876543210',
      body: 'Hey, are we still meeting at 6 PM near Indiranagar?',
      receivedAt: NOW,
    });
    expect(personal.bucket).toBe('personal');
    expect(personal.transaction).toBeUndefined();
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

  it('19. extracts clean merchants (with Miscellaneous fallback), differentiates Salary vs Credit Card Bills vs PayLater vs P2P Transfers, and blocks junk notices', () => {
    const cats = DEFAULT_CATEGORIES.map((c, i) => ({ id: i + 1, name: c.name }));
    const idByName = (name: string) => cats.find((c) => c.name === name)!.id;

    // 1) ICICI account-to-account transfer must not extract "dispute or SMS BLOCK..."
    const iciciTransferBody =
      'ICICI Bank Acct XX410 debited with Rs 1,000.00 on 02-Nov-26 & Acct XX369 credited.IMPS:630609613736. Call 18002662 for dispute or SMS BLOCK 410 to 9215676766';
    const iciciTransfer = parseMessage({
      source: 'sms',
      sender: 'BP-ICICIT-S',
      body: iciciTransferBody,
      receivedAt: NOW,
    });
    expect(iciciTransfer.transaction?.merchant).toBe('Acct XX369');
    expect(
      resolveCategoryId(iciciTransfer.transaction!.merchant, iciciTransferBody, 'debit', [], cats)
    ).toBe(idByName('Transfer'));

    // 2) CRED Wallet debit with boilerplate -> merchant "Miscellaneous", category "Transfer"
    const credWalletBody =
      'Update from CRED wallet:\n\nYou have successfully paid Rs.30000.0 and your updated wallet balance is Rs.46.0. \n\nFor any queries or support, call 080-62752800.';
    const credWallet = parseMessage({
      source: 'sms',
      sender: 'CP-CREDWL-S',
      body: credWalletBody,
      receivedAt: NOW,
    });
    expect(credWallet.transaction).toMatchObject({
      amount: 30000,
      type: 'debit',
      merchant: 'Miscellaneous',
      balance: 46,
    });
    expect(
      resolveCategoryId(credWallet.transaction!.merchant, credWalletBody, 'debit', [], cats)
    ).toBe(idByName('Transfer'));

    // 3) PayLater availed spend -> DEBIT & non-Salary; PayLater approved limit -> non-transaction
    const axioSpendBody =
      'Thank you for availing Pay Later credit of Rs320.0. For more info click https://u.axio.ac/axo/DlQ1dbmNk1gBMa To report misuse call 180012001637 -axio';
    const axioSpend = parseMessage({
      source: 'sms',
      sender: 'AX-AxioPe-S',
      body: axioSpendBody,
      receivedAt: NOW,
    });
    expect(axioSpend.transaction).toMatchObject({
      amount: 320,
      type: 'debit',
      merchant: 'Axio Pay Later',
    });
    expect(
      resolveCategoryId(axioSpend.transaction!.merchant, axioSpendBody, 'debit', [], cats)
    ).not.toBe(idByName('Salary'));

    const axioApproved = parseMessage({
      source: 'sms',
      sender: 'JM-AxioPe-S',
      body: 'Dear Customer, \nYour Pay Later a/c is created with an Approved Credit of Rs.30000.',
      receivedAt: NOW,
    });
    expect(axioApproved.bucket).toBe('personal');
    expect(axioApproved.transaction).toBeUndefined();

    // 4) Credit card repayment confirmation -> Bills (never Salary)
    const axisCcPayBody =
      'Payment of INR 27856 has been received towards your Axis Bank Credit Card XX0798 on 22-11-26 - Axis Bank';
    const axisCcPay = parseMessage({
      source: 'sms',
      sender: 'AD-AXISBK-S',
      body: axisCcPayBody,
      receivedAt: NOW,
    });
    expect(axisCcPay.transaction).toMatchObject({
      amount: 27856,
      type: 'credit',
      merchant: 'Axis Bank Credit Card',
    });
    expect(
      resolveCategoryId(axisCcPay.transaction!.merchant, axisCcPayBody, 'credit', [], cats)
    ).toBe(idByName('Bills'));

    const idfcCcPay = parseMessage({
      source: 'sms',
      sender: 'VM-IDFCFB-S',
      body: 'Thank you for payment of INR 751.10 towards your FIRST Classic Credit Card XX4043 on 22 Nov 2026. IDFC FIRST Bank',
      receivedAt: NOW,
    });
    expect(idfcCcPay.transaction).toMatchObject({
      amount: 751.1,
      type: 'credit',
      merchant: 'IDFC Credit Card',
    });

    // 5) Slice CRED Club outflow -> merchant "CRED Club", category "Bills"
    const sliceCredBody =
      'Rs. 27,852 sent from a/c xx2172 on 22-Nov-26 to CRED Club (UPI Ref: 632635343461). Not you? Call 08048329999 - slice';
    const sliceCred = parseMessage({
      source: 'sms',
      sender: 'VM-SLCBNK-S',
      body: sliceCredBody,
      receivedAt: NOW,
    });
    expect(sliceCred.transaction).toMatchObject({
      amount: 27852,
      type: 'debit',
      merchant: 'CRED Club',
    });
    expect(
      resolveCategoryId(sliceCred.transaction!.merchant, sliceCredBody, 'debit', [], cats)
    ).toBe(idByName('Bills'));

    // 6) True corporate CMS Salary -> Salary; PLCC Loan & P2P money received -> Transfer/Other (not Salary)
    const salaryCmsBody =
      'ICICI Bank Account XX410 credited:Rs. 79,733.00 on 31-Jul-26. Info CMS* CMS5794989315*M2P SOLUT. Available Balance is Rs. 94,908.20.';
    const salaryCms = parseMessage({
      source: 'sms',
      sender: 'JK-ICICIT-S',
      body: salaryCmsBody,
      receivedAt: NOW,
    });
    expect(salaryCms.transaction).toMatchObject({
      amount: 79733,
      type: 'credit',
      merchant: 'M2P Solut',
    });
    expect(
      resolveCategoryId(salaryCms.transaction!.merchant, salaryCmsBody, 'credit', [], cats)
    ).toBe(idByName('Salary'));

    const p2pCreditBody =
      'Dear Customer, Acct XX410 is credited with Rs 100.00 on 22-Nov-26 from PRABHAKAR SINGH. UPI:669269732868-ICICI Bank.';
    const p2pCredit = parseMessage({
      source: 'sms',
      sender: 'AX-ICICIT-S',
      body: p2pCreditBody,
      receivedAt: NOW,
    });
    expect(p2pCredit.transaction?.merchant).toBe('Prabhakar Singh');
    expect(
      resolveCategoryId(p2pCredit.transaction!.merchant, p2pCreditBody, 'credit', [], cats)
    ).toBe(idByName('Transfer'));

    const plccBody =
      'ICICI Bank Account XX410 credited:Rs. 2,00,000.00 on 07-Nov-26. Info CMS* CC ICICI PLCC*ICICI BAN. Available Balance is Rs. 2,01,365.20.';
    const plcc = parseMessage({
      source: 'sms',
      sender: 'BP-ICICIT-S',
      body: plccBody,
      receivedAt: NOW,
    });
    expect(resolveCategoryId(plcc.transaction!.merchant, plccBody, 'credit', [], cats)).not.toBe(
      idByName('Salary')
    );

    // 7) Kotak FX reversal limit leak, Juspay, Multiline Axis, PNB thru, Meesho refund, and non-txn notices
    const kotakFx = parseMessage({
      source: 'sms',
      sender: 'JM-KOTAKB-S',
      body: 'Txn of SGD 1.38 at ORACLE  SINGAPORE has been reversed on your Kotak Credit Card x7163 on 31-Oct-2026. Available Limit: INR 99000.',
      receivedAt: NOW,
    });
    expect(kotakFx.transaction).toBeUndefined();

    const juspay = parseMessage({
      source: 'sms',
      sender: 'JM-JUSPAY-S',
      body: 'Your Apay Wallet balance is debited for INR 625.16. Reference Number is 669282658699. If not you? call 180012001637 - SMS via Juspay',
      receivedAt: NOW,
    });
    expect(juspay.transaction?.merchant).toBe('Amazon Pay');

    const axisMultiline = parseMessage({
      source: 'sms',
      sender: 'VM-AXISBK-S',
      body: 'Spent INR 3255\nAxis Bank Card no. XX0798\n11-10-26 11:02:51 IST\nFLIPKART PA\nAvl Limit: INR 105716\nNot you? SMS BLOCK 0798 to 919951860002',
      receivedAt: NOW,
    });
    expect(axisMultiline.transaction?.merchant).toBe('Flipkart Pa');
    expect(
      resolveCategoryId(axisMultiline.transaction!.merchant, 'FLIPKART PA', 'debit', [], cats)
    ).toBe(idByName('Shopping'));

    const pnbThru = parseMessage({
      source: 'sms',
      sender: 'PNBSMS',
      body: 'A/c X5062 debited INR 2.00 Dt 20-11-26 20:19:03 to Google Cloud thru UPI:632478780647.Bal INR 25.66 Not u?Fwd this SMS to 9264092640 to block UPI.-PNB',
      receivedAt: NOW,
    });
    expect(pnbThru.transaction?.merchant).toBe('Google Cloud');
    expect(resolveCategoryId('Google Cloud', pnbThru.transaction!.merchant, 'debit', [], cats)).toBe(
      idByName('Subscriptions')
    );

    const meeshoRefund = parseMessage({
      source: 'sms',
      sender: 'JK-SLCBNK-S',
      body: 'Refund of Rs. 144 from Meesho has been successfully processed to your credit card xxxx2098 - slice',
      receivedAt: NOW,
    });
    expect(meeshoRefund.transaction?.merchant).toBe('Meesho');
    expect(
      resolveCategoryId('Meesho', 'Refund from Meesho', 'credit', [], cats)
    ).toBe(idByName('Shopping'));

    const failedRepay = parseMessage({
      source: 'sms',
      sender: 'VA-SLCBNK-S',
      body: 'Your repayment of Rs.7,200.85 has failed. Any amount deducted would be credited back in 5-7 days to your original source account.',
      receivedAt: NOW,
    });
    expect(failedRepay.transaction).toBeUndefined();
  });

  it('detects confirmed self-transfers, flags ambiguous transfers as suspected, and respects not_self_transfer', () => {
    expect(
      classifySelfTransferHeuristic({
        merchant: 'Self Transfer',
        body: 'Rs.5000 debited for self transfer to own account',
        type: 'debit',
        categoryName: 'Transfer',
      })
    ).toBe('confirmed');

    expect(
      classifySelfTransferHeuristic({
        merchant: 'Rohan',
        body: 'Rs.2500 transferred to Acct XX4312',
        type: 'debit',
        categoryName: 'Transfer',
      })
    ).toBe('suspected');

    expect(
      classifySelfTransferHeuristic({
        merchant: 'Swiggy',
        body: 'Paid Rs.420 to Swiggy via UPI',
        type: 'debit',
        categoryName: 'Food',
      })
    ).toBe('none');

    const { confirmedIds, suspectedIds } = findPairedSelfTransfers([
      {
        id: 1,
        amount: 10000,
        type: 'debit',
        timestamp: NOW,
        accountId: 1,
        merchant: 'HDFC Bank',
      },
      {
        id: 2,
        amount: 10000,
        type: 'credit',
        timestamp: NOW + 120_000,
        accountId: 2,
        merchant: 'ICICI Bank',
      },
      {
        id: 3,
        amount: 4500,
        type: 'debit',
        timestamp: NOW,
        accountId: 1,
        merchant: 'Rahul',
        selfTransferStatus: 'not_self_transfer',
      },
      {
        id: 4,
        amount: 4500,
        type: 'credit',
        timestamp: NOW + 60_000,
        accountId: 2,
        merchant: 'Rahul',
      },
      {
        id: 5,
        amount: 1200,
        type: 'debit',
        timestamp: NOW,
        accountId: null,
        merchant: 'UPI Transfer',
      },
      {
        id: 6,
        amount: 1200,
        type: 'credit',
        timestamp: NOW + 10 * 3600 * 1000,
        accountId: null,
        merchant: 'UPI Credit',
      },
    ]);

    expect(Array.from(confirmedIds)).toEqual([1, 2]);
    expect(Array.from(suspectedIds)).toEqual([5, 6]);
    expect(confirmedIds.has(3)).toBe(false);
    expect(confirmedIds.has(4)).toBe(false);
  });
});
