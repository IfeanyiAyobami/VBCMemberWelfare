# Instructions for Claude Code

1. Read `AGENTS.md` first — this is Next.js 16; check `node_modules/next/dist/docs/` before using framework APIs.
2. Latest: **v4.19.1 Church Office phone design + mobile review fixes** — read `VBC_v4_19_0_OFFICE_PHONE.md` (approved 27 Dec 2026; preserve it; desktop unchanged). Earlier: **v4.17.0 completion release**. Read `VBC_v4_17_0_COMPLETION.md` and `docs/v4.17/REQUIREMENT_MATRIX.md` (decisions D1–D10 recorded; two items still open) first, then `VBC_v4_16_MOBILE_INTEGRATION.md`. The owner approved the new Friend navigation/summary/history for this release; preserve that design going forward. Read `VBC_v4_15_0_LEADER_TOOLS.md`, then `VBC_v4_14_7_ATTENDANCE_PRESERVATION.md`, then `VBC_v4_14_6_LEADER_SCREEN_FIXES.md` and `VBC_v4_14_5_FIXES.md` first, then `VBC_v4_14_4_ACCOUNT_THEME_FIX.md` and `VBC_v4_14_3_ONE_LAYOUT_NEW_DESIGN.md`; `VBC_v4_14_AREA_REPORTS_PHOTOS_COORDINATOR.md` describes area reports, photos and directions; `docs/v4.12/CLAUDE_CODE_BRIEF.md` the leader app. Queued (not built): see `docs/v4.14.4/HOME_CELL_NEXT_ITERATION.md`.
3. Never modify: `src/lib/care-runtime.js`, `src/app/care-office.css` (Church Office Overview), `src/components/FriendDesk.tsx`, `src/components/friend.css` (approved Friend design).
4. No new npm dependencies or environment variables without asking.
5. Users are church volunteers on low-end Android phones: plain words, buttons ≥ 48px, text ≥ 12px (body 17px), one thing per screen, Africa/Lagos time.
6. Before finishing: `npx tsc --noEmit`, the build, and the suites in §5 of the brief must pass.
