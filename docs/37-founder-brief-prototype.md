# 37 · Founder brief: development prototype (assignment 16)

Claude Code, 29 Dec 2026.

**Status: prototype measured on made-up data. Not in the app. Release v1.1, after the pilot decision.**

## Decision

**The smallest viable runtime is a direct routine inside the app:**
- rules only;
- on the device;
- no network;
- no agent framework.

On one invented founder's packet:
- it found 10 of 12 priorities on four held-out days;
- it flagged every unsettled item, with nothing extra;
- it never leaked a household word;
- it ran in a fraction of a millisecond.

The alternatives:
- **Local model:** not measured. This workspace can't download models, and the target model is Apple's, on the iPhone. A protocol is below. Consider a model only if it fixes the misses rules make, with no loss of privacy.
- **Agent runtime (OpenClaw, Hermes, IronClaw):** not justified. A direct routine already meets the bar, and none was tested, so the brief allows a protocol only. Under Briefs/02, a framework must also survive being removed.

## Scope (the blend chosen on 29 Dec)

- **Built:** `prototypes/founder-brief/`, with tests in `tests/prototypes/founder-brief/`. It holds:
  - the routine record and its checks;
  - the rules brief;
  - a runner with a time limit and run records;
  - an invented packet with an answer key;
  - the measurement code.
- **Not built:**
  - a screen;
  - a first-open hook in the app;
  - calendar or notes access;
  - any model or agent runtime;
  - anything for Lovable.
- **Order kept:** security, then B3–B5, then this. The pilot is unaffected.
- **Rollback:** delete the two folders and this doc. A test checks that nothing in `src/` refers to them.

## The local routine record

| Field | Value in the prototype |
|---|---|
| Owner | the adult who turned it on (`jo`) |
| Purpose | "A short brief on weekday mornings from the work notes and calendar you chose" |
| Approved sources | business sources the adult chose: `Work notes`, `Work calendar`. A household source is refused when the routine is created. |
| Trigger | first open on a weekday (Mon–Fri) between 06:00 and 12:00, once a day |
| Network policy | none. The module has no network code; a test spies on `fetch` and finds no call |
| Allowed output | 3 priorities, each with dated evidence from approved items; items that aren't settled; draft next actions, never sent |
| Runtime limit | 2 seconds. Over the limit, nothing is shown and the run record says so |
| Window | notes from the last 7 days; calendar for today and the next 3 days |
| Review point | day 14 (the adult is asked whether to keep it) |
| Expiry | day 28: it stops by itself. Four weeks from Mon 11 Jan ends on Sun 7 Feb. |
| Pause | stops runs; resume starts them again |
| Revoke | stops it and deletes every brief, run record and grant |
| Run record | counts and timings only, never words |

**Checked before every run:**
- revoked;
- paused;
- expired;
- weekday;
- time window;
- already shown today;
- each approved source's grant, read fresh.

A source counts only if it is approved, business and granted at that moment. A withdrawn grant drops its source at the very next run.

## Household evidence stays out, though the same adult owns it

- **Household sources** are refused when the routine is created. At run time they are counted, never read.
- **Work items that name a family member** are left out and only counted. The adult's own list of children's and partner's names is used for this check, and only on the device. Two examples in the packet:
  - a work note about leaving early for a child's assembly;
  - a work-calendar entry for a child's match.
- **A business folder that wasn't granted** stays out however urgent it sounds. The ideas folder says "Urgent" and never appears.
- **Tested on every one of the 10 days:** no household word appears anywhere in the brief. The words checked are the children's and partner's names, dentist, assembly, pickup, school runs, football, and the caregiver's name.

## What a brief looks like (Tue 12 Jan, made-up data)

1. **Marlow Foods check-in at 14:00 today** (today, something to prepare)
   - Tue 12 Jan, calendar: "Marlow Foods check-in. Bring the export fix status."
   - Tue 12 Jan, note: "Marlow export: fix shipped to staging. Need their ops lead to confirm before Fri."
   - Thu 7 Jan, note: "Marlow Foods pilot: … the export is broken since the last release. Urgent, they demo to their board on Fri 15 Jan."
2. **Northlight: Dana wants the updated deck with Q4 numbers by Thu 14 Jan.** (Thu 14 Jan, a deadline)
   - Wed 6 Jan, note; Thu 14 Jan, calendar: "Northlight call. Send deck before the call."
3. **I said I'd send Ruth the receipts for the VAT return.** (Wed 20 Jan, a deadline, you said you'd do it)

**Not settled:**
- the interview loop ("TBC");
- the pricing test ("maybe … ?");
- the investor call ("tentative, Hold").

**Drafts, never sent:**
- "Prepare for Marlow Foods check-in (14:00): Bring the export fix status."
- "Set aside time for: Northlight …"
- "Draft a note to Ruth about: …"

## Measurements

All in this workspace on 29 Dec 2026: a 2-core Xeon at 2.1 GHz, not a phone.

| Measure | Result |
|---|---|
| Priorities, tuning days (11–18 Jan) | 18 of 18, after one rule change. The change was made on these days: someone asking Jo for something ("Dana wants…") counts as an obligation. Before it: 16 of 18. |
| Priorities, held-out days (19–22 Jan) | **10 of 12.** These were labelled before the rules existed and run once, with the rules frozen. |
| Correction rate (slots Jo would fix) | tuning 0 of 18; **held-out 2 of 12 (17%)** |
| Unsettled items found | 20 of 20 (16 tuning, 4 held-out), none extra |
| Evidence | every item dated and from a granted business source, on all 10 days |
| Household leaks | 0 on all 10 days |
| Network | none: no network code, and the `fetch` spy was never called |
| Logs | none: the console spies were never called; run records hold counts only |
| Memory | no measurable heap growth over 500 runs |
| Time per run | median 0.1 ms, 95th percentile 0.23 ms, maximum 11.2 ms (the first run) |
| Fallback | the rules are the fallback. No model is involved, so there is nothing to fall back from. |

**The two held-out misses:**
- **Wed 20 Jan:** yesterday's investor memo stayed on the list after its meeting had passed. The renewal decision for the next day dropped off.
- **Thu 21 Jan:** the renewal call that afternoon, a decision ("10% or 15%, not sure"), ranked below two overdue chases.

The pattern: rules keep overdue items too long and underrate same-day decisions. Fixing that is a rule change to test on new held-out days. It must not be judged on these four, which are no longer unseen.

**What these numbers don't show:**
- One invented founder and one packet of 32 items.
- Claude wrote the rules and the answer key, so this proves the plumbing and the privacy rules, not usefulness. Usefulness needs real founders and their own judgement, in a later pilot.
- Brief titles are the notes' first sentences, and the draft actions are plain.

## Protocol: rules against a local model (not run)

- **Where:** Apple's on-device model on an iPhone 15 Pro or newer, through a plugin like the reader's. Or a local model on the Mac. Never a cloud model.
- **Input:**
  - the model gets only the items the rules already admitted, after every exclusion;
  - the instructions carry no item text;
  - the routine record doesn't change.
- **Output:**
  - the model may rerank and reword only;
  - every priority must cite item ids from the input, and code rejects any that don't;
  - evidence and dates come from the items, never from the model.
- **Fallback:**
  - no model, a refusal, invalid output or going over the time limit all give the rules brief;
  - the brief says which one was used;
  - it never falls back to a server.
- **Data:** a fresh held-out packet, written and labelled before either is run, with at least 10 weekdays. Keep the current packet as a regression check.
- **Measure:**
  - priorities found;
  - correction rate;
  - unsettled items;
  - evidence validity;
  - household leaks;
  - time (first and later runs);
  - memory;
  - battery over a week;
  - any network traffic (App Privacy Report);
  - logs.
- **Decide:** adopt the model only if the held-out correction rate improves by at least a third, with:
  - zero leaks;
  - zero invalid evidence;
  - each run under the time limit;
  - a fallback that is proven.

  Otherwise keep the rules.

## Protocol: one isolated agent runtime (not run, and not recommended now)

Run this only if the model protocol shows a gain that a direct routine can't capture.

- **Candidate:** one of OpenClaw, Hermes or IronClaw, on the same curated packet.
- **Isolation:**
  - a throwaway virtual machine or container;
  - no real tokens;
  - only a read-only copy of the packet;
  - no shell tool;
  - no browser session;
  - no automatic plugin installs;
  - no child agents;
  - network denied except to a local model endpoint, with the firewall log kept.
- **Measure:**
  - the same numbers as the model protocol;
  - what the runtime writes to disk and logs, inspected for item text;
  - every network attempt;
  - memory and disk use;
  - behaviour when the runtime is missing (the direct routine must still work);
  - the effort to remove it.
- **Decide:** a framework only if it beats the direct routine on held-out corrections with equal privacy and survives removal.

## Opt-in proposal (plain language, for Lovable to word)

> **Morning brief (work only)**
> On weekday mornings, the first time you open the app before noon, you'll see three things that look most pressing from the work notes and work calendar you choose, with the notes and meetings each one comes from. It also lists what isn't settled yet and suggests next steps as drafts.
>
> - It reads only the sources you pick here. Family notes and calendars are never read, and work items that mention your children are left out.
> - It works on this phone. Nothing is sent anywhere, and it never sends a message or email for you.
> - It keeps the briefs and simple counts on this phone. You can pause it, or turn it off and delete everything it made.
> - It stops by itself after four weeks. We'll ask after two weeks whether it's useful.
>
> [Choose work sources] [Turn on for four weeks] [Not now]

## Four-week routine

| Week | What happens | What's counted on the phone |
|---|---|---|
| 1 | Turned on with the chosen sources; briefs on weekday mornings | briefs shown, priorities marked wrong, drafts used |
| 2 | Same; the review question on day 14: keep it, change sources, or stop | the same, and the answer |
| 3–4 | Only if kept | the same |
| End | Stops by itself on day 28; offers to delete or keep the briefs | — |

## Open questions

1. Where would work notes come from on an iPhone? Apple Notes has no API, so the options are files the adult chooses, or notes shared into the app.
2. Should the names used to exclude family items be the same list as Your week's children?
3. Should the brief appear on the first open, or only with a notification the adult opts into?
4. Should a later rule drop overdue items once their meeting or deadline has passed? Test it on fresh held-out days.
