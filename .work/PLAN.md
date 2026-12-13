# Plan and resume notes

The user asked that the work resume by itself when a usage limit resets. Two things make that happen:

- **Hourly check.** A scheduled task named "Resume X Video work after usage limits" (`trig_012QL3S1HUgnK5wEYwoRBBze`, at 5 past each hour UTC) wakes this session every hour and follows the steps under "Resuming" below.
- **Exact-time check.** When a limit message shows its reset time (for example "resets 10:10am (UTC)"), also schedule a one-off `send_later` for a few minutes after that time. Then the work restarts on time instead of up to an hour late.

Keep this file current. Update it, then commit and push, whenever a workflow starts or finishes or a step changes state.

## Resuming

1. Check each workflow listed under "Running now":
   - its notification, or `journal.jsonl` in its transcript folder;
   - an agent that returned `null`, or an error that mentions a usage, rate or 5-hour limit, means it stopped on a limit.
2. If a limit is still in effect, stop there. The next hourly check tries again.
3. If a workflow stopped on a limit that has reset, resume it: `Workflow({ scriptPath, resumeFromRunId })`.
   - If its journal is gone (a fresh container), run the copy in `.work/workflows/` again. The agents read the committed code, so finished work is not redone.
   - If the scratch folder is gone, restore the inputs from `.work/` and update the paths at the top of the script.
4. If nothing is running and a step below is unfinished and needs no approval from the user, start the next one.
5. When every step is done, delete the hourly scheduled task.

## Running now

| Workflow | Run ID | Script | Started (UTC) |
| --- | --- | --- | --- |
| ui-foundation: theme, primitives, shell, copy, engine and core, downloads, error mapping, two checkers (15.4 steps 1 to 6) | `wf_a070cdc3-2ec` | `…/workflows/scripts/ui-foundation-wf_a070cdc3-2ec.js` (copy: `.work/workflows/ui-foundation.js`) | 2026-12-13 19:55 |

While a workflow runs, its agents edit the working tree. Commit only the files you changed yourself (`git add <file>`), never `git add -A`, until the workflow has finished.

After ui-foundation: run every check yourself (lint, typecheck, unit tests, `npm run export:web`, the smoke test), commit with a real message, then start ui-save. ui-save also wires the dev aids that need screens: the crash mark in PostCard, `?crash=app` in the root layout.

CI run `49137113920` for `74f0236` (the review fixes) passed: lint, typecheck, unit tests, web end-to-end and the Android APK.

Transcript folders, which hold `journal.jsonl`: `~/.claude/projects/-home-user-x-insta-video-downloader/9349f3c4-9d16-50e8-8576-13429d57910e/subagents/workflows/<run ID>/`.

## Steps, in order

1. **Done. Design preview mockups** (the user's request).
   - The first previews were sent at 14:22, and the polished ones at 14:45.
   - Source: `/tmp/claude-0/s/627037400211/scratchpad/mockups/` (`build/build.js`, `build/render.js`). Rebuild them after design changes the user asks for.
   - Fold in the user's feedback whenever it arrives.
2. **Done. Review fixes and their follow-ups.**
   - Committed as `74f0236` with CI enabled: 663 tests pass, and tsc, biome and expo-doctor are clean.
   - Reports: `/tmp/claude-0/s/627037400211/scratchpad/finish-fixes-reports.md`, plus the fix-followups journal.
3. **Done. Finish `docs/DESIGN.md` and the brand assets** (design-finish, `wf_1e5fbfff-2b0`).
   - Sections 8 to 16 are written and reviewed (about 5470 lines). Every spec fix the mockup checker found is in.
   - Brand: masters in `assets/brand/`, PNGs in `assets/images/`, `npm run brand` (`scripts/render-brand-assets.mjs`). `BRAND` in `app.config.ts` is set and exported; the splash uses `imageWidth: 100`. Section 13 matches what was made.
   - The reviewer turned "Report a problem" into "Known problems", which opens `{repository}/issues` (`issues/new` needs a GitHub account).
   - `npm run lint` now runs Biome and then `expo lint --max-warnings 0` (eslint-config-expo, kept because AGENTS.md asks for `npx expo lint`).
4. **Implement the UI per `docs/DESIGN.md`**, in the order of 15.4, as three workflows:
   - **ui-foundation** (15.4 steps 1 to 6): theme and copy, then UI primitives and the engine, core and download changes, then the root shell, then checkers.
   - **ui-save** (steps 7 to 9): save logic and overlays, then the Save screen, then checkers.
   - **ui-screens** (steps 10 to 13): Library, Settings, Details and share help, then the Player, the brand integration, then checkers.
   It needs `npx expo install react-native-keyboard-controller`. Code changes the spec asks for, besides the screens:
   - package.json `description` becomes "Save videos, GIFs and photos from public X posts to your phone.";
   - the mock labels in `src/engine/mock.ts` become "Protected posts" and "Suspended author"; new mock 5016 and the other new mock IDs (8.12);
   - the library and settings stores get `loadError: 'unreadable' | 'newer' | null` (14.5);
   - `src/core/downloader.ts`: a `null` result means paused (9.6); on Android keep the partial file on failure and retry with `fromSavable` (8.11);
   - the mock native downloader handles `MOCK_FAIL_HOST` (8.12); the web dev aid `?mockLoadFail=library|settings` (16.2);
   - `icon-dark` and `icon-tinted` for iOS (13.2, build step 13).
5. **Docs:** README screenshots, the UI section of ARCHITECTURE, and CHANGELOG.
6. **Verify:** all checks, web screenshots, a local Android build, and a second adversarial review pass over the UI.
7. **Ask the user first. Never do these on your own:**
   - create `main`;
   - tag or publish v1.0.0;
   - set the signing secrets;
   - run an iOS build on GitHub's macOS runners, which bill at 10 times the normal rate;
   - make the repository public. While it is private, nobody else can download the releases, and the app's Check for updates, Source code and Known problems links open a 404 page.

## Rules that always apply

- No sign-in, login, accounts or cookies anywhere in the app, ever.
- Develop on `claude/affectionate-ptolemy-n045u3` only. No pull request unless the user asks.
- Delete `.work/` before the first release.
