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
| design-finish: DESIGN.md sections 8-16, spec fixes, review, brand assets | `wf_1e5fbfff-2b0` | `…/workflows/scripts/design-finish-wf_1e5fbfff-2b0.js` (copy: `.work/workflows/design-finish.js`) | 2026-12-13 14:26. The writers and integrator finished; review and brand stopped on the 5-hour limit (reset 18:50) and were resumed at 19:10. |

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
3. **In progress. Finish `docs/DESIGN.md`** (design-finish). Sections 8 to 16 are written and integrated (5417 lines); the adversarial review and the brand assets are running. Originally missing:
   - 8: errors;
   - 9: loading, formats, pause and resume;
   - 10: copy;
   - 11: platform;
   - 12: accessibility;
   - 13: brand;
   - 14: implementation notes;
   - 15: implementation map;
   - 16: definition of done.
   Use `.work/design/` as input. Then make the brand assets (icon, adaptive icon, splash, favicon).
   After design-finish, apply these spec fixes the mockup checker found, if the integrator or the reviewer didn't:
   - 4.3: the Charge sheen. 35% volt over ink renders olive (#4D5C1B). Specify an 80% core inside an 18% glow, slanted 14 degrees, in the 72 pt band; dark keeps white at 40%.
   - 6.17: the tip row is bg.field on bg.canvas (about 1.03:1). Move it to bg.surface with e1, like the first-run tiles.
   - 6.28: the first-run page needs about 504 pt, but only 492 pt is free between the header and the Dock on a 393 x 852 phone.
   - Settings rows whose title wraps to two lines get 11 pt of vertical padding (minimum height 52).
   - Then copy the BRAND colours from the brand designer's report into `app.config.ts`.
   - 5 (Haptics): the table disagrees with `src/core/haptics.ts`. The code is right:
     - below API 34, toggle uses Virtual_Key;
     - on API 24 to 29, success and error use `notificationAsync`.
   - Add these UI states, since the stores now expose them:
     - library and settings "couldn't load" with Retry (`retryLoad`);
     - a one-time notice for `libraryReset` (`dismissReset`);
     - Clear history, Clear library files and Delete disabled while `loadFailed`;
     - Cancel disabled while saving to Photos.
   - About screen: show `Constants.expoConfig?.extra?.releaseVersion`. `version` is x.y.z only, so prereleases need the extra field. The build number for 1.0.0 is 1000000, not 42; fix that example everywhere `{version}` is described.
4. **Implement the UI per `docs/DESIGN.md`.** It needs `npx expo install react-native-keyboard-controller`. Also from the copy writer:
   - package.json `description` becomes "Save videos, GIFs and photos from public X posts to your phone.";
   - the mock labels in `src/engine/mock.ts` become "Protected posts" and "Suspended author".
5. **Docs:** README screenshots, the UI section of ARCHITECTURE, and CHANGELOG.
6. **Verify:** all checks, web screenshots, a local Android build, and a second adversarial review pass over the UI.
7. **Ask the user first. Never do these on your own:**
   - create `main`;
   - tag or publish v1.0.0;
   - set the signing secrets;
   - run an iOS build on GitHub's macOS runners, which bill at 10 times the normal rate.

## Rules that always apply

- No sign-in, login, accounts or cookies anywhere in the app, ever.
- Develop on `claude/affectionate-ptolemy-n045u3` only. No pull request unless the user asks.
- Delete `.work/` before the first release.
