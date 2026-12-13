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
| design-mockups: render done (the user has the first previews); the check pass is running | `wf_484b5c8c-c08` | `~/.claude/projects/-home-user-x-insta-video-downloader/9349f3c4-9d16-50e8-8576-13429d57910e/workflows/scripts/design-mockups-wf_654385f0-0c4.js` (copy: `.work/workflows/design-mockups.js`) | 2026-12-13 13:54; check from 14:24 |
| finish-fixes: finish and adversarially check the review fixes | `wf_dea46535-4cb` | `…/workflows/scripts/finish-fixes-wf_dea46535-4cb.js` (copy: `.work/workflows/finish-fixes.js`) | 2026-12-13 13:58 |
| design-finish: DESIGN.md sections 8-16, spec fixes, review, brand assets | `wf_1e5fbfff-2b0` | `…/workflows/scripts/design-finish-wf_1e5fbfff-2b0.js` (copy: `.work/workflows/design-finish.js`) | 2026-12-13 14:26 |

Transcript folders, which hold `journal.jsonl`: `~/.claude/projects/-home-user-x-insta-video-downloader/9349f3c4-9d16-50e8-8576-13429d57910e/subagents/workflows/<run ID>/`.

## Steps, in order

1. **In progress. Design preview mockups** (the user's latest request).
   - Done: rendered, and the four overview PNGs were sent to the user at 14:22.
   - Running: a second pass checks them against `docs/DESIGN.md` and fixes what's off. Send the improved overviews when it finishes.
   - Fold in the user's feedback whenever it arrives.
2. **In progress. Finish and verify the review fixes** (finish-fixes). Then run the checks: `npx vitest run`, `npx tsc --noEmit`, `npx biome check .` and `npx expo-doctor`. Then commit and push.
3. **In progress. Finish `docs/DESIGN.md`** (design-finish). Sections 8 to 16 are missing:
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
4. **Implement the UI per `docs/DESIGN.md`.** It needs `npx expo install react-native-keyboard-controller`.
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
