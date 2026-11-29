# Contributing a Bank or UPI Parser Plugin

The parser engine in `src/parser/` has zero React Native or Expo runtime dependencies, making it easy to write, test, and verify new Indian bank SMS or app notification templates.

---

## 1. Create a Bank Parser File

Add a new file under `src/parser/banks/<bankName>.ts` using `createDeclarativeBankParser` from `src/parser/banks/base.ts`:

```ts
import { createDeclarativeBankParser } from './base';

export const idfcParser = createDeclarativeBankParser({
  id: 'idfc',
  bankName: 'IDFC First Bank',
  senderPatterns: [/idfcfb/i, /idfc/i],
  packagePatterns: ['com.idfcfirstbank.optimus'],
  bodyKeywords: [/\bidfc\s*first\s*bank\b/i],
  rules: [
    {
      // Example: "Your A/c XX1234 is debited by INR 450.00 on 27-11-26 towards SWIGGY."
      pattern:
        /A\/c\s+[*xX]*(\d{4})\s+is\s+debited\s+by\s+(?:Rs\.?|INR|₹)\s*([\d,]+(?:\.\d{1,2})?)\s+on\s+\S+\s+towards\s+(.+?)(?=\s+UPI|\s+Ref|\s*\.|$)/i,
      type: 'debit',
      last4Group: 1,
      amountGroup: 2,
      merchantGroup: 3,
    },
  ],
});
```

### Shared Helpers Automatically Applied
You do not need to reimplement balance extraction, UTR/Ref ID matching, account last-4 extraction, or merchant cleanup—`createDeclarativeBankParser` automatically applies shared extractors from `src/parser/utils.ts`:
- `extractBalance(body)` (handles `Avl Bal`, `Avl Limit`, `Available Balance`)
- `extractAccountLast4(body)`
- `extractReferenceId(body)` (handles `UPI Ref No`, `UTR`, `Refno`, `UPI/...`)
- `detectPaymentMethod(body, packageName)`
- `cleanMerchantName(raw)`

---

## 2. Register the Parser

Import and add your parser in `src/parser/banks/index.ts` **before** `upiGenericParser` (which acts as the universal fallback):

```ts
export const BANK_PARSERS: BankParser[] = [
  hdfcParser,
  iciciParser,
  sbiParser,
  axisParser,
  kotakParser,
  idfcParser,
  upiGenericParser,
];
```

---

## 3. Add Unit Tests & Verify

Add test cases with realistic SMS/notification samples in `src/parser/__tests__/parser.test.ts` (avoid committing real personal account numbers or full personal details—always anonymize digits and names), then run:

```bash
npm run typecheck
npm test
```
