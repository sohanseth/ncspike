# 33 · Onboarding and accessibility review of the Today preview (assignment 07)

Lovable, 28 Dec 2026. Web preview and shared design parts only: `/preview/today`, `src/components/today/*`, `src/lib/today/preview.ts`. Made-up data only. No backend, sign-in, storage, schema, native code or publishing was touched. `/today` (commit `2f516cf`) was read as the reference and not edited.

## Before and after

| Area | Before | After |
|---|---|---|
| First use | No first screen. An empty phone showed "Nothing is connected … connect a source". | "See what one message changes today" with three choices: Show the example, Paste a message, and how to share text from another app on the iPhone (words only: the web can't receive a share). "No account or connection is needed." A link to Your week is the typed alternative. |
| Capture offered | None in the preview. | Only what the build supports: paste, share text (instructions), the example. A photo is mentioned only as "in Your week". No email, WhatsApp or calendar capture is offered anywhere. |
| Permission scope | Not stated. | Said where it matters: under the paste box ("I read only what's in this box: not your other messages, photos or contacts"), under the busy line ("From your calendar, read 8:19 am: busy times only, never what the events are"), when there is no calendar ("I haven't got your calendar, so I can't tell whether this overlaps anything"), in the message preview ("You pick the person and the app in the share sheet. I can't see who you choose or whether it's sent"), and on a deadline ("No reminder: notifications are off for this app"). |
| Telling states apart | Quiet, phone-only, stale and disconnected differed mostly by wording and a grey tint. | Each has its own heading, icon and lines: see the table below. Unreadable, nothing found, model unavailable and device offline are new preview-only states. |
| Manual alternative | None. | "Add it yourself in Your week" on the first screen, in Add a message, and on the unreadable and nothing-found results. |
| Focus after a sheet | Returned to the opener; lost to the page when the opener had gone (for example a sheet opened from another sheet). | Returns to the opener; when it has gone, lands on the page's main heading. A sheet that opens another sheet no longer steals focus back. |
| Source correction | Change was only on the card. | Also inside Source ("Something's wrong: change it"), on To check rows and Activity rows (Source). Reached by keyboard alone in the check below. The Change sheet now quotes the message at the top. |
| Correction inputs | Fixed input types, no rules, no errors. | Driven by the contract's `input`, `choices` and `required`. Errors are named per field, linked to the field, and focus moves to the first one. "Wrong date" and "Wrong name" move to that field. "Not real" appears only when it can do something. |
| Disabled action | A real `disabled` button: skipped by the keyboard, so its reason could be missed. | `aria-disabled`, still focusable, reason as its text. |
| Dead or misleading controls | "Edit wording" opened a sheet that said the wording can't be edited. The correction sheet offered scopes even when only one existed. | "Edit wording" is no longer shown (the live build doesn't have it). Share… opens the message first, then "Open the share sheet". A single scope is not shown as a choice. Review rows show only Add, Skip and Source. |
| Text size | Headings and labels in px. | In rem. Long words break instead of widening the page. Time-and-text rows wrap when there is no room. Buttons wrap their text. |
| Follow-ups from doc 31 | Open. | 1. `PREVIEW_EXTRAS` deleted. 2. Today's disclosure uses `view.history`; the Activity tab shows `FIXTURE_05_ACTIVITY_FULL` on the busy day (on other states the full day would contradict the card, so they show the same rows as Today). 3. `review`, `deadlines` and `pageActions` are shown. 4. The correction sheet is driven by `input`, `choices` and `required`. |

### The states, side by side

| State | Contract | Heading | What it says and offers |
|---|---|---|---|
| Quiet day | `quiet` (fresh connected source only) | Nothing has changed today | "Checked 1 source, last at 8:18 am." Tick icon. Add a message. |
| Phone only | `manual` | Nothing you've added changes today. | "I only know about messages you add." Add a message. Never "connect". |
| Stale data | `unknown` | I can't tell whether today has changed | Last message, last check-in, "What's below is the last I knew, not today's news." Agenda labelled Last known. Add a message, Check your sources. |
| No connection | `disconnected` | Your Mac isn't connected (only when a connected source exists) / No messages added yet (phone only) | Phone-only wording never mentions connecting. No agenda claim. |
| Device offline | Not in the contract: the app's native screen | You're offline | Shown as a labelled reference with the native wording. |
| Unreadable input | Preview only | I couldn't read that message | "It was empty, or it wasn't text. Nothing was added or changed." Paste the text instead; Add it yourself in Your week. |
| Nothing found | Preview only | Nothing in that message changes your week | "I looked for a time, a date or a cancellation and found none." Add another message; Add it yourself in Your week. |
| Model unavailable | Preview only | Read with the built-in rules only | A note above the card, which is still fully usable. "Apple's on-device model isn't available right now, so this wasn't double-checked." Compare with the message. |

## Checks actually run

Headless Chromium against the dev server (`/tmp/browser/today-07/check.py`), plus `bunx vitest run tests/today` (254 tests pass: contract 139, offline 20, pilot 29, preview 66).

| Check | Result |
|---|---|
| 320 × 568, 390 × 844, 768 × 1024, 1440 × 900: all 23 scenarios on Today; busy day and long names on Week and Activity | No sideways scrolling |
| Enlarged text (root text at 200%) at 320 and 390, all 23 scenarios | No sideways scrolling after fixes (before: 13 cases overflowed) |
| Long names (a 53-character child name, a 35-letter unbroken word, a 103-character place and a long source name) | Wraps inside the card at every width |
| Two urgent items | Second opens, Back returns, focus lands on the heading; the count is announced |
| Reduced motion | Sheets do not animate. The dark backdrop still fades (opacity only). |
| Open keyboard (visible height cut to 390 × 508 and 320 × 315) | Sheet stays inside the visible area; the focused field, Confirm change and Close are in view |
| Keyboard only | Tab reaches Source; Enter opens it; Tab and Enter reach the correction; Esc closes |
| Focus | Title on open; opener on close; main heading when the opener has gone |
| First use | Example, paste and share instructions shown; the example leads to the card |
| Network | No request left the app |
| `/today` | Still renders with the shared card, rows and source sheet |

## Not tested

- A real screen reader (VoiceOver, TalkBack, NVDA). Names, roles, live regions and focus order were checked in the accessibility tree only.
- A real iPhone, and a real on-screen keyboard: the keyboard was simulated by shortening the window. iOS Dynamic Type was not tested; text was enlarged through the page's root size.
- Switch Control, Voice Control and other assistive technology.
- Measured colour contrast, dark mode, and high-contrast settings.
- Browser zoom to 400%.
- The typed route into Your week from the preview was not followed.

## Simulation, not working features

Everything in `/preview/today` is a simulation. Only the made-up example can be "read". The unreadable, nothing-found, model-unavailable and offline screens are picked from the scenario list, not produced by reading anything. No model, rule engine, calendar, share sheet or notification is called.

## Fields needed from Claude Code

For the preview-only states to become real, contract `today/1` would need:

| Need | Suggested shape | Used for |
|---|---|---|
| Result of the last read | `TodayView.lastRead: { at, outcome: "added" \| "duplicate" \| "nothing" \| "unreadable", unreadableReason: "empty" \| "not_text" \| "too_long" \| null, sourceId \| null }` | Unreadable and nothing-found results that stay on the page, instead of a toast |
| How it was read | `lastRead.reader: "rules" \| "rules_and_model"` and `lastRead.model: "used" \| "unavailable" \| "not_on_this_device"` | The non-blocking "built-in rules only" note |
| First use | `TodayView.firstUse: boolean` (nothing ever added and the example is off), or a `"first_use"` day state | The first screen |
| Example | `PageAction: "try_example"` | Show the example |
| Permission requests | `PageAction: "allow_calendar" \| "allow_notifications"`, offered only when asking is possible | A control where the scope is explained. Today the preview shows words only, because nothing can ask. |
| Review rows | Decide whether `edit_before_adding` and `wrong` are supported. A row with an uncertain date can currently only be skipped. | To check |
| `edit_draft` | Remove from `FIXTURE_05.draftPrepared.actions`, or build it. The preview hides it. | Draft |
| Device offline | Nothing in the contract: stays the native screen. | Reference only |

## Parity list for `/today` (Claude Code makes these)

Shared parts already changed here reach `/today` without work: the card's rem sizes and wrapping, the calendar scope lines, the focusable disabled action, hidden `edit_draft`, the wrapping agenda rows, the Source sheet's "How it arrived" row and focus fallback, and `noticeFor`'s new no-connection wording.

| Change in the preview | Add a message | Change | Share | I've checked | Page |
|---|---|---|---|---|---|
| Focus goes back to the opener, or the main heading when it has gone. Use `SheetShell` from `TodaySheets.tsx` in place of the local `Shell`. | Yes | Yes | Yes | Yes | |
| Results stay on the page or in the sheet as a `role="status"` message, not a toast ("Nothing in it changes your week", duplicate). | Yes | | Yes (share result) | | |
| Empty text: keep "Read it" enabled, say "Paste or type a message first." and focus the box, rather than a disabled button with no reason. | Yes | | | Yes (Save my note) | |
| Scope line under the box: "I read only what's in this box: not your other messages, photos or contacts." | Yes | | | | |
| "Other ways to add one": share instructions, the photo route in Your week, "Add it yourself in Your week". | Yes | | | | |
| Model unavailable: a non-blocking note, never an error. | Yes (after reading) | | | | Yes |
| Quote the message at the top of the sheet. | | Yes | | | |
| Per-field errors linked with `aria-describedby` and `aria-invalid`; focus the first one. Use `correctionProblem`. | | Yes | | | |
| "(optional)" on fields that aren't required; no native validation bubbles (`noValidate`). | | Yes | | | |
| "Wrong date" / "Wrong name" buttons named "…: go to that detail". | | Yes | | | |
| Share scope line: "I can't see who you choose or whether it's sent." | | | Yes | | |
| Pass `onCorrect` to `SourceSheet` so a correction is reachable from the source. | | | | | Yes |
| First-use screen when nothing has been added and the example is off. | | | | | Yes |
| Source button on To check rows and Activity rows. | | | | | Yes |
| Header source line opens a Sources sheet (`SourcesSheet`). | | | | | Yes |
| Move focus to the heading after an action changes the card; announce the new headline (`aria-live`). | | | | | Yes |
| Skip link, and `tabIndex={-1}` on `main`. | | | | | Yes |
| Deadlines ("Coming up") with reminder status, when rows exist. | | | | | Yes |

## Small changes for the native owner

1. The root page sets `maximum-scale=1, user-scalable=no`, which blocks pinch zoom in the app's web view. Allow zoom, or confirm Dynamic Type is honoured instead.
2. Keep the keyboard resizing the web view (Capacitor Keyboard `resize: "native"` or `"body"`). The sheets rely on the visible height shrinking; with `"none"` the Confirm button would sit under the keyboard.
3. The offline screen uses the meadow and lime colours; Today uses warm white and indigo. Decide which it should match.
4. The offline screen's Try again should be reachable and named for VoiceOver, and the screen should announce itself when it appears.
5. Map iOS Dynamic Type to the page's root text size, so the rem sizes used here follow the phone's setting.
6. After the share sheet closes, return VoiceOver focus to the card heading.
7. Honour Reduce Motion for the native share and sheet transitions; in the web layer the backdrop fade is the only remaining animation.

## Handoff

- **Changed files:** `src/components/today/DecisionCard.tsx`, `TodaySheets.tsx`, `TodayPreview.tsx`, `src/lib/today/preview.ts`, `tests/today/preview.test.ts`, this document, `roadmap.md`, `AGENTS.md`. Exports used by `/today` are unchanged; new ones are additive (`SheetShell`, `SourcesSheet`, `AddMessageSheet`, `ManualAlternative`, `correctionProblem`, `sheetInput`, `headline`, `shownActions`, `calendarScopeLine`).
- **Behaviour that reaches `/today` through shared parts:** listed at the top of the parity list. `noticeFor` for a disconnected phone-only day now reads "No messages added yet".
- **Evidence:** the checks table above; screenshots in `/tmp/browser/today-07/screenshots/` (not kept in the repo).
- **Untested:** see "Not tested".
- **Data shared:** none. No personal data, credentials, sends or publishing.
- **Rollback:** revert this commit. `/today` keeps working with the previous shared parts.
- **Next task:** 08, Claude Code: apply the parity list to `/today`, answer the field requests, and remove `edit_draft` from the fixture.
