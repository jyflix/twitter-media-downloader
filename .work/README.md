# .work (temporary)

Working state for the build that is still in progress. It lets the work pick up again after a usage limit, or in a fresh container where the scratch folder is gone.

It is not part of the app. Nothing here is bundled, linted or tested. The whole folder is deleted before the first release.

| Path | What it is |
| --- | --- |
| `PLAN.md` | The order of the remaining work, what is running now, and how to resume it |
| `design/A.md`, `B.md`, `C.md` | The three candidate design specs that `docs/DESIGN.md` was built from |
| `design/verdicts.json` | The two design judges' scores, grafts and must-fix lists |
| `review/review-platform-release.txt` | Evidence for the confirmed platform and release review findings |
| `workflows/*.js` | The orchestration scripts for the background agents, so they can be re-run |
