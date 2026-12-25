This is an Expo/React Native mobile application. Prioritize mobile-first patterns, performance, and cross-platform compatibility.

## This project

- X Downloader saves videos, GIFs and photos from public X posts. One TypeScript codebase for Android and iPhone, with a
  web preview that runs on demo posts.
- Read `docs/ARCHITECTURE.md` first. `docs/PRODUCT.md` has the hard rules, `docs/DESIGN.md` how everything looks and behaves;
  numbers in comments such as (9.7) are its sections. `CONTRIBUTING.md` says how to test.
- No sign-in, accounts or cookies anywhere in the app, not even a mention. What X hides stays hidden: no private API, no
  guest tokens, no way around it.
- Commit messages follow Conventional Commits and carry no `Co-Authored-By` or session lines of AI tools.
- Builds and releases run on GitHub Actions (`docs/RELEASING.md`), not on EAS.

## Expo has changed — do not trust your training data

Expo ships breaking changes every SDK release. APIs you remember are likely renamed, moved, or removed. Before writing any code that touches an Expo or React Native API:

1. Read the major version of the `expo` package in `package.json`.
2. Fetch the matching versioned docs: `https://docs.expo.dev/versions/v<major>.0.0/`
3. For anything else, fetch https://docs.expo.dev/llms.txt — an index of all Expo docs with corrections to common LLM misconceptions. Follow its links to the specific page you need; never answer from memory.

## Commands

```bash
npx expo install <package>  # ALWAYS use instead of npm/yarn/pnpm/bun add — resolves SDK-compatible versions
npx expo start              # start the dev server
npm run lint                # lint: Biome, then Expo's ESLint rules (`npx expo lint` alone leaves Biome out)
npm run typecheck           # typecheck
npm test                    # unit tests
npx expo-doctor             # diagnose dependency and config issues
npx expo install --fix      # fix incompatible package versions
```

Run lint, typecheck and the unit tests before declaring any task done.

## Navigation & Routing

- Use **Expo Router** for all navigation. Routes live in `src/app/` — every file there is a screen, `_layout.tsx` files define navigators. Keep non-route code (components, hooks, utils) outside `src/app/`.
- Import `Link`, `router`, and `useLocalSearchParams` from `expo-router`.
- Docs: https://docs.expo.dev/router/introduction.md

## Rules

- If `ios/` and `android/` directories do not exist, they are generated (Continuous Native Generation). Never create or edit them by hand — configure native behavior in `app.config.ts` and `plugins/with-x-video.js`.
- Expo Go only includes its bundled native modules. After adding a library with native code, the app needs a development build: `npx expo run:ios|android`.
- Prefer recommended Expo modules over third-party libraries, and check your available skills before adding dependencies. Docs: https://docs.expo.dev/versions/latest/index.md
