# openSMS

**Privacy-first, 100% on-device, open-source Android spend analytics and smart SMS/notification triage.**

openSMS parses banking SMS (`READ_SMS` / `RECEIVE_SMS`) and UPI/bank app notifications (`NotificationListenerService`) locally into SQLite using Drizzle ORM—with **zero cloud sync, zero analytics SDKs, and zero ads**.

---

## Key Features

- **100% Offline Privacy Architecture**
  - All financial SMS, notifications, accounts, rules, and transactions live strictly inside the local `spend_analytics.db` SQLite database (`expo-sqlite`).
  - `android:allowBackup="false"` enforced via [plugins/withAndroidPrivacy.js](./plugins/withAndroidPrivacy.js) so Android Auto Backup never uploads local financial records.
  - Play Store–compliant 3-step **Onboarding** (`src/app/onboarding.tsx`) with built-in **Prominent Disclosure** before requesting Default SMS, Contacts, or Notification Listener access.
- **Messages (`src/app/(tabs)/index.tsx`) & Chat Threads (`src/app/chat/[address].tsx`, `src/app/compose.tsx`)**
  - Clean SMS/MMS inbox with search, filter chips (`All` | `Personal` | `Finance` | `OTPs` | `Promotions`), multi-contact compose, and `+` attachment drawer (Gallery, Camera, Contacts, Quick Text).
  - Syncs two-way with Android Telephony (`content://sms` and `content://mms`) when set as the Default SMS App.
- **Analytics (`src/app/(tabs)/analytics.tsx`)**
  - Monthly total spend with month-over-month delta badge, income/transaction flow strip, remaining budget bar, 14-day Spend Trend chart, top categories, and synced accounts.
- **Ledger (`src/app/(tabs)/ledger.tsx`)**
  - Searchable, date-grouped transaction feed (date presets, bank account, category, debit/credit, excluded items), Transaction Detail Sheet, and Insights view.
- **Segmented Settings (`src/app/(tabs)/settings.tsx` & `src/app/settings/*`)**
  - Dedicated screens for **Appearance & Theme** (`/settings/theme`), **Budgets** (`/settings/budgets`), **Permissions & Default SMS** (`/settings/permissions`), and **Data & Privacy** (`/settings/privacy`).
- **Modular Indian Bank & UPI Engine + Deduplicator (`src/parser/`)**
  - Plugin parsers for **HDFC**, **ICICI**, **SBI**, **Axis**, **Kotak**, and **UPI/Generic** (Google Pay, PhonePe, Paytm, BHIM, CRED, Amazon Pay).
  - Prevents double-counting when both a UPI notification and a bank SMS arrive for the same payment (`±120s` window + `referenceId`/UTR matching) while enriching missing account/reference metadata.

---

## Tech Stack

| Layer | Technology | Version |
| :--- | :--- | :--- |
| Framework | Expo SDK (Prebuild / Dev Client) + React Native | `~58.1.0` / `0.88.1` |
| Language & UI | React + TypeScript (`strict: true`) | `19.3.0` / `~6.0.3` |
| Navigation | Expo Router (file-based tabs & modals) | `~58.0.33` |
| Styling & Themes | Custom Theme Engine + NativeWind + Tailwind CSS | `^4.2.7` / `^3.4.19` |
| Local Database | `expo-sqlite` + Drizzle ORM (`drizzle-kit`) | `~58.0.18` / `^0.45.4` |
| State & Storage | Zustand + AsyncStorage | `^5.1.0` / `2.2.0` |
| Charts & Icons | `react-native-gifted-charts` + `lucide-react-native` | `^1.4.83` / `^1.82.0` |
| Native Android Bridge | Local Kotlin Expo Module (`modules/android-ingest`) | Kotlin / Android Compile SDK 37 (Target 36) |
| Testing | Vitest | `^5.1.2` |

---

## Project Structure

```text
openSMS/
├── app.json                          # Expo config, Android permissions, EAS projectId, expo-build-properties
├── eas.json                          # EAS build profiles (development, preview APK, production AAB)
├── drizzle.config.ts                 # Drizzle Kit SQLite + Expo driver configuration
├── metro.config.js                   # Metro config (.sql, .wasm for Web SQLite, COOP/COEP headers, NativeWind)
├── babel.config.js                   # Babel config (NativeWind + inline-import for .sql migrations)
├── drizzle/                          # Generated Drizzle SQL migrations
├── plugins/
│   └── withAndroidPrivacy.js         # Config plugin forcing android:allowBackup="false"
├── modules/
│   └── android-ingest/               # Local Kotlin Android Expo Module
│       ├── expo-module.config.json
│       └── android/src/main/
│           ├── AndroidManifest.xml   # READ_SMS, RECEIVE_SMS, SmsBroadcastReceiver, SpendNotificationListener
│           └── java/dev/opensms/ingest/
│               ├── AndroidIngestModule.kt
│               ├── SmsBroadcastReceiver.kt
│               └── SpendNotificationListener.kt
├── docs/                             # Detailed setup, architecture, and contributor docs
│   ├── ANDROID_BUILD_GUIDE.md
│   ├── ARCHITECTURE.md
│   └── ADDING_BANK_PARSERS.md
└── src/
    ├── app/                          # Expo Router screens (onboarding, disclosure, parser-lab, tabs)
    ├── components/                   # Minimalistic UI primitives, charts, sheets, transaction rows
    ├── theme/                        # Light/Dark/AMOLED/System tokens, palettes, ThemeProvider
    ├── db/                           # Drizzle schema, SQLite client (native sync + web async), queries, seed
    ├── parser/                       # Classifier, bank plugin registry, deduplicator, categorizer, tests
    ├── services/                     # Native Android bridge & ingestion pipeline
    ├── store/                        # Zustand persisted stores (theme, app state, ledger filters)
    └── utils/                        # INR currency formatting, date helpers, hashing, CSV/JSON export
```

---

## Quick Start for Developers

### Prerequisites

- **Node.js** `>= 20` (tested on `v22.23.2`) and `npm`
- **Java JDK 21** (required for Android Gradle builds)
- **Android Studio / Android SDK** with **Android SDK Platform 37**, **Build-Tools `36.0.0`**, and `ANDROID_HOME` configured (for local native builds)
- **EAS CLI** (`npm install -g eas-cli`) if running cloud or local EAS builds

### 1. Install Dependencies

```bash
npm install
```

### 2. Run Typecheck & Unit Tests

```bash
npm run typecheck
npm test
```

### 3. Run Locally on Android (Emulator or Physical Device)

Because `modules/android-ingest` contains custom Kotlin code (`SmsBroadcastReceiver`, `SpendNotificationListener`, and `content://sms/inbox` reader), use a **Development Build** rather than Expo Go for native SMS/Notification testing:

```bash
# Regenerate android/ project if needed
npm run prebuild:android

# Build debug dev-client APK, install on emulator/USB device, and start Metro
npm run android

# Or pick a connected physical Android phone interactively
npm run android:device
```

Once the dev client is installed on your device/emulator, you can restart Metro quickly without rebuilding Gradle:

```bash
npm run start:dev
```

### 4. Run on Web (UI Preview)

`expo-sqlite` Web is pre-configured with `wa-sqlite.wasm` and COOP/COEP headers in `metro.config.js`:

```bash
npx expo start --web -c
```

> **Note:** Native Android SMS, MMS, Contacts, and Notification Listener capabilities activate in Android builds (`npm run android` / `npm run android:device`).

---

## Command Reference

### Local Android Run & Gradle Builds

| Command | Description | Output / Target |
| :--- | :--- | :--- |
| `npm run android` | Prebuild/build debug APK, install, and start Metro | Connected emulator or device |
| `npm run android:device` | Prompt to pick a connected USB/Wi-Fi Android device | Selected physical Android device |
| `npm run android:release` | Build & install release APK locally on device | Release build on device |
| `npm run start:dev` | Start Metro for an already-installed dev client (`-c`) | Local dev server |
| `npm run android:apk` | Build standalone Release APK via Gradle | `android/app/build/outputs/apk/release/app-release.apk` |
| `npm run android:apk:debug` | Build standalone Debug APK via Gradle | `android/app/build/outputs/apk/debug/app-debug.apk` |
| `npm run android:aab` | Build Release App Bundle (Play Store format) | `android/app/build/outputs/bundle/release/app-release.aab` |
| `npm run prebuild:android` | Generate/update `android/` native project | `./android` |
| `npm run prebuild:android:clean` | Clean regenerate `android/` from config plugins | `./android` |
| `npm run android:clean` | Clean Gradle build outputs | `./android` |

### EAS Cloud & Local Builds

| Command | Profile | Description |
| :--- | :--- | :--- |
| `npm run eas:dev` | `development` | Cloud build of `expo-dev-client` APK |
| `npm run eas:apk` | `preview` | Cloud build of internal distribution APK |
| `npm run eas:aab` | `production` | Cloud build of Play Store AAB (`autoIncrement`) |
| `npm run eas:local:apk` | `preview --local` | Local EAS APK build using your Mac environment |

### Database & Quality Checks

| Command | Description |
| :--- | :--- |
| `npm run db:generate` | Generate Drizzle SQL migrations into `drizzle/` after editing `src/db/schema.ts` |
| `npm run typecheck` | Run TypeScript strict type checking (`tsc --noEmit`) |
| `npm test` | Run Vitest unit tests (`src/parser/__tests__/parser.test.ts`, `src/utils/__tests__/utils.test.ts`) |
| `npm run lint` | Run Expo ESLint checks |

---

## Documentation

Detailed guides live in the [docs/](./docs) folder:

- **[Android Build & Run Guide](./docs/ANDROID_BUILD_GUIDE.md):** Full local emulator/device setup, standalone APK/AAB generation, EAS profiles, signing notes, and troubleshooting.
- **[Architecture Guide](./docs/ARCHITECTURE.md):** End-to-end ingestion pipeline, SQLite schema, deduplication rules, theme engine, and native Kotlin bridge internals.
- **[Adding Bank Parsers](./docs/ADDING_BANK_PARSERS.md):** Step-by-step guide for contributing new Indian bank or UPI app formats.

---

## License

MIT — see [LICENSE](./LICENSE).
