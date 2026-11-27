# openSMS

Privacy-first, 100% on-device Android spend analytics and smart SMS/notification triage built with React Native, Expo SDK 58, TypeScript, Drizzle ORM, Expo SQLite, and a local Kotlin Expo Module.

## Privacy Guarantees

- **Zero cloud sync**: All financial SMS and notifications are parsed and persisted locally in `opensms.db` (`expo-sqlite` + Drizzle ORM).
- **Zero analytics SDKs & zero ads**: No telemetry, crash trackers, or third-party ad dependencies.
- **Android Auto Backup disabled**: `android:allowBackup="false"` via [`plugins/withAndroidPrivacy.js`](./plugins/withAndroidPrivacy.js).
- **Play Store Prominent Disclosure**: Dedicated disclosure screen before requesting `READ_SMS`, `RECEIVE_SMS`, or `NotificationListenerService` access.

## Architecture

```text
src/
├── app/                  # Expo Router screens (tabs, onboarding, disclosure, parser-lab)
├── components/           # UI primitives, charts, transaction row, detail & simulator sheets
├── theme/                # Dynamic Light / Dark / AMOLED / System + 5 accent palettes
├── db/                   # Drizzle ORM schema, SQLite client, migrations, queries, seed data
├── parser/               # Bank/UPI regex plugins, triage classifier, ±120s deduplicator, categorizer
│   ├── banks/            # Declarative bank files (hdfc.ts, icici.ts, sbi.ts, axis.ts, kotak.ts, upiGeneric.ts)
│   ├── categorizer.ts
│   ├── classifier.ts
│   ├── deduplicator.ts
│   └── index.ts
├── services/             # Native Android bridge & ingestion pipeline
├── store/                # Zustand persisted theme, app, and filter stores
└── utils/                # INR formatting, date helpers, deterministic hashing, CSV/JSON export
modules/
└── opensms-native/       # Local Kotlin Expo Module (SmsBroadcastReceiver, NotificationListenerService, SMS backfill)
```

## Contributing a New Bank Parser

1. Add a new file in `src/parser/banks/<bank>.ts` using `createDeclarativeBankParser` (see `src/parser/banks/hdfc.ts` for reference).
2. Register it in `src/parser/banks/index.ts` before `upiGenericParser`.
3. Add unit test cases in `src/parser/__tests__/parser.test.ts`.
4. Verify live output inside the app via **Settings → Parser Lab**.

## Development Commands

```bash
# TypeScript strict check & parser/utility tests
npm run typecheck
npm test

# Generate Drizzle SQL migrations after editing src/db/schema.ts
npm run db:generate

# Generate native Android project & run Development Build (required for Kotlin SMS/Notification bridge)
npx expo prebuild --platform android
npx expo run:android
```
