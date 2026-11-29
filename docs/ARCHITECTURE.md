# openSMS Architecture Guide

openSMS follows a modular, offline-first architecture designed for zero cloud dependency, deterministic financial parsing, and clean open-source maintainability.

---

## 1. End-to-End Data Pipeline

```text
Incoming Bank SMS / App Notification
   ├── Live Android SMS: SmsBroadcastReceiver.kt (Telephony.Sms.Intents)
   ├── Live App Notification: SpendNotificationListener.kt
   ├── Historical Backfill: AndroidIngestModule.getHistoricalSms(sinceTimestamp, limit)
   └── Standard Android Outbound: SmsManager / content://sms/sent & MMS PDU helper
           │
           ▼
   IngestPendingQueue (live JS onIncomingMessage OR SharedPreferences pending buffer)
           │
           ▼
   src/services/ingestionService.ts
           │
           ▼
   src/parser/index.ts -> parseMessage(rawInput)
     ├── 1. classifier.ts  -> otp | promo | bill | transaction candidate
     ├── 2. banks/*.ts     -> hdfc, icici, sbi, axis, kotak, upiGeneric
     └── 3. utils.ts       -> amount, type, merchant, method, accountLast4, balance, refId
           │
           ▼
   src/db/queries.ts -> insertRawMessageAndTransaction() [Atomic SQLite Transaction]
     ├── Fingerprint check (FNV-1a hash in raw_messages) -> skip exact re-scans
     ├── Insert raw_messages (with bucket, otpCode, billAmount, billDueDate)
     ├── Upsert accounts (bankName + last4Digits + latest balance)
     ├── deduplicator.ts -> match UTR/refId OR ±120s + same amount + type
     │     └── If duplicate: enrich missing referenceId/accountId/merchant on existing txn
     └── categorizer.ts  -> custom merchant_rules > built-in rules > fallback -> insert transactions
```

---

## 2. Local SQLite Database (`src/db/`)

- **Client (`src/db/client.ts`):**
  - Database file: `spend_analytics.db` with `{ enableChangeListener: true }`.
  - Native (`Android` / `iOS`): opens synchronously via `openDatabaseSync` with `PRAGMA journal_mode = WAL` and `PRAGMA foreign_keys = ON`.
  - Web: initializes asynchronously via `openDatabaseAsync` inside `DatabaseBootstrap` (`src/app/_layout.tsx`) so the `wa-sqlite` Web Worker finishes loading before `useMigrations` runs.
- **Schema (`src/db/schema.ts`):**
  1. `categories`: `id`, `name`, `icon`, `color`, `monthlyBudget`, `isDefault`
  2. `accounts`: `id`, `bankName`, `last4Digits`, `type` (`bank` | `credit_card` | `wallet`), `currentBalance`, `updatedAt`
  3. `raw_messages`: `id`, `source`, `sender`, `body`, `receivedAt`, `bucket` (`transaction` | `otp` | `bill` | `promo`), `isParsed`, `otpCode`, `billAmount`, `billDueDate`, `isArchived`, `fingerprint`
  4. `transactions`: `id`, `amount`, `currency`, `type` (`debit` | `credit`), `merchant`, `categoryId`, `accountId`, `paymentMethod`, `referenceId`, `timestamp`, `isExcluded`, `notes`, `rawMessageId`, `createdAt`
  5. `merchant_rules`: `id`, `keyword`, `categoryId`, `isCustom`
- **Important Drizzle Expo SQLite Rule:**
  `drizzle-orm/expo-sqlite` executes transactions synchronously (`ExpoSQLiteSession.transaction`). All operations inside `db.transaction((tx) => ...)` use `.get()`, `.all()`, and `.run()` rather than `async`/`await`.

---

## 3. Native Android Module (`modules/android-ingest/`)

Local Android-only Expo Module autolinked under package `dev.opensms.ingest` (`AndroidIngest`):

- **`AndroidIngestModule.kt`:** Exposes `isNotificationAccessEnabled`, `openNotificationAccessSettings`, `getHistoricalSms(sinceTimestamp, limit)`, `drainPendingQueue`, `onIncomingMessage` events, and houses `IngestPendingQueue`.
- **`SmsBroadcastReceiver.kt`:** Captures `android.provider.Telephony.SMS_RECEIVED`, concatenates multipart SMS per originating address, and dispatches to `IngestPendingQueue`.
- **`SpendNotificationListener.kt`:** Listens to posted status bar notifications from whitelisted UPI/banking apps (GPay, PhonePe, Paytm, BHIM, CRED, Amazon Pay, HDFC, ICICI, SBI, Axis, Kotak) and financial SMS alerts in Google/Samsung Messages while ignoring ongoing/group-summary notifications.
- **`IngestPendingQueue`:** Emits `onIncomingMessage` directly when React Native is active; otherwise queues up to 300 payloads locally in `SharedPreferences` (`android_ingest_pending_queue`) so messages arriving while the app is closed are drained on next startup or resume.
- **`src/services/ingestionService.ts`:** Wraps `requireNativeModule('AndroidIngest')` with a safe runtime guard so the app runs cleanly in Expo Go, iOS, or Web when native Android binaries aren't present.

---

## 4. Theme Engine & State Management (`src/theme/`, `src/store/`)

- **Theme Modes:** `light` (`#FAFAFA`), `dark` (`#0F1115`), `amoled` (`#000000`), and `system`.
- **Accent Palettes:** `emerald`, `cobalt`, `violet`, `amber`, and `monochrome`.
- **Zustand Stores (persisted to AsyncStorage):**
  - `useThemeStore`: theme mode & accent palette.
  - `useAppStore`: onboarding completion, prominent disclosure acceptance, backfill timestamps, and reactive `dataVersion` counter.
  - `useFilterStore`: ledger search, type, category, account, date preset, and excluded-items visibility.
