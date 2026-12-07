# VBC Member Care v4.14.6 — Cell Leader and Area Leader screen fixes

7 December 2026. Built on v4.14.5.

v4.14.6 contains ten small fixes to the Cell Leader and Area Leader phone app, approved from the before-and-after review page. It has no SQL, no new packages or settings, and no API or sign-in changes. The protected files are unchanged.

## Apply the update

- **If v4.14.5 isn't applied yet:** follow `VBC_v4_14_5_FIXES.md` first, using this package in place of the v4.14.5 one. That covers making the repository private, removing the files, and migration 039.
- **If v4.14.5 is already applied:** copy the three changed files below over your project, commit and push. There's no database step.

```powershell
git add -A
git commit -m "v4.14.6: Cell Leader and Area Leader screen fixes"
git push origin main
git log origin/main -1 --oneline
```

## What changed

| # | Screen | Before | After |
| --- | --- | --- | --- |
| 1 | Area Leader → Cells | "Sunday 6 Decs 6–7 pm" | "Sundays 6–7 pm", kept on one line |
| 2 | Check and send; Area Leader review | "1 people" | "1 person", "2 people" |
| 3 | Area Leader → Cells | "Last 4 meetings: — · — · — · —", broken across lines | A row per cell: "Last 4 weeks:" then a label for each week ("1 person" green, "No report" grey) |
| 4 | Every unavailable button | Faded red with faint text | Grey, dashed edge, readable text; turns red when usable |
| 5 | Offering and Dues | Permanent red border | Neutral border, navy while typing |
| 6 | Area Leader → Cells | "100% attendance" when one person was marked | "1 came out of 1 person marked" |
| 7 | Help | Large "Open the full Home Cell Office" button | Small line under Sign out: "Need something that isn't here? Open the full office" |
| 8 | Cell Leader → This week | "No meeting on …?" below Check and send, half hidden by the tabs | "Not meeting this week?" link under "Tap any item, in any order", shown while nothing is recorded |
| 9 | Cell Leader → This week | "Add up to 3 photos (optio…" cut off | "Optional · up to 3" |
| 10 | Area Leader review | "Report 1 of 1 · Sunday 6 Dec" over three lines | "1 of 1 · 6 Dec" |

## Files changed since v4.14.5

- `src/components/home-cell/LeaderApp.tsx`
- `src/components/home-cell/leader-app.css`
- `tests/home-cell-browser.mjs`: the no-meeting step now clicks "Not meeting this week?"
- `package.json` and `package-lock.json` (0.24.6), `CLAUDE.md`, `README.md`
- New: `VBC_v4_14_6_LEADER_SCREEN_FIXES.md`

## Verification

7 December 2026, local mock services and PGlite:

- Type check, production build and `npm test` pass.
- Browser suite: 75 of 75 checks pass. The phone screens were checked at 390px in light and dark.
- All database and route suites pass, including the attendance corrections suite.
