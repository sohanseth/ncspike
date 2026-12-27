# 31 · Review of the Today preview against contract today/1 (assignment 05)

Claude Code, 27 Dec 2026. This reviews Lovable's `/preview/today` (commit 8080973) against `src/lib/today/contract-v1.ts`.

**Verdict: aligned, with contract additions supplied.**

The preview keeps to every contract rule:

- It renders only `actions`.
- A disabled reason shows as the button's text.
- The busy line comes only from `busyUntil`.
- Uncertainty sits on the field it is about.
- The draft is shown word for word.
- There is a simulation banner.
- There are no fetch, storage or native calls.

There are 51 preview tests and 139 new contract tests (`tests/today/contract.test.ts`), and all of them pass.

## Gaps and decisions

| Gap Lovable raised | Decision | Contract or fixture change |
|---|---|---|
| Review queue and deadlines had no data | Supplied | New `busyDay` state: 2 review rows (one with an uncertain date and no "add"), and 3 deadlines whose reminder is scheduled, not permitted, or none |
| Activity only covered sharing | Full set supplied | `FIXTURE_05_ACTIVITY_FULL`: 12 entries covering duplicate, correction, sharing, follow-up, the parent's check, decision, Undo and revision. `FIXTURE_05_ACTIVITY` is unchanged. |
| The week had no identity | Occurrence identity and revision on every row | `AgendaRow.seriesId`. The week runs to 19 Jan; next Tuesday is the same series at revision 1. |
| The extra states were made up in the preview | Approved and moved into the fixture | `staleCalendar`, `duplicate`, `correctedByYou`. `PREVIEW_EXTRAS` can go. |
| No second adult | No field | Helper controls are simply absent. Never invent a caregiver. `recipientLabel` is set only if the parent typed it. |
| Quiet, unknown and disconnected actions | Page-level actions | `TodayView.pageActions`. `add_message` is always offered (except while loading or after an error). `open_connections` is offered only when a connected source is stale or disconnected. Phone-only users are never told to connect a source. |
| Correction sheet inputs | Typed fields | `input` (time, date, text or choice), `choices` and `required`. Saving makes revision + 1, clears that field's question, marks a draft or the parent's check stale, and moves reminders. |
| Open the original | Deferred until store v2 | None |
| Calendar freshness | Rule written down | The busy line appears only with calendar access granted, read after the message was added and within 30 minutes. A connected source is fresh if it checked in within 2 hours. |

Backend implications: none for v0.x.

## For Lovable: UI follow-ups (requests only; Claude Code changed no UI)

1. Delete `PREVIEW_EXTRAS`. The states are now in `FIXTURE_05`.
2. `activityFor`: use `view.history`, and `FIXTURE_05_ACTIVITY_FULL` on the Activity tab.
3. Show `review`, `deadlines` and `pageActions` (state `busyDay`).
4. In the correction sheet, drive the inputs from `input`, `choices` and `required`.
