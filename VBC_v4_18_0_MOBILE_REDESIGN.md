# VBC Member Care v4.18.0: mobile redesign (approved screens)

Version 0.28.0, built on v4.17.0. It adds no new API, migration, dependency or environment variable, and saving logic is unchanged.

## Approved screens, rebuilt to match the design
All five approved screens now have the design's structure, not just its colours.

1. **Friend · Today's care**
   - Header: round avatar, "Good morning/afternoon/evening" and the Friend's first name, and a round theme button.
   - Title: "Today's care".
   - Four tiles: Due today, Overdue, My people, Recent converts.
   - "Who to contact" with "See all", then short rows (tinted initials, name, reason, Today/Overdue chip). Each row opens the Person screen.
   - The Recent converts tile counts the Friend's own convert-care list (`/api/journey/converts?filter=mine`) and opens `/converts`. It shows 0 for anyone without access.
2. **Friend · Person**
   - Top bar: round back button, "Person", and a round "More options" button.
   - Profile card: 72px avatar, name, a navy role chip, a stage chip and a home cell/joined line. Three buttons: Call, WhatsApp and Log contact (violet).
   - Tabs: Overview, Contacts and CFC.
     - Overview: 2×2 facts and "Recent care" with its timeline.
     - Contacts: full history and contact details.
     - CFC: journey steps.
   - "Came to church" and "We talked in person" moved into More options.
3. **Cell Leader · This week**
   - Header: "Mokola Central · Cell Leader" above "Morning, Grace".
   - A seven-day strip with the meeting day in navy.
   - Violet report card: date and time, "n of N done", a progress bar and a white "Send to Area Leader" button.
   - "Tap any item" with "Past weeks", then rows with a done circle and a tinted icon tile.
4. **Cell Leader · Who came?**
   - Round back button next to "date · cell" and the title.
   - "Everyone came" beside a green/red count.
   - A one-line legend, then one card with a Came/Absent pill switch on each row.
   - Sticky violet Save button.
5. **Coordinator · Overview** (phone and tablet, 900px and narrower)
   - Header: navy avatar, "Home Cell Coordinator" and the greeting.
   - Amber ₦ balance alert.
   - "Overview" with a "This week" pill.
   - Four tiles with small trend lines: Cells met, Reports waiting, People came, New visitors.
   - "New members to place" (first two, with Place or Add address) and "See all (n)".

6. **Area Leader · This week** (approved 8 Dec)
   - Header: area name and greeting.
   - Violet "This week's cell reports" card: "n of N in", progress bar and a white "Review n reports" button.
   - Four tiles: Waiting for you, Approved, Sent back, Not sent.
   - "Your cells" rows: tinted initials, Cell Leader and attendance, a status chip and a round call button.
   - "People to check on".
7. **Area Leader · Area overview**
   - Back button, "Month so far" and a "This month" label.
   - Four tiles: Meetings held, People each meeting, Visitors, Offering.
   - Violet bars per cell.
   - "Needs your attention" cards with a red "Report not sent" chip and a green WhatsApp "Remind" button. The WhatsApp reminders moved here from the home screen.
8. **Area Leader · Check the report**
   - Cell Leader card with "Waiting for you".
   - Came, Absent, Visitors and Photos tiles.
   - Offering, Dues, Expenses and Notes. Visitor names are shown when there are any.
   - Sticky "Send back" (red outline) and violet "Approve".

## Colour decision (8 Dec)
- "Waiting for you" is a task, so it is violet.
- Not sent, Sent back and days-late are flags, so they are church red.
- Dark mode: the Actions "+" is orange-red #F04A2A (white "+" at 3.7:1). Flags are solid church red #D7261E with white text (5.0:1).
- Light mode keeps the violet Actions button. Flags use soft red chips.
- The greeting falls back to the sign-in name when no leader name is recorded.

## Kept on purpose, in the design's style
These are not in the drawings. Removing them would remove working features.
- **Leader:** Expenses, Dues and Photos rows. Church services and Cell money rows (below the main list). "Not meeting this week?". The week picker, which now opens from "Past weeks". The Leader still has the round theme button.
- **Friend Today:** "First contact", "Coming up" and "Celebrate today" sections, below "Who to contact".
- **Coordinator phone:** round notification and theme buttons in the header row. The donut, chart, area-report and weekly-table cards are hidden on phones; they remain on desktop and in Reports.
- **Tap targets:** 48px, where the drawing used 44px. This is the house accessibility rule.

## Also in this release
- Navy and violet colours, Poppins type, white cards and a floating dock across Friend, Leader, CFC, the Follow Through screens and, on phones, the Coordinator.
- Not touched: Church Office Overview, `care-runtime.js`, `care-office.css`, `tokens.css`.

## Verification
- Typecheck and build pass.
- Browser suite: 85/85.
- All 45 test scripts pass.
- No new overflow, tiny-text or short-target findings. Two older inline-link notes remain.
- Tests updated for the new wording and structure: "Today's care", Contacts tab, More options, Past weeks, the greeting heading, "Send to Area Leader" and "hold over ₦20,000".
