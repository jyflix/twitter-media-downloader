export const meta = {
  name: 'finish-fixes',
  description: 'Finish the interrupted review fixes (storage/downloads, platform), then adversarially check every fix set (also engine and release)',
  phases: [
    { title: 'Finish', detail: 'complete the two fix sets an earlier agent left half done' },
    { title: 'Check', detail: 'one adversarial checker per fix set; repairs what it breaks' },
  ],
}

const REPO = '/home/user/x-insta-video-downloader'
const SCRATCH = '/tmp/claude-0/s/627037400211/scratchpad'
const BASE = '6fa5d29'

const COMMON = `
Repository: ${REPO}. "X Video" is an Expo SDK 58 / React Native 0.88 app for Android and iOS that saves media from PUBLIC X posts through X's public embed endpoint. No sign-in, no accounts and no cookies, ever. The app must never suggest logging in or signing in. Read docs/ARCHITECTURE.md first.
Context: a code review confirmed the findings below. Fixer agents started on them and were cut off midway by a usage limit. Their partial work is committed as WIP. See every change since the pre-fix baseline with: cd ${REPO} && git diff ${BASE} -- <paths>.
Rules:
- Edit ONLY the files in your scope. Other agents are editing other parts of the repo at the same time; never touch their files.
- Do not commit, stash, reset, or run any git command that changes state. Do not install or remove packages. Do not edit docs/*.md unless your scope lists it; report needed doc changes instead.
- Never trust memory for Expo, React Native, Android or iOS APIs. Check the SDK 58 docs in /root/.expo/agent-cli/docs/versions/v58.0.0/sdk/<module>.md and the sources and types in node_modules.
- NEVER run expo prebuild inside ${REPO}. To check generated native code: rsync ${REPO} to a scratch copy under ${SCRATCH} (exclude node_modules, android and ios), symlink node_modules into it, and run "npx expo prebuild --no-install --platform android|ios" there.
- Tests use vitest with environment node. They live in __tests__ next to the code and import with the '@/...' alias. vitest only includes src/**/*.test.ts. Every fix gets a test that would fail without the fix.
- Code style: TypeScript strict, small focused functions, short comments that explain why, single quotes, semicolons, 140 columns.
- Before finishing, run from ${REPO}: npx vitest run, npx tsc --noEmit, npx biome check . Fix everything in your scope. Failures outside your scope may come from another agent's in-progress edits: re-run once, then just report them.
`

const DOWNLOADS_FINDINGS = `
1. library-hydrate-wipe (critical). Today a failed library read at startup leaves items [] and the next state change persists [] over the user's data. Zustand 5 persist works like this: a rejected getItem calls onRehydrateStorage's callback with (undefined, error) and never merges; any later set() calls setItem. Also, on Android, AsyncStorage 2.2 stores each value in one SQLite row read through a 2 MB CursorWindow (with a 6 MB total database cap), which a 2000-item library can exceed. Required:
   a. Move the library index out of AsyncStorage on native. New src/core/library-storage.ts implements a zustand PersistStorage backed by a JSON file in the document directory, written atomically: temp file in the same directory, then replace; if move can't overwrite, delete then move; on read, fall back to the temp file when the real one is missing. library-storage.web.ts keeps AsyncStorage (the existing appStorage) for the web preview. The app has never shipped, so there is no migration.
   b. Guard writes: setItem and removeItem for a key are no-ops until getItem for that key has succeeded once this session. Implement the guard as a reusable wrapper in persist.ts, used by both the library and settings stores.
   c. Corrupt data: if the JSON can't be parsed, back it up to 'xvideo-library.corrupt.json' (replacing an older backup), start empty with writes allowed, and set a non-persisted libraryReset: true. For settings, corrupt data means defaults.
   d. Read failure (I/O error): hydrated still becomes true (src/app/_layout.tsx waits on the hydrated flags), plus a non-persisted loadFailed: true. Writes stay blocked, reconcile does NOT run, and retryLoad() calls persist.rehydrate(). Keep hydrated, loadFailed and libraryReset out of the persisted payload.
   e. Use the (state, error) arguments of onRehydrateStorage in both stores.
2. ios-absolute-fileuri (high). iOS changes the app container path on updates and sideload refreshes. In the library store's merge, rebase every persisted file:// fileUri onto the current libraryDirectory() using its last path segment. Leave non-file URIs (web mock://) alone. reconcile then checks the rebased URIs.
3. downloader-abort-regex (high). In downloader.ts mapDownloadError, report 'cancelled' ONLY when the AbortSignal was aborted; the Android "Software caused connection abort" message is a network drop. Other errors become download_failed, or storage_full for no-space, so downloads.ts' offline conversion and retryOffline apply.
4. cancel-hang (high). On Android the native download task can stay pending forever after cancel. In downloadFile:
   - race task.downloadAsync() against a promise that rejects with EngineError('cancelled') on abort;
   - best-effort delete the target immediately, and again when the native promise settles;
   - call task.release() only after the native promise settles, and ignore late results.
   In downloads.ts cancel() of a running job: mark it cancelled, free its concurrency slot and pump() immediately. Give every run a token so a stale run can never patch the job or touch the library.
5. partial-in-library and same-destination (medium).
   - ALWAYS download into tempDirectory() under a job-unique name. Only after success pick the final unique library name and move, with uniqueFile and move in one synchronous step in moveToLibrary.
   - Interrupted downloads leave files only in temp, which initDownloads clears at startup. Two jobs for the same media at different qualities never share a file.
   - Keep the save-only retry: a job whose downloaded file still exists skips re-downloading.
   - clearFiles deletes every file in the library directory, including unreferenced ones. No automatic orphan sweep.
6. ios-free-space (medium). On iOS the pre-download free-space check uses getFreeDiskStorageAsync from 'expo-file-system/legacy' (verify the export in docs filesystem-legacy.md). Android keeps Paths.availableDiskSpace. files.web.ts returns a large mock value. If free space is unknown, skip the check.
7. max-items-orphan (low). When upsert drops entries beyond MAX_ITEMS, delete their kept files the way remove() does.
Required tests:
- a hydrate failure never persists [];
- corrupt JSON is backed up and reset;
- fileUri rebasing;
- cancel frees the slot even when the native promise never settles;
- a network 'connection abort' maps to download_failed or offline, not cancelled;
- concurrent same-media jobs at different qualities get different files;
- interrupted downloads never touch the library directory;
- eviction deletes files;
- iOS uses the legacy free-space call.`

const DOWNLOADS_SCOPE = 'src/core/downloader.ts src/core/downloader.web.ts src/core/downloads.ts src/core/files.ts src/core/files.web.ts src/core/library.ts src/core/persist.ts src/core/settings.ts src/core/library-storage.ts src/core/library-storage.web.ts src/core/__tests__/downloads.test.ts src/core/__tests__/persist.test.ts src/core/__tests__/fake-file-system.ts, plus new test files named after these modules (library.test.ts, library-storage.test.ts, files.test.ts, downloader.test.ts, settings.test.ts in src/core/__tests__)'

const PLATFORM_FINDINGS = `
1. ios-share-text-question-mark-drops-link (medium). share.ts sharedTextFrom takes url.split('?')[1], which cuts a shared link that itself contains '?'. Example: xvideo://expo-sharing?text=https://x.com/a/status/1?s=46, because URLComponents leaves '?', '/' and '&' unescaped.
   - Take the query after the FIRST '?'. Treat everything after 'text=' up to the end as the text: 'text=https://x.com/a/status/1?s=46&t=abc' keeps '&t=abc'. The plugin adds no other keys.
   - Keep the tolerant decode: plus becomes space; keep the raw text on malformed escapes.
   - No URLSearchParams: RN's polyfill throws on '%' and cuts at a second '='.
   - Tests.
2. android-share-replayed-after-process-death (medium). In plugins/with-x-video.js add a withMainActivity mod. It adds 'import android.content.Intent' and, at the top of MainActivity.onCreate before super.onCreate, replaces a restored SEND intent with a launcher intent:
   if ((savedInstanceState != null || (intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) && intent.action == Intent.ACTION_SEND) { intent = Intent(Intent.ACTION_MAIN).setClass(this, MainActivity::class.java) }
   The mod must be idempotent (marker comment) and must throw a clear error if onCreate can't be found. Verify the generated MainActivity.kt in a scratch prebuild.
3. ios-share-extension-label (medium). expo-sharing's extension Info.plist gets CFBundleDisplayName '$(PRODUCT_NAME)', which resolves to 'expo-sharing-extension' in the share sheet. Set it to config.name ('X Video') with @expo/plist, after expo-sharing has written the file. Warn via WarningAggregator.addWarningIOS if the file is missing. Verify in a scratch iOS prebuild.
4. android-appearance-override-lost-on-recreate (medium). expo-system-ui resets night mode on every MainActivity onCreate. In appearance.ts, re-apply the current setting whenever AppState becomes 'active', and export reapplyAppearance(). Tests with mocked react-native.
5. android-haptics-unsupported-constants (low). AndroidHaptics constants throw below their API level: CONFIRM and REJECT need API 30; SEGMENT_TICK and TOGGLE_ON need API 34. Check node_modules/expo-haptics' android HapticsTypes.kt for every constant used.
   - Gate each mapping on Platform.Version. Fallbacks: success uses notificationAsync(Success) below 30; error uses notificationAsync(Error) below 30; select uses Clock_Tick below 34; toggle uses Virtual_Key below 34.
   - Keep the iOS mapping and the haptics setting check.
   - Tests with mocked expo-haptics and Platform.
6. android-allowbackup-uploads-library (low). In app.config.ts add allowBackup: false to the android block. @expo/config-plugins AllowBackup.js defaults to true. Verify the scratch prebuild's AndroidManifest has android:allowBackup="false".`

const PLATFORM_SCOPE = 'src/core/share.ts src/core/share.web.ts src/core/appearance.ts src/core/haptics.ts plugins/with-x-video.js app.config.ts src/core/__tests__/share.test.ts src/core/__tests__/appearance.test.ts, plus new test files src/core/__tests__/haptics.test.ts and src/core/__tests__/with-x-video-plugin.test.ts (requiring ../../../plugins/with-x-video.js)'

const ENGINE_FINDINGS = `
The engine fixer finished: 317 engine tests passed. Its intended fixes were:
1. Every request sends credentials: 'omit'. expo/fetch defaults to 'include'.
2. The tombstone text drops every sentence that asks to log in, sign in, sign up or create an account; classification still uses the raw text.
3. The 15 s timeout and the caller's abort also cover reading the body.
4. Short links resolve with HEAD and redirect 'manual', at most 3 hops, and never request a host off X (t.co, pic.x.com, pic.twitter.com only).
5. A short-link hop answering 429 gives rate_limited with Retry-After, 5xx gives network, and 404 gives not_found.
6. A link candidate stops at the first non-ASCII character (CJK, emoji, zero-width characters, curly quotes), and percent-encoded URLs still work.
7. Root /status/<id> and /statuses/<id> URLs parse.
8. The preceding-character skip applies only to scheme-less candidates.`

const RELEASE_FINDINGS = `
The release fixer finished: 384 tests passed at the time. Its intended fixes were:
1. release.yml downloads only the android and ios artifacts and hashes only *.apk and *.ipa. It uploads explicit globs when creating or updating a release, and a missing APK or IPA fails the job.
2. scripts/release.mjs splices the changelog by index, so $& and $$ survive.
3. Prerelease-to-final version bumps follow npm semver inc semantics.
4. The README's iPhone install steps include Developer Mode.
5. README.md and SECURITY.md list the real hosts:
   - cdn.syndication.twimg.com;
   - t.co, pic.x.com and pic.twitter.com, resolved one hop at a time and never followed off X;
   - video.twimg.com and pbs.twimg.com.
   Requests carry no cookies and no account.
Also in your scope: make every other place that lists the hosts or describes short-link handling match the engine's real behaviour (src/engine/syndication.ts): the footer in scripts/release-notes.mjs, the privacy bullet in CHANGELOG.md, and the short-link description in docs/ARCHITECTURE.md (only those lines).`

const RELEASE_SCOPE = '.github/workflows/release.yml scripts/release.mjs scripts/release-notes.mjs README.md docs/RELEASING.md SECURITY.md CHANGELOG.md, and only the host and short-link lines of docs/ARCHITECTURE.md'

const FINISH = (area, findings, scope) => `${COMMON}
You are finishing the "${area}" fix set. An earlier agent was cut off partway through it.
Your scope (edit only these): ${scope}.
The confirmed findings to fix:
${findings}
Evidence and the reviewers' probes are in ${SCRATCH}/review-platform-release.txt and ${SCRATCH}/review/verify-${area}, ${SCRATCH}/review/${area}.
Steps:
1. Read git diff ${BASE} for your scope, and the new files in it, to see what the earlier agent already did.
2. For EACH finding, decide whether it is fully fixed, partly fixed or not started, by reading the code and its tests, not by trusting comments.
3. Complete every finding. Every fix needs a test that would fail without it.
4. Run the checks listed in the rules.
Return a concise report. For each finding id: its status before you started, what you changed (file:function) and which tests cover it. Then list doc changes needed outside your scope and anything you could not do, with the reason.`

const CHECK = (area, findings, scope) => `${COMMON}
You are the adversarial checker for the "${area}" fix set. Scope (edit only these): ${scope}.
The findings the fixes were meant to address:
${findings}
1. Read the full change: cd ${REPO} && git diff ${BASE} -- <scope paths>, plus new files in scope.
2. For each finding, try hard to break the fix:
   - wrong edge cases, and regressions in behaviour that used to work;
   - misuse of SDK 58 APIs (check the docs and node_modules sources);
   - races and missing cleanup;
   - generated native code that would not compile (scratch prebuild only);
   - workflow logic that misbehaves on re-runs or missing files;
   - tests that pass without testing the claim, such as mocks that hide the bug.
   Write probes under ${SCRATCH}/check2-${area}.
3. Fix every real defect within scope, each with a test.
4. Run npx vitest run, npx tsc --noEmit and npx biome check . and report the final status.
Return a concise report:
- each finding with its verdict (fixed and verified / fixed by you now / still open, and why);
- the defects you found and how you fixed them;
- doc changes needed outside your scope;
- the final test, typecheck and lint status.`

const AREAS = [
  { key: 'downloads', findings: DOWNLOADS_FINDINGS, scope: DOWNLOADS_SCOPE, finish: true },
  { key: 'platform', findings: PLATFORM_FINDINGS, scope: PLATFORM_SCOPE, finish: true },
  { key: 'engine', findings: ENGINE_FINDINGS, scope: 'src/engine/** (sources, __tests__, __fixtures__)', finish: false },
  { key: 'release', findings: RELEASE_FINDINGS, scope: RELEASE_SCOPE, finish: false },
]

const results = await pipeline(
  AREAS,
  (a) => (a.finish
    ? agent(FINISH(a.key, a.findings, a.scope), { label: `finish:${a.key}`, phase: 'Finish' })
    : Promise.resolve('(fix set already complete; only the check runs)')),
  (finishReport, a) => agent(CHECK(a.key, a.findings, a.scope), { label: `check:${a.key}`, phase: 'Check' })
    .then((checkReport) => ({ area: a.key, finishReport, checkReport })),
)
return results
