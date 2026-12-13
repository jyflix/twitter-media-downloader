export const meta = {
  name: 'design-finish',
  description: 'Write DESIGN.md sections 8-16, apply the spec fixes found while rendering mockups, adversarially review the spec, and make the brand assets',
  phases: [
    { title: 'Write', detail: 'two writers: sections 8-10 (errors, loading, copy) and 11-16 (platform, a11y, brand, implementation, QA)' },
    { title: 'Integrate', detail: 'append, reconcile cross-references and copy keys, apply the mockup findings' },
    { title: 'Review', detail: 'adversarial spec review, and the brand assets in parallel' },
  ],
}

const REPO = '/home/user/x-insta-video-downloader'
const WORK = REPO + '/.work'
const SCRATCH = '/tmp/claude-0/s/627037400211/scratchpad'
const OUT = SCRATCH + '/design-final'
const DOCS = '/root/.expo/agent-cli/docs'

const CONTEXT = `
Product: "X Video", an Expo SDK 58 / React Native 0.88 app for Android and iOS. It saves videos, GIFs and photos from PUBLIC X posts through X's public embed endpoint.
Hard rules, which beat everything else:
- No sign-in, login, accounts or cookies anywhere, ever. No screen, string, error, hint or accessibility label mentions signing in, logging in, signing up, accounts, following, requesting access or verifying age, even for protected or age-restricted posts. The only exception is the five allow-listed privacy.* keys (the "No accounts" promise).
- No X logo, no X-like glyph, no #1D9BF0, no scalloped verification rosette.
- System fonts only. No Skia, Lottie or Rive. No confirmation dialogs; destructive actions run at once and offer Undo.
Sources:
- ${REPO}/docs/DESIGN.md: the final spec. Sections 0-7 are written and are the source of truth for decisions, tokens, motion, haptics, components and screen states. Sections 8-16 are referenced throughout ("section 8", "section 10.3", "section 15.2", ...) but not written yet.
- ${REPO}/docs/PRODUCT.md (requirements and error taxonomy) and ${REPO}/docs/ARCHITECTURE.md (layers).
- The candidate specs DESIGN.md was synthesized from: ${WORK}/design/C.md (its sections 8-14 are the closest starting point: error catalog, loading catalog, copy deck, platform adaptations, accessibility, app icon and splash, implementation notes), ${WORK}/design/A.md and ${WORK}/design/B.md (B section 13 has the most detailed "Drop" mark). The judges' grafts and must-fix lists are in ${WORK}/design/verdicts.json.
  - WARNING: C.md's protected and age-restricted copy breaks the first hard rule ("approved followers", "log in"). Never adopt any draft wording that does.
  - Drafts use other palettes (A: Iris). The final palette is section 3's Ink & Volt: ink #0B0C0F, volt #C8F031.
- The real code: src/engine/errors.ts (every EngineErrorCode and its options), src/engine/mock.ts (mock scenario IDs used by QA), src/engine/format.ts (number formatting that exists today), src/core/downloads.ts, saver.ts, files.ts, library.ts, settings.ts, clipboard.ts, share.ts, haptics.ts.
- Verify every Expo, React Native or library API you name against the SDK 58 docs in ${DOCS}/versions/v58.0.0/sdk/*.md and ${DOCS}/router/**, or the sources in ${REPO}/node_modules. Do not rely on memory.
Style: concrete and implementable. Exact values, strings, sizes and timings; no "TBD" and no open options. Match the voice, formatting and numbering style of sections 0-7.
`

const WRITE_A = `${CONTEXT}
Write sections 8, 9 and 10 of the spec as Markdown to ${OUT}/part-08-10.md. Do not edit docs/DESIGN.md or any other repo file.
Before writing, search sections 0-7 for every forward reference to sections 8, 9 and 10 (for example "ErrorCard A", "variant C", "W8", "Retrying in 24 s", "section 9.4", "section 9.6", "section 9.7", "section 10.2", "section 10.3", "section 8.3") and satisfy each one.
## 8. Error catalog
- Cover every error the app can show:
  - every EngineErrorCode;
  - every download and save failure: storage full, download failed, Photos permission denied or limited, offline, timeouts;
  - rate limits with Retry-After, and "X changed";
  - not found;
  - every tombstone: protected, suspended, age-restricted, removed for breaking rules, sensitive media hidden, media disabled by X;
  - text-only posts, live broadcasts and unsupported links;
  - partial failures in multi-item saves;
  - cancel, which shows no error UI.
- For each error give: where it shows (the ErrorCard variant from 6.18, the inline caption, a NoticeRow or a toast), icon, title, body, primary and secondary actions, auto-retry behaviour, haptic (section 5) and the mock scenario ID for QA.
- 8.3 covers copy rules: the sign-in rule and its automated copy test, with the five privacy.* keys allow-listed by exact key, and the cleaned "FROM X" tombstone block.
## 9. Loading catalog
- Skeletons, resolving and slow-network hints, with thresholds and timings.
- 9.4 Number formats: sizes, speeds, time left, durations, counts like 12.8K, relative and absolute dates. Match src/engine/format.ts, or say exactly what changes.
- 9.6 Pause and resume: offline mid-download, and the Undo window for cancel.
- 9.7 Relaunch: "Ready to save" (iOS finished while away) and "Interrupted · Download again".
## 10. Copy deck
- Voice and tone rules first.
- Then EVERY user-facing string as a key and text table for src/copy/strings.ts, grouped by area: save, dock, input, post, quality, progress, success, error, library, player, settings, privacy, onboarding, shareHelp, transfers, details, toast, offline, crash and a11y.
  - Include placeholders ({count}, {size}) and plural forms.
  - Include every string already quoted in sections 0-7, verbatim, so the deck is complete and consistent.
- 10.2 Input hints: invalid input, near-miss and other-site.
- 10.3 Label rules: button label composition, plurals, "~" for estimates, and "Photos" on iOS vs "Gallery" on Android.
Finish by re-reading your file against the hard rules and the forward references. Return the path and a list of decisions you made that sections 0-7 did not dictate.`

const WRITE_B = `${CONTEXT}
Write sections 11 to 16 of the spec as Markdown to ${OUT}/part-11-16.md. Do not edit docs/DESIGN.md or any other repo file. Another writer is doing sections 8-10, including the copy deck with keys grouped by area: save, dock, input, post, quality, progress, success, error, library, player, settings, privacy, onboarding, shareHelp, transfers, details, toast, offline, crash, a11y. Refer to copy by describing it and naming a key in that scheme; the integrator will reconcile.
Before writing, search sections 0-7 for every forward reference to sections 11-16 (for example "section 12.5", "section 13", "section 14.1", "section 14.3", "section 15.1", "section 15.2", "section 16") and satisfy each one.
## 11. Platform adaptations
Cover iOS vs Android:
- tab bar: NativeTabs, iOS 26 Liquid Glass vs Android Material;
- sheets, and the Paste control vs Android clipboard reading with its system toast;
- haptics, including the Android API-level fallbacks already coded in src/core/haptics.ts;
- "Photos" vs "Gallery", and back and predictive back;
- edge-to-edge and the status bar;
- share entry: the iOS share extension vs the Android SEND intent, and "Back to X" on Android only;
- keyboard, fonts, and SF Symbols vs Lucide per section 3.7.
## 12. Accessibility
- Roles, labels, hints and focus order per screen.
- Font scale caps (type.<role>.maxScale), Reduce Motion and Increase Contrast.
- 12.5: progress milestone announcements.
- The screen-reader flow through the Save flow.
- Touch targets, and status that never relies on colour alone.
## 13. App icon and splash
- The Drop mark, with exact geometry. Start from B.md section 13 and C.md 13.1, recoloured to the final tokens. It must be original and nothing like X's logo.
- iOS full-bleed icon.
- Android adaptive foreground, background and monochrome, with the safe zone.
- Splash, light and dark, with the exact colours for the BRAND constant in app.config.ts (splashLight, splashDark, adaptiveIconBackground).
- Favicon, and the 28 pt brand tile in the Save header (6.30).
## 14. Implementation notes
- 14.1 Keyboard: react-native-keyboard-controller (KeyboardProvider at the root, KeyboardStickyView for the Dock). It is not installed yet. Verify its API from its docs (fetch https://kirillzyusko.github.io/react-native-keyboard-controller/ pages if reachable) or state precisely what to verify on install.
- 14.2 Lists.
- 14.3 The expo-video config plugin (supportsPictureInPicture and the rest).
- Images (expo-image), performance budgets and state (zustand stores, the Save machine in src/features/save/machine.ts, dockModel), and the testing approach.
## 15. Implementation map
- 15.1 Folder structure.
- 15.2 The theme token TypeScript shape: colors per scheme including increased contrast, type roles with maxScale, spacing, radii, elevation, and motion springs and durations.
- Which components each screen uses.
- A prioritised build order.
## 16. Definition of done
- A visual and UX QA checklist: every state's screenshot in light and dark, mapped to a mock scenario ID from src/engine/mock.ts.
- The QA items referenced earlier: Back to X on Android 11 and 14, and the 8 pt Dock gap on both platforms.
- Accessibility and performance checks.
Return the path and a list of decisions you made that sections 0-7 did not dictate.`

const INTEGRATE = (a, b) => `${CONTEXT}
You are the integrator. Two writers produced ${OUT}/part-08-10.md and ${OUT}/part-11-16.md.
Writer reports:
--- 8-10 ---
${a}
--- 11-16 ---
${b}
Do this, editing ${REPO}/docs/DESIGN.md in place (no other repo files):
1. Append section 8, then 9 and so on to 16, after section 7, separated by "---" like the existing sections.
2. Reconcile:
   - every "section N" and "N.M" reference anywhere in the document resolves to a real heading;
   - every copy key used in sections 11-16 exists in the section 10 deck, and every string quoted in sections 0-7 is in the deck verbatim;
   - terminology matches sections 0-7, and there are no contradictions or duplicates.
3. Apply these corrections found while rendering phone mockups from the spec:
   a. Light theme: bg.field tiles and step discs on bg.canvas measure about 1.03:1 and are nearly invisible. Move the first-run share-row tiles and step discs to bg.surface with elevation e1, and fix any other unbordered bg.field-on-bg.canvas use.
   b. The first-run page (about 480 pt) does not fit above the Dock with its 24 pt bottom gap on a 393 x 852 phone. Make it fit, or specify it as a scroll view, with exact values.
   c. The example numbers disagree with each other, for example 24 MB vs "of 31.0 MB", and 1:54 at 2.2 Mbps is about 31 MB. Use one consistent set everywhere: a 1:27 video; 1080p ~24 MB at 2.2 Mbps; 720p ~12 MB at 1.1 Mbps; 480p ~6 MB at 550 kbps; 320p ~3 MB at 280 kbps; the Charge at 14.9 of 24.0 MB, 2.1 MB/s, 4 s left; Details: 1:27, 24.0 MB.
   d. Decide each gap the mockup renderer had to assume, and write the decision into the right subsection. Gaps:
      - the iOS 26 tab bar's floating geometry and the content bottom inset;
      - Library search field and segmented control heights;
      - the quality sheet's presentation on iOS 26;
      - Save canvas vertical alignment;
      - post text line clamps, so the done state never overflows;
      - the done state's tip row vs privacy row;
      - the protected state's input icon (W8's link icon vs a circle-check);
      - notice title colours, captions alignment and side-button icons;
      - Settings grouping when rows have different footnotes;
      - icons missing from 3.7 (Version: info; How to save from X: circle-help; Clear library files: file-x-2);
      - Library rows directly on bg.canvas.
4. Check the hard rules over the whole document:
   - search for log in, login, sign in, sign up, account, follow, age and verify; every hit must be a rule statement or one of the five allow-listed privacy.* strings;
   - #1D9BF0 appears only in the rule.
5. Re-read the result top to bottom once.
Return: what you appended, what you reconciled or corrected (with section numbers), and any open issue you could not resolve.`

const REVIEW = (integrated) => `${CONTEXT}
You are the adversarial reviewer of ${REPO}/docs/DESIGN.md. The integrator just appended sections 8-16 and applied corrections. Its report:
${integrated}
Try hard to find real defects, then fix them in place in docs/DESIGN.md (no other repo files):
- Coverage:
  - every EngineErrorCode in src/engine/errors.ts and every failure path in src/core (downloads.ts, saver.ts, files.ts) has a section 8 entry;
  - every state in section 7 has its copy in section 10;
  - every component in section 6 has accessibility specs in section 12;
  - every mock scenario in src/engine/mock.ts is used in section 16.
- Contradictions between sections 8-16 and sections 0-7: tokens, timings, haptics, component names, routes and state names.
- Hard rules: sign-in wording anywhere (including accessibility labels and hints), the X logo, #1D9BF0, confirmation dialogs.
- Feasibility: every API named exists in SDK 58 / React Native 0.88 with that name and behaviour. Check ${DOCS} and node_modules; say what you checked.
- Copy quality: plain, short, consistent, no jargon, no blame, and every error gives a way forward.
Also make sure these corrections are in the spec. They come from the mockup checker and the code-fix checkers; the integrator may have done some already.
- 4.3, the Charge sheen. 35% volt over ink renders olive (#4D5C1B) in light theme. Specify a bright core at 80% inside a soft glow at 18%, slanted 14 degrees, within the 72 pt band. Dark keeps white at 40%, with the same slant.
- 6.17: the tip row is bg.field on bg.canvas (about 1.03:1). Move it to bg.surface with e1, like the first-run tiles.
- 6.28: the first-run page must fit, or scroll, on a 393 x 852 phone. It needs about 504 pt; 492 pt are free between the header and the Dock.
- Settings rows whose title wraps to two lines get 11 pt of vertical padding (minimum height 52).
- Section 5 (Haptics) must match src/core/haptics.ts, which is correct:
  - below API 34, toggle uses Virtual_Key;
  - on API 24-29, success and error use notificationAsync;
  - CONFIRM and REJECT need API 30, SEGMENT_TICK and TOGGLE_ON need API 34.
- The stores now expose these states; each needs a designed state, copy in section 10 and an entry in section 8 where it is an error:
  - library and settings "couldn't load" with Retry (retryLoad);
  - a one-time notice when an unreadable library was set aside (libraryReset, dismissReset);
  - "made by a newer version" (NewerDataError: loadFailed with nothing overwritten);
  - Clear history, Clear library files and Delete disabled while loadFailed;
  - Cancel disabled while saving to Photos.
- The About screen shows Constants.expoConfig?.extra?.releaseVersion, the full version including any prerelease tag; expoConfig.version is x.y.z only. The build number for 1.0.0 is 1000000 (1.4.2 is 1004002), never 42. Fix every example that shows a version or build.
- Images come only from video.twimg.com and pbs.twimg.com. Avatars come only from pbs.twimg.com; anything else is dropped, so the avatar fallback (monogram) and an empty-thumbnail fallback must be specified.
Do not change section 13's mark geometry or colours unless they are broken; another agent is drawing the icon from it right now. If you must, describe the change in your report.
Return: each defect found (section, what, fix), and what you verified against docs or code.`

const BRAND = (integrated) => `${CONTEXT}
You are the brand designer. Read ${REPO}/docs/DESIGN.md: section 13 (app icon and splash), section 3 colours, and 6.30 (the Save header tile). The integrator's report, for context:
${integrated}
Produce production assets. The mark must be original and must not resemble X Corp's logo.
1. SVG sources in ${REPO}/assets/brand/:
   - icon.svg: 1024 x 1024, full-bleed, no baked-in corners, key content within the central ~80%;
   - adaptive-foreground.svg: 432 x 432, transparent, artwork inside the centred 264 x 264 safe zone;
   - adaptive-background.svg: 432 x 432;
   - monochrome.svg: 432 x 432, a single-colour white glyph on transparent, same safe zone;
   - splash.svg, splash-dark.svg and favicon.svg.
2. Render PNGs, overwriting the template placeholders, to exactly these sizes:
   - ${REPO}/assets/images/icon.png: 1024 x 1024, opaque;
   - android-icon-foreground.png: 512 x 512, transparent, the 432 artwork scaled proportionally;
   - android-icon-background.png: 512 x 512, opaque;
   - android-icon-monochrome.png: 432 x 432, transparent;
   - splash-icon.png and splash-icon-dark.png: 512 x 512, transparent; the splash plugin scales them down;
   - favicon.png: 48 x 48.
   Render with Playwright, which is preinstalled: require('playwright') works and chromium.launch() needs no options. Do NOT run playwright install. Use deviceScaleFactor 1.
   Put the script at ${REPO}/scripts/render-brand-assets.mjs so it can be re-run. If playwright is not a project dependency, resolve it with createRequire from the global npm root (npm root -g).
3. Verify every PNG's dimensions and alpha.
4. Look at icon.png with the Read tool, and also at a 64 px and a 29 px downscale (render those to ${SCRATCH}/brand-check/). Iterate until it is crisp, balanced and premium at small sizes, on light and dark wallpapers.
Do NOT edit app.config.ts (another agent owns it) or docs/DESIGN.md.
Return: the files written, the exact colours for app.config.ts's BRAND constant (splashLight, splashDark, adaptiveIconBackground), any place where you had to deviate from section 13 and why, and two sentences on the concept.`

phase('Write')
const [a, b] = await parallel([
  () => agent(WRITE_A, { label: 'write:8-10', phase: 'Write' }),
  () => agent(WRITE_B, { label: 'write:11-16', phase: 'Write' }),
])
if (!a || !b) {
  log('A writer did not finish; stopping before integration so nothing half-written lands in DESIGN.md.')
  return { a, b, stopped: 'writer failed' }
}

phase('Integrate')
const integrated = await agent(INTEGRATE(a, b), { label: 'integrate', phase: 'Integrate' })
if (!integrated) return { a, b, integrated, stopped: 'integrator failed' }

phase('Review')
const [review, brand] = await parallel([
  () => agent(REVIEW(integrated), { label: 'review', phase: 'Review' }),
  () => agent(BRAND(integrated), { label: 'brand', phase: 'Review' }),
])
return { a, b, integrated, review, brand }
