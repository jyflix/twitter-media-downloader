export const meta = {
  name: 'ui-foundation',
  description: 'Build the X Video UI foundation (theme, primitives, root shell, copy, engine/core, downloads, error mapping) per DESIGN.md 15.4 steps 1-6, then adversarially check and fix each chain',
  phases: [
    { title: 'Theme, primitives, shell', detail: 'theme -> UI primitives -> root shell -> checker' },
    { title: 'Copy, engine, downloads, errors', detail: 'copy -> engine/core -> downloads -> error mapping -> checker' },
  ],
}

const COMMON = `You are one of several agents building the X Video app (Expo SDK 58, React Native 0.88, React 19.3, TypeScript, expo-router) in /home/user/x-insta-video-downloader. The full UI spec is docs/DESIGN.md (about 5,470 lines). Do not read it whole: list its headings with grep -n '^## \\|^### ' docs/DESIGN.md and read the sections named in your task by line range (sed -n 'a,bp'). Read the sections fully; details matter. Where the spec and the installed code disagree about how an API works, the installed code wins: check node_modules type definitions (.d.ts) and the local SDK 58 docs (/root/.expo/agent-cli/docs/versions/v58.0.0/sdk/*.md, router docs under /root/.expo/agent-cli/docs/router/). Never write Expo or React Native API calls from memory. Report every such disagreement.

Working rules:
- A previous attempt at your task may have been interrupted by a usage limit. First look at what already exists (git status, git diff, the files you own) and continue from there. Don't start over or duplicate work.
- Other agents edit other files in this same checkout at the same time. Edit only the files you own (listed in your task). Never run git commands that change the working tree, the index or history (no commit, add, stash, checkout, switch, reset, restore, clean). If a check fails because of a file you don't own, leave it alone and mention it in your report.
- Hard rules of the product, never broken: no sign-in, login, accounts or cookies anywhere in the app, in UI, copy or code paths (the only exception is the five allow-listed privacy.* strings that promise "No account"); no X logo or bird, and never X's brand blue (the hex value DESIGN.md 0.2 hard rule 4 names); system fonts only; no Skia, Lottie or Rive; no confirmation dialogs (destructive actions use Undo).
- Code conventions: TypeScript strict. Biome formats (2 spaces, single quotes, 140 columns): run npx biome check --write on the files you touched. Component files are kebab-case .tsx exporting one PascalCase component. Import through the @/ alias (@/theme, @/ui, @/features/<name>, @/core, @/engine and @/copy all map to src/). Routes live only in src/app. Never create or edit ios/ or android/ (generated, gitignored). Add packages only if your task says so, and only with npx expo install.
- The React Compiler is on, and npm run lint runs Biome and then ESLint (eslint-config-expo, including the React Compiler rules) with zero warnings allowed. Write compiler-friendly code: no setState called synchronously in an effect body, no reading or writing refs during render, no mutating props, state or render-time values after use, hooks only at the top level.
- Unit tests are vitest in a node environment, and only files named src/**/*.test.ts run (not .tsx). Put testable logic in plain .ts modules and test those. Don't render React components in unit tests.
- Comments explain why, briefly. Don't leave placeholder or TODO code paths unless your task allows it.
- Before you finish, run npm run lint, npx tsc --noEmit and npx vitest run. Everything in your files must pass. Never run "playwright install" (Chromium is preinstalled and @playwright/test works). Foreground sleep is blocked; don't use it.

Your final message is your report, read by the orchestrator, not a person. Keep it factual and compact: files created and changed; decisions the spec left open; every place you deviated from the spec and why; checks run, with results; anything left undone; problems you saw in files you don't own.`

const THEME = `${COMMON}

TASK: build the theme layer, DESIGN.md 15.4 step 1.

Read: section 3 (all of 3.1 to 3.8), 4.2 (motion tokens), 4.5 (Reduce Motion), 11.8 (system bars), 11.11 (fonts and text), 12.3 and 12.4 (text size, system settings, useA11y), 13.4 (BRAND), 14.6, 15.1 (the theme folder) and 15.2 (theme tokens in TypeScript: follow its types exactly).

You own: src/theme/** (new). Nothing else.

Deliver:
- src/theme/{types,colors,type,space,radius,elevation,motion,navigation,a11y,index}.ts and theme-root.tsx, as 15.1 and 15.2 lay out. That means every token in section 3: the four palettes (light, dark, lightHC, darkHC, as the spec defines them, including the fixed, brand, player and overlay tokens), the type scale with the platform weight map, spacing, radii, elevation (as specified per platform), motion tokens (durations, easings, springs), the React Navigation theme from 3.1.6, useA11y (12.4: Reduce Motion, Reduce Transparency, Increase Contrast or high text contrast, bold text, screen reader and whatever else 12.4 lists, with their change events, using the AccessibilityInfo API of the installed React Native), useTheme(), and AppThemeProvider (scheme from useColorScheme, the high-contrast palette selection, Reanimated's ReducedMotionConfig, and the system background color if the spec asks for it; if that needs expo-system-ui, check it is in package.json first; if it isn't, do what the spec allows without new packages and report it).
- Layering: src/theme must not import @/core, @/features, @/engine, @/ui or @/copy. The user's Appearance setting reaches the theme through React Native's Appearance (src/core/appearance.ts already calls Appearance.setColorScheme), so useColorScheme() is the source of truth.
- Tests in src/theme/__tests__/: contrast.test.ts (recompute every pair 3.1.4 lists from the token values: text 4.5:1, large text and non-text 3:1, body text 7:1 in the high-contrast palettes; WCAG relative luminance; composite rgba colors over the backdrop the spec states) and brand-sync.test.ts (BRAND, exported from app.config.ts, equals colors.light.bg.canvas, colors.dark.bg.canvas and brand.ink; vitest can import app.config.ts, as src/__tests__/app-config.test.ts does). If a pair in the spec fails, don't silently change the spec's value: report it with the computed ratio and the smallest fix, and mark that one assertion with a clear skip reason.
- Don't wire the provider into src/app/_layout.tsx; a later agent does that.`

const PRIMITIVES = `${COMMON}

TASK: build the UI primitives, DESIGN.md 15.4 step 3. The theme (src/theme) exists from the previous agent: use useTheme() and its tokens, never raw color values.

Read: 15.1 (the ui folder), 15.3, 3.6 (materials), 3.7 (icons), the parts of 4.3, 4.4 and 4.5 that cover presses, skeleton shimmer and progress, 6.3 (NoticeRow), 6.4 (buttons), 6.5 (IconButton), 6.15 (progress), 6.19 (sheet chrome), 6.23 (skeletons), 6.24 (EmptyState), 6.29 (Checkbox), 11.3 (sheets, for WebSheet), 11.11 and 11.12 (text and icons), 12.1, 12.2, 12.3 and 12.7 (roles and labels, announcements and focus, text size, touch targets), 13.1 and 13.5 (DropMark, BrandTile), 14.7 (lint rules and the announcer tests).

You own: src/ui/** (new), biome.json, and, only to fix violations of the lint rules you add, src/app/** and src/components/** (nobody else edits them while you work).

Deliver (file names per 15.1):
- text.tsx (Text with the type scale and weight map; with app-error.tsx, the only file that imports Text from react-native), icon.tsx (lucide-react-native wrapper with the sizes and stroke widths of 3.7), pressable.tsx (press feedback per section 4 and platform), button.tsx, icon-button.tsx, checkbox.tsx, progress-ring.tsx, progress-bar.tsx, skeleton.tsx, notice-row.tsx, empty-state.tsx, sheet-header.tsx, web-sheet.tsx, platform.ts (including platformSide() from 15.4 step 3), material/useMaterial.ts and material/dock-surface.tsx (3.6: Liquid Glass through expo-glass-effect where available, blur through expo-blur, solid fallbacks for Reduce Transparency and where glass or blur aren't available), brand/drop-mark.tsx and brand/brand-tile.tsx (13.1, 13.5; react-native-svg; the clip id from useId with its colons removed), a11y/announce.ts, a11y/live-announcer.tsx and a11y/focus.ts (12.2: announce() routing per platform, the U+200B alternation, FIFO spacing, the 7000 ms clear, focusOn()).
- Animations with Reanimated 4 (installed) and the motion tokens; respect Reduce Motion through the theme.
- The Biome rules of 14.7 in biome.json (noRestrictedImports overrides). Keep Biome's existing settings. Fix any violation the new rules find in src/app or src/components. Leave src/core, src/engine and src/copy alone: if a rule flags code there, report it.
- Tests (pure logic only, in src/ui/**/__tests__/*.test.ts): the announcer queue (routing, alternation, spacing, clear), DropMark path strings equal to the paths in assets/brand/drop.svg (keep the path strings in a plain .ts module the component imports, so the test can read them), and any other pure helper you write (platformSide, progress math and so on).
- Don't build feature components (SaveDock, PostCard and the rest) or routes; later agents do.`

const SHELL = `${COMMON}

TASK: build the root shell, DESIGN.md 15.4 step 2. The theme (src/theme) and UI primitives (src/ui) exist from earlier agents.

Read: 2.1 to 2.7 (map, route files, tabs, state machine overview, entry points and deep links, back), 3.1.6 (navigation colors), 7.7 (crash screens: src/components/app-error.tsx stays self-contained), 9.2 (launch and hydration), 11.1, 11.2 (tab bar), 11.3 (sheets), 11.7 (back), 11.8 (system bars, UIViewControllerBasedStatusBarAppearance), 11.9 (share entry), 11.10 and 14.1 (keyboard), 11.13 and 11.14 (tablets, web), 12.2 (where LiveAnnouncer goes), 15.1 (routes) and 15.3.

You own: src/app/** (routes), src/features/shell/** (new: tab-retap.ts and anything else the shell needs), app.config.ts, package.json and package-lock.json.

Deliver:
- Install react-native-keyboard-controller with npx expo install (14.1 names the version the SDK 58 docs recommend), and add Reanimated's static feature flag to package.json exactly as 14.1 shows. Wrap the app in the 2.2 / 14.1 order: GestureHandlerRootView > KeyboardProvider > AppThemeProvider > ThemeProvider (the React Navigation theme from @/theme) > Stack.
- The (tabs) group with NativeTabs (expo-router's native tabs, as installed: read its docs and types for tab triggers, icons, labels, badges, minimizeBehavior, labelVisibilityMode and the rest) configured as 2.3 and 11.2 specify. Move src/app/index.tsx to src/app/(tabs)/index.tsx. Create every route file of 2.2 as a placeholder screen that renders its title with @/ui/text and nothing else app-specific: (tabs)/library (with its Stack _layout), (tabs)/settings (Stack _layout with index, storage, about, whats-new, privacy, licenses), player/[id], quality, transfers, details/[id], share-help, each with the presentation 2.2 and 11.3 give it (sheets, full-screen player). Placeholders don't call the engine or the stores.
- LiveAnnouncer from @/ui mounted once at the root, and the tab re-tap bus (src/features/shell/tab-retap.ts) as 2.3 describes, with a unit test for its pure logic.
- UIViewControllerBasedStatusBarAppearance and the other system-bar settings of 11.8 in app.config.ts (ios.infoPlist) or the right config plugin option. Keep everything else in app.config.ts as it is, including nativeVersions(), BRAND, and the plugin order and its comment. Keep src/__tests__/app-config.test.ts passing.
- Keep everything the root layout does today: the splash held until settings and the library hydrate (with its timeout), initAppearance, initDownloads, the ErrorBoundary export and unstable_settings.screenErrorBoundary.
- Deep links and the share entry (+native-intent.tsx and src/core/share.ts) must keep working, and "/" and share routes must still land on the Save tab. If a route path changes, update +native-intent.tsx and its tests, but don't edit src/core (another agent owns it).
- The web preview must still start. Run npm run export:web, then npx playwright test e2e/smoke.spec.ts --project=phone-light (it serves dist-web and checks that "X Video" shows without page errors). Fix what breaks. If NativeTabs has no web support in this version, follow 11.14 for web.
- You can't build native apps here (no emulator, no Xcode); don't try. Check native-only APIs against their type definitions instead.`

const COPY = `${COMMON}

TASK: build the copy layer, DESIGN.md 15.4 step 4.

Read: 8.3 (copy rules: no sign-in, ever, including FORBIDDEN_COPY and the allow-list), all of section 10 (voice, input hints, label rules, every string in 10.4, and 10.5), 9.4 (number formats and spoken formatters), the strings of 12.5, the copy and forbidden-token rows of 14.7, and 15.1 (the copy folder).

You own: src/copy/** (new) and src/__tests__/forbidden-tokens.test.ts (new).

Deliver:
- src/copy/strings.ts: every key and string of 10.4, verbatim, with both platform variants where the spec has them, structured as the spec says. src/copy/t.ts: lookup and interpolation ({count}, {name} and the other placeholders; plurals as 10.3 defines them; platform selection), typed so that a wrong key or a missing placeholder is a type error. src/copy/forbidden.ts: FORBIDDEN_COPY exactly as 8.3.2 defines it (including cookies, password and credentials, birthday, "join X"), and the allow-list helper of 8.3.3.
- If section 9.4's formatters (sizes, durations, counts, spoken forms) belong in the copy layer per the spec, build them here with tests; if the spec puts them elsewhere, leave them and say so.
- Tests in src/copy/__tests__/: the 8.3 rules over every string (FORBIDDEN_COPY over all strings with the allow-list handled as 8.3.3 says; length limits for error titles and bodies; the 10.3 label rules a test can check, such as curly quotes), placeholders consistent between platform variants, the MOCK_SCENARIOS labels in src/engine/mock.ts, the user-facing strings of app.config.ts and the package.json description passing FORBIDDEN_COPY (the labels and description were fixed today).
- src/__tests__/forbidden-tokens.test.ts: the source scan of the 14.7 "Forbidden tokens" row over src/, app.config.ts, plugins/ and assets/brand/: X's brand blue in any case, no badge-check or BadgeCheck import, no Skia, Lottie or Rive import, no fontFamily outside src/ui/text.tsx and src/theme/type.ts. Scan directories rather than listing files, so files other agents add later are covered. Don't let the test match itself.
- Not yours: errorView and fromXText. A later agent builds them on top of your strings.`

const ENGINE = `${COMMON}

TASK: engine and core changes, DESIGN.md 15.4 step 5, and the store changes the spec asks for. The copy layer (src/copy) exists from an earlier agent.

Read: 9.1 (timings), 9.3 (resolving a post: the slow and very slow hints, prefetch), 8.1, 8.2, 8.4 and 8.5 (what the engine must report, including EngineError.preview for no_media), 8.9 (Library and Settings load and reset states), 8.11 (retry and timeout policy for resolving), 8.12 (QA scenarios), 11.9 (share entry and via=share), 14.5 (state, including loadError), 16.2 (mocks 1010 to 1013 and 9000, and every dev aid).

You own: src/engine/** (including mock.ts and new fixtures in src/engine/__fixtures__), src/core/timings.ts (new), src/core/dev-aids.ts (new), src/core/posts.ts, src/core/share.ts, src/core/library.ts, src/core/settings.ts, src/core/persist.ts, src/core/library-storage.ts, src/core/library-storage.web.ts, src/core/clipboard.ts, src/core/network.ts, src/core/appearance.ts, src/core/client.ts, src/core/client.web.ts, and their tests. Not yours: src/core/downloads.ts, downloader*.ts, saver*.ts, files*.ts and haptics.ts (another agent changes the download files after you; you may import from them).

Deliver:
- src/core/timings.ts with every constant of 9.1 (named as the spec names them, or clearly if it doesn't), and posts.ts using them.
- usePost(): the verySlow flag at 7 s next to slow, the silent network retry of 8.11 where it belongs to resolving, and image prefetch through expo-image's Image.prefetch(urls, 'memory-disk') for the post's thumbnails and avatar, only from the allowed hosts (src/engine/media.ts); check the prefetch signature in node_modules/expo-image.
- EngineError.preview ({ author, text }) set by normalizePost() for no_media errors (8.5), with tests.
- shareRoute() adds via=share and deep links pass through unchanged (11.9); update src/core/__tests__/share.test.ts.
- The resolve-side mock scenarios in src/engine/mock.ts, with fixtures where the spec says so: 4105, 4106, 4107, 4202, 4203, 4204, 4205, 4291, 5010, 5012, 5013 and 5014 (8.12), and 1010, 1011, 1012, 1013 and 9000 (16.2). The transfer-side ones (5005 to 5009, 5011, 5015, 5016, the URL marks such as #xvideo-mock-nospace, and MOCK_FAIL_HOST in the native downloader) belong to the next agent: don't add them, but keep mock.ts easy to extend.
- loadError: 'unreadable' | 'newer' | null in the library and settings stores (14.5): set in onRehydrateStorage from error instanceof NewerDataError, excluded by partialize, cleared by a successful retryLoad. Tests.
- src/core/dev-aids.ts (16.2): isMockEngine; the library seed (EXPO_PUBLIC_SEED_LIBRARY on native, ?seed on web) applied after hydration only when the Library is empty, following the seed rules exactly (dates, media cycle, placeholder files on native through the existing file helpers, mock:// URIs on web, removed files for items 3 and 7, thumbnails); throwIfMockCrash(post); a helper the root layout can call for ?crash=app; ?mockHydrateMs and ?mockLoadFail in the web storage. Every aid does nothing unless the mock engine is on. Wiring the crash mark into PostCard and ?crash=app into the root layout happens later, with those screens: export the functions and test them.
- Keep every existing test passing, and add tests for everything new.`

const DOWNLOADS = `${COMMON}

TASK: downloads, DESIGN.md 15.4 step 6, and the transfer-side mocks. src/core/timings.ts and the engine and store changes from the previous agent exist.

Read: 9.5 (transfer phases), 9.6 (pause and resume), 9.7 (relaunch and return, including its QA table), 8.7 (transfer errors), 8.8 (partial batches), 8.10 (cancellation), 8.11 (retry and timeout policy for transfers), 8.12 (the transfer-side scenarios and URL marks), 11.6 (Photos and Gallery), 14.5 (state: what the UI reads).

You own: src/core/downloads.ts, src/core/downloader.ts, src/core/downloader.web.ts, src/core/saver.ts, src/core/saver.web.ts, src/core/files.ts, src/core/files.web.ts, src/engine/mock.ts (for the transfer-side mocks only), and their tests (src/core/__tests__/, including the fake file system).

Deliver:
- Pause and resume (9.6): a null result from DownloadTask downloadAsync()/resumeAsync() means paused, not download_failed; the offline pause and automatic resume; on Android, keep the partial file on failure and retry with DownloadTask.fromSavable({ url, fileUri, isDirectory: false, resumeData: String(partialSize) }) then resumeAsync(); on iOS nothing is kept and Retry starts from 0 (8.11). Check every expo-file-system call against the installed node_modules/expo-file-system (its .d.ts, and its Android and iOS source where behavior matters) and the SDK 58 docs.
- Stalls: one silent resume after 20 s without bytes, then download_failed at 40 s (timings.ts). One fresh fetch of the post, then a restart, when the server answers 403, 404 or 410 before the first byte.
- Job records in Documents/transfers.json, and reconcileTransfers() replacing the blind clearTempDownloads() at launch (9.7), with the Paused, Interrupted and Ready to save outcomes per platform, rows kept for 7 days, and what the UI needs (for example the count behind "1 save interrupted · Review"). Writes must be atomic and must not lose updates.
- The download-layer parts of 8.7, 8.8 and 8.10: the storage check and shortfall math (bytes held by a pending Undo count as free; the smaller-variant suggestion), save_failed keeping the file in the Library with one silent retry after 1000 ms, transfer unknown (5016), partial batches, and the cancel and Undo semantics.
- Transfer-side mocks 5005, 5006, 5007, 5008, 5009, 5011, 5015 and 5016 with the URL marks (#xvideo-mock-nospace, -nospace-all, -denied, -savefail, -stall, -refused, -unknown), read by downloader.web.ts and saver.web.ts and, only in builds with EXPO_PUBLIC_ENGINE=mock, by the native downloader and saver; plus MOCK_FAIL_HOST handled by the native downloader in mock builds (8.12).
- Keep the existing guarantees and their tests: run tokens; cancel frees the slot at once; cancelBatch cancels queued jobs first; a save to Photos that has started can't be cancelled; temp-first downloads in Caches/downloads/<job>-<attempt>/; nothing can save the same file twice. Add tests for every new behavior with the fake file system.
- No UI. Export what the UI will need (selectors, counts, actions) and list it in your report.`

const ERRORS = `${COMMON}

TASK: the error mapping of DESIGN.md section 8. The copy layer (src/copy), the engine changes (EngineError.preview) and the download layer exist from earlier agents.

Read: all of section 8, the formatters of 9.4 that error bodies use, the error keys in 10.4, and 12.2 (what errors announce).

You own: src/features/errors/** (new).

Deliver:
- src/features/errors/error-view.ts: errorView(error, context), the pure function that maps every EngineError code and transfer error (with UnavailableReason and NoMediaKind) in its context (resolve, transfer, batch, library, settings and the others section 8 uses) to what the UI shows: the variant (A card, B transfer row, C inline hint), icon name, tone, title and body with their values, primary and secondary actions, haptic, whether and what it announces, the "From X" block, the leading input icon during failedResolve, and the rate-limit countdown data, exactly as the section 8 tables define them. Strings come from t() in @/copy.
- src/features/errors/from-x.ts: fromXText() per 8.3 (drop sentences that match FORBIDDEN_COPY or "learn more"; at least 12 characters; cut at a sentence within 200; hidden when 60% or more of its 4+-letter words repeat the card; curly quotes).
- Tests: the section 8 tables are the oracle, with one test per row, covering every EngineErrorCode, UnavailableReason, NoMediaKind and transfer error; the tombstone fixtures in src/engine/__fixtures__ through fromXText; every errorView output passing FORBIDDEN_COPY.
- Pure TypeScript with no React or react-native imports, so it runs in node. The haptic is a name the UI later passes to @/core/haptics.`

const clip = (s, n) => (typeof s === 'string' ? (s.length > n ? s.slice(0, n) + '\n[report cut at ' + n + ' characters]' : s) : '(no report)')

const CHECK_X = (reports) => `${COMMON}

TASK: adversarially check the theme, UI primitives and root shell that three agents just built (DESIGN.md 15.4 steps 1 to 3), and fix what is wrong. Assume there are defects. Your job is to find them, prove each one against the spec or the installed code, and fix it.

Their reports follow. Don't trust them; verify.

=== THEME REPORT ===
${clip(reports.theme, 9000)}

=== PRIMITIVES REPORT ===
${clip(reports.primitives, 9000)}

=== SHELL REPORT ===
${clip(reports.shell, 9000)}

Read the spec sections they implemented: 3, 4.2, 4.5, 6.3, 6.4, 6.5, 6.15, 6.19, 6.23, 6.24, 6.29, 2.1 to 2.7, 11.1 to 11.3, 11.7, 11.8, 11.10 to 11.14, 12.1 to 12.4, 12.7, 13.1, 13.5, 14.1, 14.7, 15.1 to 15.4.

You own: src/theme/**, src/ui/**, src/app/**, src/features/shell/**, src/components/**, biome.json, eslint.config.js, app.config.ts, package.json and package-lock.json. Other agents may still be working on src/core, src/engine, src/copy and src/features/errors: don't edit those.

Check at least:
- every token value against section 3 (compare each value; transcription errors are likely), that the contrast test really computes the pairs 3.1.4 lists, and the four palettes;
- every primitive against its 6.x spec: sizes, hit slop and the 44 / 48 pt targets (12.7), states (pressed, disabled, loading, focus), accessibility roles, labels, states and hints (12.1), font scaling limits (12.3), the Reduce Motion and Reduce Transparency fallbacks;
- API correctness of every call into expo-glass-effect, expo-blur, react-native-svg, Reanimated 4.7, gesture-handler 3.3, expo-router NativeTabs, react-native-keyboard-controller and AccessibilityInfo, against the installed type definitions and the SDK 58 docs;
- the root layout's provider order and behavior (2.2, 14.1), that nothing the old root layout did was lost (splash hold with timeout, initAppearance, initDownloads, ErrorBoundary, screenErrorBoundary), route presentations (2.2, 11.3), and deep links and the share entry still reaching the Save tab;
- layering and the 14.7 lint rules really enforced (try a forbidden import in a scratch file under src/, run the linter, then delete the file);
- the hard rules.
Then run npm run lint, npx tsc --noEmit, npx vitest run, npm run export:web and npx playwright test e2e/smoke.spec.ts (all projects).

Report each defect found (file:line, what the spec says, what the code did, how you fixed it), anything you couldn't fix, and the check results.`

const CHECK_Y = (reports) => `${COMMON}

TASK: adversarially check the copy layer, the engine and store changes, the download layer and the error mapping that four agents just built (DESIGN.md 15.4 steps 4 to 6 and section 8), and fix what is wrong. Assume there are defects. Your job is to find them, prove each one against the spec or the installed code, and fix it.

Their reports follow. Don't trust them; verify.

=== COPY REPORT ===
${clip(reports.copy, 8000)}

=== ENGINE AND CORE REPORT ===
${clip(reports.engine, 8000)}

=== DOWNLOADS REPORT ===
${clip(reports.downloads, 8000)}

=== ERROR MAPPING REPORT ===
${clip(reports.errors, 8000)}

Read: all of section 8, 9.1, 9.3 to 9.7, 10.3 and 10.4 (to check strings), 11.6, 11.9, 14.5 and 16.2.

You own: src/copy/**, src/engine/**, src/core/**, src/features/errors/** and src/__tests__/**. Other agents may still be working on src/theme, src/ui, src/app and src/features/shell: don't edit those.

Check at least:
- strings.ts against 10.4, verbatim (check at least 80 keys spread over every group, and every error key), and FORBIDDEN_COPY and the allow-list against 8.3.2 and 8.3.3;
- errorView against every row of the section 8 tables;
- the download behaviors against 9.6, 9.7, 8.7, 8.8, 8.10 and 8.11, with special care for races: cancel in each phase, pause and resume across going offline, relaunch reconciliation, Undo windows, the Android partial-file resume (read the installed expo-file-system Android source for how resume works: the Range header and the fallback when the server answers 200), iOS behavior, job record writes (atomic, no lost updates), and that nothing can save the same file twice;
- mocks and dev aids doing nothing unless the mock engine is on (EXPO_PUBLIC_ENGINE=mock), and URL marks honored only then;
- the stores' loadError, retryLoad and libraryReset behavior and persistence (partialize leaves out transient fields);
- usePost's timings and the very slow flag; via=share;
- the hard rules.
Then run npm run lint, npx tsc --noEmit and npx vitest run.

Report each defect found (file:line, what the spec says, what the code did, how you fixed it), anything you couldn't fix, and the check results.`

const need = (label) => (r) => {
  if (!r) throw new Error(label + ' returned nothing (stopped early, probably on a usage limit)')
  return r
}

const [chainX, chainY] = await parallel([
  async () => {
    const P = 'Theme, primitives, shell'
    const theme = need('theme')(await agent(THEME, { label: 'theme', phase: P }))
    log('Theme layer done')
    const primitives = need('primitives')(await agent(PRIMITIVES, { label: 'primitives', phase: P }))
    log('UI primitives done')
    const shell = need('shell')(await agent(SHELL, { label: 'shell', phase: P }))
    log('Root shell done')
    const check = need('check-x')(await agent(CHECK_X({ theme, primitives, shell }), { label: 'check:theme-ui-shell', phase: P }))
    log('Theme, primitives and shell checked')
    return { theme, primitives, shell, check }
  },
  async () => {
    const P = 'Copy, engine, downloads, errors'
    const copy = need('copy')(await agent(COPY, { label: 'copy', phase: P }))
    log('Copy layer done')
    const engine = need('engine')(await agent(ENGINE, { label: 'engine-core', phase: P }))
    log('Engine and core changes done')
    const downloads = need('downloads')(await agent(DOWNLOADS, { label: 'downloads', phase: P }))
    log('Download layer done')
    const errors = need('errors')(await agent(ERRORS, { label: 'errors', phase: P }))
    log('Error mapping done')
    const check = need('check-y')(await agent(CHECK_Y({ copy, engine, downloads, errors }), { label: 'check:copy-core-errors', phase: P }))
    log('Copy, core, downloads and errors checked')
    return { copy, engine, downloads, errors, check }
  },
])

return { chainX, chainY }
