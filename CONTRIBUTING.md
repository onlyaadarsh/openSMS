# Contributing to openSMS

Thank you for helping improve openSMS. Contributions should preserve its privacy-first, on-device design.

## Set up locally

1. Install Node.js 20 or newer and npm.
2. Install dependencies:

   ```bash
   npm install
   ```

3. Run the checks before submitting changes:

   ```bash
   npm run typecheck
   npm test
   npm run lint
   ```

For Android development, install JDK 21 and Android SDK Platform 37 with Build-Tools 36.0.0. Since the app includes native Kotlin code, use a development build rather than Expo Go:

```bash
npm run prebuild:android
npm run android
```

See [docs/ANDROID_BUILD_GUIDE.md](./docs/ANDROID_BUILD_GUIDE.md) for device setup and additional build options. For a web preview, run `npx expo start --web -c`.

## Coding guidelines

- Use TypeScript and follow the existing patterns, naming, and formatting in the files you touch.
- Keep changes focused and preserve the app's local-only handling of financial data.
- Add or update tests for behavior changes. Use anonymized examples; do not commit real SMS, account numbers, or other personal financial data.
- Update relevant documentation when behavior or setup changes.
- Run the typecheck, unit tests, and linter listed above before opening a pull request.

## Pull requests

- Create your topic branch from `main` and target `main` with your pull request.
- Describe the change and its user impact, and include steps to verify it.
- Complete the checklist in the pull request template.
- Keep each pull request focused and disclose any checks you could not run.
