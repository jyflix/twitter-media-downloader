export const meta = {
  name: 'fix-followups',
  description: 'Close the follow-ups the fix checkers raised (avatar host, long-input speed, downgrade safety, prerelease versions, plist dependency) and bring ARCHITECTURE/PRODUCT docs up to date, then adversarially check both',
  phases: [
    { title: 'Fix', detail: 'code follow-ups and docs, in parallel on disjoint files' },
    { title: 'Check', detail: 'adversarial check of the code changes and of every doc claim against the code' },
  ],
}

const REPO = '/home/user/x-insta-video-downloader'
const SCRATCH = '/tmp/claude-0/s/627037400211/scratchpad'
const REPORTS = SCRATCH + '/finish-fixes-reports.md'

const COMMON = `
Repository: ${REPO}. "X Video" is an Expo SDK 58 / React Native 0.88 app for Android and iOS that saves media from PUBLIC X posts through X's public embed endpoint. No sign-in, no accounts and no cookies, ever. Read docs/ARCHITECTURE.md first.
The review fixes just landed and are verified: 507 tests pass, tsc and biome are clean. The fixers' and checkers' full reports are in ${REPORTS}. They list follow-ups and doc changes, which are your input.
Rules:
- Edit ONLY the files in your scope. Another agent is working on other files at the same time, and a third is editing docs/DESIGN.md and assets/; never touch those.
- Do not commit, stash, reset, or run any git command that changes state.
- Never trust memory for Expo or React Native APIs. Check ${'/root/.expo/agent-cli/docs'}/versions/v58.0.0/sdk/*.md and the sources in node_modules.
- Tests use vitest with environment node, under src/**/__tests__. Every code change gets a test that fails without it.
- Style: TypeScript strict, small functions, comments that explain why, single quotes, semicolons, 140 columns.
- Before finishing, run from ${REPO}: npx vitest run, npx tsc --noEmit, npx biome check . Fix anything in your scope; report failures outside it.
`

const CODE = `${COMMON}
Your scope: src/engine/** (sources and tests), src/core/persist.ts, src/core/library.ts, src/core/settings.ts and their tests in src/core/__tests__, app.config.ts, scripts/release.mjs, src/__tests__/release-scripts.test.ts, package.json and package-lock.json.
Do these follow-ups:
1. Avatar host (privacy). Users with X's default avatar get an image URL on abs.twimg.com. That host is in no host list, and the app promises to contact only the documented hosts: cdn.syndication.twimg.com, t.co, pic.x.com, pic.twitter.com, video.twimg.com and pbs.twimg.com.
   - In the engine's normalisation, keep an avatar URL only when it is https on pbs.twimg.com; otherwise drop it so the UI shows its fallback.
   - Apply the same rule to every other image or media URL the engine hands to the UI: media, thumbnails and posters. Keep only https on video.twimg.com or pbs.twimg.com, and handle the rest gracefully.
   - Make the engine tests prove no URL outside those hosts ever reaches a normalised post, using every fixture and mock scenario.
2. Long-input speed. parseInput slows sharply on long text with no links: about 250 ms for 20,000 characters. Shared text is already capped at 500 characters, but pasted or typed text is not.
   - Find the cause; it is likely regex backtracking.
   - Fix it so that 100,000 characters of worst-case text parse in under 20 ms in Node, without changing any result.
   - Add a test with a generous time bound, plus regression tests that results are unchanged.
3. Downgrade safety. If the stored data's persist version is NEWER than the app's (a user installs an older build), zustand 5 without migrate logs an error and starts empty, and the next save overwrites the newer data.
   - For both stores, treat a newer stored version like a failed read: hydrated true, loadFailed true, writes stay blocked, nothing is overwritten.
   - An older stored version must migrate or sanitise as today.
   - Check zustand 5.1's persist source in node_modules for exactly what happens on a version mismatch and when migrate throws.
   - Tests.
4. Prerelease versions.
   - Read app.config.ts and scripts/release.mjs. A prerelease like 1.1.0-beta.1 gets the same build number as 1.1.0. Its iOS CFBundleShortVersionString would contain "-beta.1", which is not a valid short version string: it must be up to three period-separated integers.
   - Make the iOS version the base x.y.z for prereleases.
   - Decide whether build numbers must differ between a prerelease and its final release for an update to install over it, on Android (versionCode) and on iOS (sideloaded IPA, CFBundleVersion). Implement the safe choice without breaking the existing packing and its tests, and document the decision in a code comment.
   - Tests in src/__tests__/release-scripts.test.ts or a new src/__tests__ file.
5. Add "@expo/plist": "^0.10.2" to devDependencies; plugins/with-x-video.js requires it, and it only resolves today through hoisting. Use: npx expo install @expo/plist@^0.10.2 -- --save-dev. Then confirm npx expo-doctor still passes.
Return a concise report: what you changed for each item (file:function), the tests, measured numbers, and doc changes needed (docs are another agent's job: list the exact facts).`

const DOCS = `${COMMON}
Your scope: docs/ARCHITECTURE.md and docs/PRODUCT.md only.
1. Apply every "doc changes needed" item in ${REPORTS} that targets these two files. Verify each claim against the current code in src/ and plugins/ before writing it; the code wins over the reports.
2. Add one line about each behaviour the code now has but these docs miss, if any.
3. Another agent is changing in parallel:
   - the engine to drop image URLs outside pbs.twimg.com and video.twimg.com;
   - parseInput's speed on long text;
   - both stores to refuse to overwrite data from a newer app version;
   - prerelease version numbers.
   Leave a short TODO marker (<!-- TODO(followups): ... -->) where those facts will go; the checker fills them in.
Keep the docs' existing style: short, factual, tables where they already use tables.
Return the list of changes, each with the code location that backs it.`

const CHECK = (code, docs) => `${COMMON}
You are the adversarial checker for two parallel changes.
Code follow-ups report:
${code}
Docs report:
${docs}
Your scope: everything the two agents touched (git status and git diff show it), except docs/DESIGN.md and assets/.
1. Code: try hard to break each follow-up.
   - Avatar and media host filtering: hosts in other cases, http vs https, look-alike hosts such as pbs.twimg.com.evil.com, userinfo tricks, a missing URL.
   - Parse speed and identical results: fuzz the old parser against the new one for equivalence. The old version is in git, at HEAD.
   - Downgrade handling with real zustand.
   - Prerelease version maths and the iOS short version.
   - The plist dependency.
   Fix real defects, each with a test.
2. Docs: check every sentence in docs/ARCHITECTURE.md and docs/PRODUCT.md that describes behaviour against the code. Fill in or replace every TODO(followups) marker with the facts from the code report, verified. Fix anything false.
3. Run npx vitest run, npx tsc --noEmit, npx biome check . and npx expo-doctor.
Return: the defects found and fixed, the doc corrections, and the final status of each command.`

phase('Fix')
const [code, docs] = await parallel([
  () => agent(CODE, { label: 'fix:code', phase: 'Fix' }),
  () => agent(DOCS, { label: 'fix:docs', phase: 'Fix' }),
])
if (!code || !docs) {
  log('A fix agent did not finish; stopping before the check.')
  return { code, docs, stopped: 'fix agent failed' }
}
phase('Check')
const check = await agent(CHECK(code, docs), { label: 'check', phase: 'Check' })
return { code, docs, check }
