# 32 · Today pilot: single adult (assignment 06)

Claude Code, 27 Dec 2026. Made-up data only. The pilot is at `/today`, reached from Your week → Settings → Labs → Today (pilot).

## What it does

- **Reading.** One message the parent pastes or shares is read on the phone: the rules, plus Apple's model where the iPhone has it, with no remote fallback. It is linked to the parent's own weekly things from Your week, or to the made-up example.
- **One occurrence, one revision.** A change goes to one dated occurrence (`series@date`), and Today, Week, Activity and the correction sheet all show the same record.
  - Notice 73 makes Maya's pickup 3:15 pm instead of 4:00 pm, today only; next week stays at 4:00 pm.
- **Changes after something was done.** A message about something already changed, decided or shared waits as a revision. Nothing changes until the parent reviews it. Reviewing it replaces the occurrence in place: the old draft and note go stale, the old choice reopens, and reminders are worked out again.
- **Duplicates.** The same message again does nothing (no second pickup, request or reminder). Another message saying the same thing is noted and ignored.
- **The external message.** It holds only the approved name, the time, the day and the place, for example "Maya needs collecting at 3:15 pm today from the main gate." It never includes the message's words, the calendar or anyone's availability.
  - The parent reviews it on the card and in the preview sheet, then shares it through the system share sheet.
  - Returning records an attempt only ("Passed to your share sheet… Delivery is unknown").
  - Closing the share sheet records nothing and leaves the occurrence unconfirmed.
- **Manual confirmation.** "I've checked" asks what happened. "They said yes" and "They can't" need the name of who answered. It is always shown as the parent's own note, and collection stays unknown. Undo takes back a note or choice, never a share.
- **Corrections.** "Change" corrects the time, date, place or child, for today only or every week. A corrected time or date makes earlier drafts and notes stale and reopens the choice.
- **No helper needed.** "I'll collect Maya" plans the pickup with a local reminder. No invitation or message is required.
- **Reminders.**
  - Decide-by: an hour before.
  - Follow-up: three hours before on the hour, at least 30 minutes after sharing.
  - Notifications show only the approved name and time. Each change replaces the pilot's whole set (prefix `nc.today.`), which cancels obsolete ones; Your week's heads-ups are separate.
- **Calendar.** A busy line only from a granted read made after the message and within 30 minutes. Event titles are never kept.
- **Deletion.** Deleting a message removes everything worked out from it: changes, corrections, drafts, notes, reminders and items to check. The occurrence goes back to its usual time at a higher revision. If a message about it was shared, the app says that copy can't be recalled. "Delete everything in Today" empties the space and its reminders.
- **Spaces.** The phone's own space when nobody is signed in, and one per account while signed in to Labs (the account id is never stored). Signing out closes the account's space and replaces its reminders with the phone's own. Nothing is copied across.
- **Protected storage.** In the app, Today's file is kept in the app's own container with complete file protection and excluded from backups (`TodayDevicePlugin.swift`). In a browser (development only) it uses the page's storage, and a banner says so.

## Files (all Claude Code)

| File | What |
|---|---|
| `src/lib/today/pilot.ts` | State, reading and linking, the action service (intents, idempotency, revision checks), reminders, deletion, spaces |
| `src/lib/today/pilot-views.ts` | Today, Week, Activity and correction views (contract today/1) |
| `src/lib/today/pilot-device.ts` | Vault, reminders and share sheet: the app's plugin, or the browser fallback |
| `src/routes/today.tsx`, `src/components/today-live/LiveSheets.tsx` | The live screen and its sheets |
| `ios/App/App/Plugins/TodayDevicePlugin.swift` (+ `MainViewController.swift`, `project.pbxproj`) | Native vault, reminders and share sheet |
| `tests/today/pilot.test.ts` | 29 acceptance tests |
| `src/lib/today/contract-v1.ts` | `Intent.recipient` added (optional, for the parent's own follow-up reminder) |
| `src/lib/today/offline.ts` | Linking helpers exported. Fix: the proof's reminder ids now start `nc.headsup.`, so the HeadsUp plugin sets them. |

Lovable's `DecisionCard`, `NextUrgentRow`, `AgendaList`, `SourceSheet` and the wording helpers in `preview.ts` are used unchanged.

## UI differences from the preview (no personal data)

1. No scenario picker or Reset. An "Example · made-up data" banner appears only while the example is on. A second line appears in a browser, or in an app build without the vault.
2. An "Add a message" button under the card, opening a new Add a message sheet: paste, the last shared text, or the example.
3. The correction sheet is a live copy that saves. "Who it's for" is a list of saved children. Its inputs follow `input`, `choices` and `required`. "Wrong date" and "Wrong name" move to the field; "Not real" dismisses.
4. No "Edit wording". The message is built from the approved fields only. The preview sheet adds an optional "Who you're sending it to", used only for the follow-up reminder.
5. "I've checked" opens a new note sheet: what happened, and who answered.
6. A "To check" list for things found that aren't weekly things (Add or Skip).
7. No deadlines section: the pilot makes no deadline rows yet.
8. Activity rows have no Source button. The Activity tab adds "Messages you've added" with Delete…, "Delete everything in Today…" and a link to Your week.
9. The Week shows today and the next seven days, with empty days one per line. There is no desktop "Rest of the week" column: one column at every width.
10. When nothing changes, the wording is always the phone-only one ("Nothing you've added changes today"), never "Nothing is connected".
11. With notifications off, one line: "No reminder: Notifications are off for NeuralConnexions".
12. The back link is text ("← Back to …"), not an icon.

## Evidence (on a computer, not an iPhone)

- **Tests.** 29 pilot tests pass, as do all 239 tests in `tests/today`. They cover:
  - ambiguous input
  - cancelled sharing
  - stale data (revision, calendar)
  - duplicate imports
  - private details excluded from the draft, Activity and notifications
  - replacement of the current occurrence
  - deletion, spaces across sign-out, no helper, notifications off, and isolation (the store and views reach no network, storage or plugins)
- **Browser run.** Desktop Chromium at 393×852. The full journey ran with the network off after load: notice, message, share (copied in the browser), note, newer message, review, the same message again, Week, Activity, restart, delete. The only request while offline was the page's own font file.

## On the iPhone (unverified until run)

Build in Xcode with the cable. Then go to Your week → Settings → Labs → Today (pilot) and:

1. Tap Add a message → Try it with made-up data → Example notice → Read it.
2. Tap Prepare message → Share… → type Alex → Open the share sheet. Close it once without sharing, then share to Notes.
3. Tap I've checked → They said yes → Alex.
4. Add the example correction → Review.
5. Allow notifications, and check that the reminders appear at the times shown.
6. Swipe the app away and reopen it: everything should still be there.
7. Activity → Delete… → the reminders go.

To check protection, lock the phone during a save: it should still save, because the app is open. Also confirm the Today folder isn't in an iCloud backup.

## Risks and open points

- The Swift plugin hasn't been compiled: there is no Xcode here.
- The app still loads its screens from the live site (`server.url`). The page that reads the vault is therefore remotely editable, which brief 02 rules out for a real release. Shipping the screens inside the app (proposed as assignment 07) fixes that, and also the cold start offline.
- Today and Your week read the same shared-message inbox: something shared can appear in both.
- Founder decisions:
  - whether the message names the school (the pilot uses the message's own place, "the main gate", per brief 05)
  - the reminder times above
  - whether the Today folder should be in backups (it isn't)

## Rollback

Revert the commit. Or delete:
- `src/routes/today.tsx`, `src/components/today-live/` and `src/lib/today/pilot*.ts`
- `tests/today/pilot.test.ts`
- `ios/App/App/Plugins/TodayDevicePlugin.swift`, its registration line in `MainViewController.swift`, and its 4 lines in `project.pbxproj`
- the Labs link in `src/routes/family.tsx`

Then regenerate the route tree with a build. Saved Today files on a phone are removed with the app, or with Delete everything in Today.
