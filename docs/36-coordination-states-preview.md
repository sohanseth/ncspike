# 36 · Verified coordination states: preview (assignment 15)

Lovable, 29 Dec 2026. Preview only, v1.0. Built on the state table and made-up households from 14 (`docs/35`).

**Status: prototype screens for review at 21. Nothing here is connected, sent or saved.**

## What was built

- `/preview/today` has a new switch in its simulation bar, **Handoff v1.0**. It is off by default, and with it off the preview is exactly as it was after 07.
- With it on, a second picker chooses the made-up step (16 of them), and a **Handoff** panel appears under the decision card, labelled "v1.0 prototype · simulated, nothing is sent".
- `/today`, the pilot files, the contract, the backend, sign-in and the schema are untouched. `/today` does not import the new files.
- The app never imports Claude's prototype folder (its own isolation test forbids it). The preview keeps its own small model in `src/lib/today/handoff-preview.ts`, and `tests/today/handoff-preview.test.ts` compares that model with the prototype: the 14 states, the allowed ways out, the recipient's fields, the private strings and the forbidden claims.

Open it: `/preview/today?handoff=ready`, or a step directly, for example `/preview/today?handoff=accepted` or `/preview/today?state=changedAgain&handoff=timeChanged`.

## Screen-state checklist

Verified in a browser at 390 px unless a row says otherwise. "14 state" is the request state in `docs/35`.

| # | Step in the picker | 14 state | What the parent is shown | Ways out offered | Checked |
|---|---|---|---|---|---|
| 1 | Switch off | – | No handoff anywhere | – | Yes |
| 2 | Nothing asked yet | none | "Nobody has been asked to collect Maya. You choose who to ask. I never pick or suggest a person." | Ask someone to collect Maya | Yes |
| 3 | Check before sending (sheet) | none | Recipient (chosen by the parent, none preselected, name order), channel, permitted details, sender name, reply-by, the exact message, what is never included, the noon fallback | Send to [name], Don't send | Yes, also by keyboard |
| 4 | Not sent yet | queued | "Not sent yet. Approved at 8:21 am. It hasn't gone to Alex." | Ask someone else, Cancel | Yes |
| 5 | Delivery unknown | sending | "Delivery unknown. Sent at 8:21 am. I can't tell yet whether it reached Alex. Reply by 12 noon." | Ask someone else, Cancel | Yes |
| 6 | Waiting for a reply | waiting | "Asked Alex. Reply by 12 noon. It reached Alex's inbox. I can't tell whether Alex has opened it." | Ask someone else, Cancel | Yes |
| 7 | Unclear reply | unclear | "Alex replied, but not with a clear yes or no", Alex's own words, "I don't guess what a reply means. Alex has been asked to tap Yes or No by 12 noon." | Ask someone else, Cancel | Yes |
| 8 | Said yes | accepted | "Alex said yes. Collection not confirmed. A yes is Alex's word for 3:15 pm. I can't tell whether Maya is picked up." Marked **Signed-in reply** | Cancel (report buttons only once the pickup time has come) | Yes |
| 9 | Said yes, pickup reported by you | accepted + collection | "Alex said yes. You say the pickup happened." Marked **Signed-in reply** and **Your own note** on separate lines | Cancel | Yes |
| 10 | Said no | declined | "Alex said no. Nobody else has been asked." | Ask someone else | Yes |
| 11 | No reply by noon | no_reply | "No reply from Alex by 12 noon. The request has closed. Nobody else has been asked." | Ask someone else | Yes |
| 12 | Late yes, after noon | no_reply + late yes | Same headline, plus "Alex said yes at 12:10 pm, after the request closed. It doesn't count unless you accept it." | Accept Alex's yes, Ask someone else | Yes |
| 13 | Couldn't be sent | not_delivered | "Couldn't reach Alex. The request didn't go through. I don't try again by myself. Nobody else has been asked." | Try again, Ask someone else | Yes |
| 14 | Cancelled by you | cancelled | "Cancelled. Alex hasn't been told." | Tell Alex, Ask someone | Yes |
| 15 | Cancelled, and told | cancelled + notice | "Cancelled. Alex was sent your message." | Ask someone | Yes |
| 16 | New notice after a yes | outdated | Card: "Changed again: 3:30 pm (was 3:15 pm)". Panel: "The time changed after Alex was asked. Alex's yes was for 3:15 pm and no longer counts. The pickup is now 3:30 pm. Nothing has been sent again." | Tell Alex, Ask Alex again for 3:30 pm | Yes |
| 17 | New notice, and told | outdated + notice | As 16, plus "Alex was sent your message." | Ask Alex again for 3:30 pm | Yes |
| 18 | Your own note, no reply | no_reply + the pilot's manual check | Card: "noted by you". Panel: "No reply from Alex by 12 noon", marked **Your own note: … not a reply from Alex** | None: the parent has dealt with it | Yes |
| 19 | You choose "I'll collect Maya" while a request is live | cancelled | "Cancelled: you're collecting Maya. Alex hasn't been told." | Tell Alex | Yes |
| 20 | Ask someone else after a no | replaced + new request | New request shown; beneath it "Your earlier request to Alex was replaced. Alex hasn't been told." | Tell Alex | Yes |
| 21 | Quiet, phone-only and unknown days with the switch on | – | No panel, no names, no prompt to ask anyone. The simulation bar says the switch adds nothing on this day | – | Yes |

Also checked:

| Requirement | Result |
|---|---|
| Recipient view | "What Alex is given" shows only: sender's first name, the exact message, Maya, date, time, "Main gate", reply-by, Yes or No. The school, the club, 4:00 pm, the busy time and the notice are absent. After a request ends the details are gone and only "Sam withdrew this request." remains |
| Parent keeps the source | Source on the card still opens the school's message with the handoff on |
| Today, Week, Activity | Week shows one line under today built from the same status ("Maya's pickup: Alex said yes. Collection not confirmed."). Activity shows the request's steps newest first, each marked You, App, "Alex, signed in" or "Your note" |
| Never implied | No wording says read, seen, free, sorted, done, delivered or collected, in any step, on any tab, for parent or recipient (tested against the prototype's own list) |
| Simulation labels | On the bar, on the panel, on the sheets, on the Week line and the Activity heading |
| Sizes | No sideways scroll at 320, 390, 768 and 1440, and at 200% text at 320 and 390 |
| Focus | Sheet title on opening, back to the opener on closing, and on the new status after a send |
| Reset | Turns the switch off and returns to the default day |
| `/today` | Still renders, with no handoff |
| Tests | `npx vitest run tests/today tests/prototypes`: 403 passed (61 new) |

Not drawn, although the wording exists and is tested: `accepted_not_needed`, `blocked` (four reasons), `revoked`, and a notice that failed or is still sending.

## Differences from 14, on purpose

| 14 | This preview | Why |
|---|---|---|
| A backup "appears only as a suggestion" where a pickup is uncovered | Priya is listed with the others, in name order, described as "listed by you as a backup". Nobody is preselected or recommended | The standing design rule: never suggest a caregiver |
| The adult may edit the words, with a warning about private details | The message can't be reworded | The same rule as the pilot's share message: built from approved fields only. Needs a decision before native work |
| "Sending to Alex" | "Delivery unknown" | The brief asks for delivery unknown as its own state. 14's `sending` is the nearest: sent, outcome not known yet |
| Times as 12:00 | "12 noon", and 12-hour times elsewhere | Matches Today |

## Contract gaps for Claude Code

Requests, not changes. None was worked around by inventing a backend answer.

1. **A shareable place.** Contract today/1 has only `place: "Oakfield Primary, main gate"`, the message's own words, which name the sender. The recipient needs the approved place alone ("Main gate"). Field wanted: an approved place for sharing, separate from the source's words.
2. **The request on the occurrence.** Today, Week and Activity all need the same summary: state, recipient's first name, reply-by, the time it was for, whether it reached the inbox, last reply (answer, time, counted or not, free text), notice state, block reason. A projection on `OccurrenceView` would do.
3. **A lasting "outcome unknown".** 14's `sending` is brief by design. A real channel can accept a message and never say more. Is that a 15th state, or `sending` with a time limit that ends in `not_delivered`?
4. **Activity kinds and who did it.** `ActivityEntry.by` is you, message or app. A signed-in reply needs its own value, kept apart from the parent's note, plus kinds for approved, reached inbox, reply, closed at deadline, outdated, cancelled, notice sent and collection reported.
5. **The people list.** First name, role and the backup flag for the household, for the chooser. And confirmation that it is never ordered by anything but name.
6. **The sender's shown name.** "Sam, your first name" is shown before sending. Which field is it?
7. **Choosing to collect yourself while a request is live.** The preview cancels the request and flags "Alex hasn't been told". 14 has no such rule; `cancel` is allowed from every live state, so it fits, but it needs deciding.
8. **Reporting the pickup.** Offered only from the pickup time onwards. The preview needs the current time against the pickup; 14 doesn't restrict when a report may be made.
9. **The pilot's manual note beside a request.** Both can exist (row 18). They must stay two facts with two sources; nothing should merge "Alex agreed (your note)" into "Alex said yes".
10. **The notice wording.** The preview's two follow-up messages carry no time and no reason. 14 lets the adult write any approved text. Fixed wording or free text?

On 14's six questions, from the screens only: 2 (the preview shows 14's "has already arranged this" wording, not drawn as a step); 3 (strict yes or no reads clearly, and row 7 shows the recovery); 4 (noon as the default is explained before sending and reads well; a chooser is not built). 1, 5 and 6 are not design questions.

## Native parity notes

For the native owner, only if the week-four decision picks verified handoff. Nothing here should reach the pilot build.

1. Keep "Alex said yes" and "Collection not confirmed" together wherever the yes is shown: card, Week line, Activity, notification and any widget. Never a tick alone.
2. Two marks, never one: "Signed-in reply" and "Your own note". They differ by icon and words, not colour.
3. The check-before-sending sheet is one screen, in this order: who, how, details, sender, reply-by, exact message, never included, the noon fallback, Send. Send names the person. No person is preselected.
4. Say the channel in words, including what it is not (a text, an email, WhatsApp).
5. A push notification for the recipient says only "You have a request" (as 14 says). For the parent, a notification about a reply must not say more than the label in the table above.
6. After any send, cancel or accept, move VoiceOver focus to the request's status heading; the button that was pressed has gone.
7. Status changes are announced once, politely, with the label only.
8. "12 noon", not "12:00 pm" or "12:00".
9. On a day with no changed pickup the feature shows nothing: no empty state, no prompt to add people.
10. Dynamic Type: the status panel and the sheet must wrap, not truncate; names and places can be long.
11. The shared sheet shell now hides sideways overflow (`overflow-x-hidden`). At 200% text the Close button's hidden label made every sheet 10–20 px wider than the screen, in `/today` too if it uses the same shell. This is the only change that reaches shared parts.

## Not tested

- A real screen reader, Switch Control or Voice Control; a real iPhone, its keyboard or Dynamic Type; contrast measurements; dark mode; 400% zoom.
- Any real sending, inbox, account, invitation, push notification or database. None exists.
- The wording with parents or caregivers.
- The states listed as not drawn.
- One page warning appeared once during the automated run when the browser moved between two addresses mid-check. It did not appear when that address was opened by itself.

## Simulation note

Every reply, time and person is made up. The picker stands in for the other person and for the clock. Buttons move between made-up steps or say "Preview: nothing saved."

## Handoff

- **Changed:** new `src/lib/today/handoff-preview.ts`, `src/components/today/HandoffPreview.tsx`, `tests/today/handoff-preview.test.ts`, this document. Edited `src/components/today/TodayPreview.tsx` and `src/routes/preview.today.tsx` (the switch, the panel, the Week line, the Activity group), `src/components/today/TodaySheets.tsx` (one class, note 11), `roadmap.md`, `AGENTS.md`.
- **Evidence:** 403 tests pass; browser check of 13 groups of steps at four widths; build clean.
- **Untested:** as listed above.
- **Data shared:** none. Made-up household only; no network request left the page.
- **Rollback:** delete the three new files and this document, and revert the three edited source files to `c98d290`.
- **Next task:** 21, review. Then Claude Code answers the ten contract gaps, only if the week-four decision picks verified handoff.
