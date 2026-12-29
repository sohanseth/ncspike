# 35 · Verified caregiver replies: development prototype (assignment 14)

Claude Code, 29 Dec 2026.

**Status: prototype validated, pending backend integration and verification.**

## Decision and scope

Assignment 14 asked for an end-to-end coordination flow. That conflicted with 09 (verified handoff waits for the week-four decision) and 10 (no connected feature yet). The founder chose a blend on 29 Dec, and this is it:

- **Built:**
  - a local-only TypeScript module in `prototypes/verified-replies/`, with tests in `tests/prototypes/verified-replies/`;
  - an in-memory service with atomic version checks;
  - one simulated delivery channel;
  - two invented households.
- **Not built:**
  - no Supabase tables, policies or functions;
  - no real channel;
  - no change to the pilot, `/today` or any screen.
- **Deferred:** all database work waits for two things: the week-four decision, and resolving the two Supabase projects (10).
- **Rollback:** delete the two folders and this doc. Nothing else refers to them, and a test enforces that.

## Roles

The two made-up households, in `fixtures.ts`:

| | Household 1 (Maya) | Household 2 (Leo) |
|---|---|---|
| Sam | guardian | caregiver |
| Jordan | guardian | – |
| Alex | caregiver | guardian |
| Priya | caregiver, backup | – |
| Robin | – | guardian |

What each role may do:

| Action | Guardian | Named recipient | Other member | Signed out |
|---|---|---|---|---|
| Ask someone (approve a request) | Yes, in their household | – | No | No |
| Cancel, reassign, retry, count a yes | Only as the requester or the responsible adult. Any guardian may when the responsible adult has gone. | – | No | No |
| Report a time change, name the responsible adult, remove a member | Yes | – | No | No |
| Read a request's words and replies | Only as the requester or the responsible adult | Their own payload only | No | No |
| See whether a pickup is covered | Yes | – | No | No |
| Answer | – | Yes, while their membership is active | No | No |
| Report collection | Yes | Only if they covered it | No | No |

Two rules hold throughout:

- **Backups:** a backup is listed for the adult's own use. Nothing ever creates a request by itself, so a backup is never contacted automatically. Where a pickup is uncovered, the backup appears only as a suggestion.
- **Authority:** the actor always comes from the signed-in session. Their membership is reread inside the same atomic step as the change.

## What each request is bound to

Each request is bound to:

- the requester (an active guardian);
- one named recipient;
- the occurrence and its revision;
- the approved text and details, copied once and never edited;
- a reply deadline, which must fall before the pickup;
- an opaque reply token.

Approving different words, or approving for another person, makes a new request.

The occurrence has one coordination record, the single authoritative version, which holds:

- the current revision;
- the responsible adult;
- coverage;
- collection.

Every change to a request also writes this record. Changes for one occurrence are therefore serialised by its version. A clash reruns the whole step from fresh reads. Every operation carries an action id, and the same actor and id always return the first result.

**Coverage and collection are separate:**
- **Coverage:** someone said yes to the current revision.
- **Collection:** what a guardian, or the person who covered it, reported afterwards, with their name. A yes never sets collection.

## State transition table

There are 14 states.

- **Ended:** `cancelled`, `replaced`, `outdated` and `revoked`. Ended states have no way out.
- **Cancel or reassign:** every other state can be cancelled (→ `cancelled`) or reassigned (→ `replaced`). Reassigning creates the new request in the same step.

The table is generated from `machine.ts`, which has 64 rules. Anything not listed is refused.

| From | Event → to |
|---|---|
| queued | claim → sending; claim_blocked → blocked; deadline → blocked; occurrence_changed → outdated; recipient_revoked → blocked |
| sending | delivered → waiting; delivery_failed → not_delivered; yes → accepted; yes_when_covered → accepted_not_needed; no → declined; unclear → unclear; occurrence_changed → outdated; recipient_revoked → revoked |
| waiting | yes → accepted; yes_when_covered → accepted_not_needed; no → declined; unclear → unclear; deadline → no_reply; occurrence_changed → outdated; recipient_revoked → revoked |
| unclear | yes → accepted; yes_when_covered → accepted_not_needed; no → declined; unclear → unclear; deadline → no_reply; occurrence_changed → outdated; recipient_revoked → revoked |
| not_delivered | retry → queued; occurrence_changed → outdated; recipient_revoked → blocked |
| accepted | no → declined; occurrence_changed → outdated; recipient_revoked → revoked |
| accepted_not_needed | count_yes → accepted; occurrence_changed → outdated; recipient_revoked → revoked |
| declined | yes → accepted (before the deadline); count_yes → accepted; yes_when_covered → accepted_not_needed; occurrence_changed → outdated; recipient_revoked → revoked |
| no_reply | count_yes → accepted; occurrence_changed → outdated; recipient_revoked → revoked |
| blocked | cancel or reassign only |

How the events are guarded:

- **`claim`** happens in the same step as rechecking authority. The step checks:
  - the requester is still a guardian;
  - the recipient is still active;
  - the deadline hasn't passed;
  - the revision is current;
  - nobody covers the pickup yet.

  The channel is called only after that step commits. Nothing else reaches `sending`.
- **`yes`** counts only when all of these hold:
  - it comes from the named, signed-in recipient;
  - it is for the current revision;
  - it arrives before the deadline;
  - the request is open.

  The deadline is enforced on the reply itself, so it holds even if expiry hasn't run.
- **`yes_when_covered`** applies when someone else already covers the pickup. The second person's yes is kept and the pickup is not taken from the first.
- **`unclear`** covers any free text that isn't plainly yes or no. For example, "No problem!", "yes but I'll be late" and 👍 are all unclear. No model reads replies.
- **`count_yes`** is the only way a yes that didn't count automatically can count. It needs all of these:
  - an adult does it;
  - the recipient's latest reply is still yes;
  - nobody covers the current revision;
  - it is before the pickup.

  It applies to a late yes after `no_reply`, to a later yes after `declined`, and to a yes after someone else's (`accepted_not_needed`).
- **A late reply** never changes anything: after the deadline, after a reassignment, after a time change, or after removal. It is kept with `effect: "not_counted"`.

## Allowed recipient payload

These are the only fields Alex can receive. They are built field by field from the approval (`payload.ts`).

| Field | Example |
|---|---|
| kind | `pickup_request` |
| token | opaque; names this request and revision only |
| from | `Sam` (the requester's first name) |
| text | `Hi Alex, could you collect Maya from the main gate at 3:15 pm today?` (exactly as approved) |
| child | `Maya` |
| date, time, place | `2027-01-12`, `15:15`, `Main gate` |
| replyBy | `2027-01-12T12:00:00Z` |
| replies | `yes`, `no` |

**A notice** (for example, telling Alex a request was cancelled) carries only `kind: update`, `token`, `from` and the approved `text`.

**Never in a payload, and never stored by the service:**
- the original email, any of its sentences, its sender or its id;
- the event's own title ("Drama club");
- the old time;
- the private appointment, its title and its times, in both clock forms;
- the phone's own occurrence id. It can contain names, so the phone sends a random coordination id instead.
- other members' names and household ids.

The phone warns if the adult's own words name the appointment or quote the message. They can still choose to send them.

**Once a request ends,** Alex's inbox keeps only "Sam withdrew this request.", with no details.

## Statuses the UI may show

These are the facts each label may claim. Lovable owns the final wording.

| State | Label (adult) | Second line | Needs the responsible adult |
|---|---|---|---|
| queued | Not sent yet | – | No |
| sending | Sending to Alex | – | No |
| waiting | Asked Alex | Reply by 12:00 | No |
| unclear | Alex replied, but not with a clear yes or no | Reply by 12:00, and their words | Yes |
| not_delivered | Couldn't reach Alex | Nobody else has been asked | Yes |
| accepted | Alex said yes | Collection not confirmed, *or* Sam says the pickup happened | No |
| accepted_not_needed | Alex said yes after someone else | Alex doesn't know they aren't needed | Yes |
| declined | Alex said no | Nobody else has been asked, *or* Alex said yes after 12:00 | Yes |
| no_reply | No reply from Alex by 12:00 | Nobody else has been asked, *or* Alex said yes after 12:00 | Yes |
| blocked | Not sent | Alex can no longer be asked / It wasn't sent before 12:00 / Someone had already said yes | Yes, except "already said yes" |
| cancelled, replaced | Cancelled / Replaced by a new request | Alex hasn't been told / Sending your message to Alex / Alex was sent your message / Couldn't send your message to Alex | While Alex hasn't been told, or the message failed |
| outdated | The time changed after Alex was asked | Alex's reply no longer counts | Yes |
| revoked | Alex can no longer be asked | Their reply no longer counts | Yes |

**What the recipient sees:**
- "Sam asked you · reply by 12:00"
- "You said yes. Sam can see it." / "You said no. Sam can see it."
- "Sam can see your message. Tap Yes or No to answer."
- "You said yes, but Sam has already arranged this."
- "This request closed at 12:00…"
- "Sam withdrew this request."

**The screen items for the responsible adult** are `uncovered` (with backups as suggestions only), `unclear_reply`, `tell_recipient`, `late_yes` and `no_responsible_adult`.

**Never shown, and tested against every state:**
- read or seen;
- available or free;
- sorted or done;
- delivered;
- collected.

## Evidence

All of it uses made-up data, in memory, on 29 Dec 2026.

- **Tests:** `npx vitest run tests/prototypes` gives 84 passed in 5 files:
  - `scenarios.test.ts` (S01–S12 plus the responsible adult)
  - `privacy.test.ts`
  - `concurrency.test.ts`
  - `machine.test.ts`
  - `isolation.test.ts`
- **Repeated races:** races run 15–20 times each with fresh state. The concurrent-acceptance test also checks that the version check really fired (`conflicts > 0`).
- **Type check and lint:** `tsc -p prototypes/verified-replies` and eslint are clean.
- **Breaking it on purpose:** each of these changes made at least one test fail.
  - no version check
  - no recheck of the requester or the recipient at delivery
  - revision ignored on a reply
  - deadline ignored on a reply
  - no idempotency
  - coverage kept after a cancel
  - the private appointment in the draft
  - the approval copied into the payload
  - any member allowed to answer
  - a second yes taking coverage
  - a failed delivery requeued automatically
  - the phone's named occurrence id sent to the service

  Two of these first went unnoticed, and the tests were added because of that: the deadline and the revision on a reply.

| Scenario | Shown by |
|---|---|
| S01 Cancellation | before sending: nothing sent. After sending: Alex's yes doesn't count and Sam sees "Alex hasn't been told". After a yes, with a notice: coverage released, exact words sent. A failed notice stays flagged and can be sent again |
| S02 Double tap | Send twice at once gives one request and one message. A second device gets `already_asked`. Yes twice gives one acceptance and a repeat. Cancel twice gives the same result |
| S03 Failed delivery | not reached; no automatic retry; nobody else asked; a retry rechecks authority; no retry after the deadline |
| S04 Acceptance | coverage only from the named, signed-in recipient for revision 2; collection stays unknown until reported |
| S05 Decline | uncovered for Sam; backup only suggested; a no then a yes before noon counts; after noon, Sam must count it |
| S06 Silence at noon | `no_reply` at 12:00, not 11:59; a 12:10 yes is kept, not counted, and Sam can count it |
| S07 Ambiguous response | `unclear`, with the words shown to Sam; a later button yes counts |
| S08 Late acceptance after reassignment | Alex's yes after Sam asked Jordan never overwrites Jordan's |
| S09 Change of pickup time | an accepted 3:15 pm request becomes outdated at 3:30 pm; nothing resent; the old revision is refused; the new request carries 15:30 |
| S10 Concurrent acceptances | exactly one covers it, 20 runs out of 20; the other is kept, and Sam can count it if the first withdraws |
| S11 Revoked caregiver | not sent; rechecked at delivery even if the request wasn't updated; after a yes: coverage released, no replies, empty inbox |
| S12 Offline conflicting updates | Sam's stale reassignment to Priya is refused, and replaying it changes nothing; the first of two stale changes wins |

## Assumptions

- **Authenticated replies need accounts.**
  - The one channel is an in-app inbox where Alex is signed in.
  - "Only authenticated Alex responding to the current revision" (Briefs/05) needs an account for every caregiver, plus an invitation flow. Neither exists yet.
  - A link sent by SMS or email proves only that someone holds the link, so it can't produce a verified acceptance.
- **The phone owns the occurrence.** The service knows only a random coordination id, the revision, the pickup time and the approved details. The phone reports a time change.
- **Deadline and responsibility.** The reply deadline defaults to the manual follow-up time (noon) and must fall before the pickup. The responsible adult defaults to whoever first asked for that occurrence.
- **Other guardians see coverage** (who said yes), but not the request's words or the replies. This is a role-matrix choice to confirm.
- **Only the exact text is sent.** The adult approves it. Approved shared details can still be personal data (Briefs/03).
- **Time zone.** All times are Europe/London; January is UTC.

## Limitations

- **Memory only.**
  - Commits are atomic because JavaScript runs one step at a time.
  - Postgres isolation, row locks and retries must be tested separately on a real database.
- **Channel outcomes.**
  - The simulated channel has two outcomes: delivered (reached the inbox) and failed.
  - Real providers add "accepted, outcome unknown", late receipts and duplicates.
- **A short window at delivery.** A removal committed after the claim, but before the provider accepts the message, can't stop that one message. The window is small, but it exists.
- **Expiry needs a job.** Expiry runs only when `expireDue` is called; in a real service that is a scheduled job. Replies enforce the deadline themselves either way.
- **Not built:** invitations, accounts, membership creation, retention and deletion jobs, an audit log, rate limits, abuse handling and push notifications.
- **Token lookup** is a scan. A real table needs a unique index.
- **Several devices per adult** must each make unique action ids.
- **Not tested here:** devices, the network and screens.

## Moving to Supabase (later, after the week-four decision)

**Prerequisites:**
1. The week-four rule picks C, or the founder brings v1.0 forward.
2. The two-project question from 10 is resolved.
3. A dedicated development project exists in the founder's organisation (Briefs/03 §1).
4. Caregiver accounts and invitations are designed.
5. The channel is chosen. If it uses push, the notification says only "You have a request"; the details stay in the app.

**Proposed schema, for review, not to provision:**

| Table | Holds | Client access |
|---|---|---|
| memberships (or a future spaces table) | household, person (`auth.uid()`), role, status, backup, first name, version | through functions only |
| coordination_occurrences | random id, household, revision, starts_at, responsible adult, coverage, collection, version | through functions only |
| pickup_requests | the fields of `PickupRequest`, version; unique reply token | through functions only |
| request_replies | append-only; unique (request, message id) | through functions only |
| delivery_attempts | unique delivery key | none |
| coordination_actions | primary key (actor, action id), result, created_at | none |

**Rules:**
- **No direct client writes** to any of these tables.
- **Reads go through functions that return projections.**
  - Alex's inbox function returns only the payload fields.
  - A row policy can't hide a column, so a projection is needed (Briefs/03 §3).
- **One function per operation:** propose, reassign, cancel, send notice, retry, count yes, report change, designate, revoke, report collection, reply, inbox, adult view, claim delivery, record delivery and expire due. Each function:
  - takes the actor from `auth.uid()`;
  - rereads membership in the same transaction;
  - locks the occurrence row or compares its version;
  - inserts the action id.
- **Function permissions.** Each is `SECURITY DEFINER` with a fixed `search_path`. Execute is revoked from `PUBLIC` and `anon` and granted to `authenticated` only. Revoking `PUBLIC` alone isn't enough; see 10.
- **The state table** becomes a reference table generated from `machine.ts`, with a test that the two match.
- **Delivery** is a server-side worker that holds the provider's secret. It claims, sends, then records.
- **Expiry** is a scheduled call to `expire_due`.
- **Tests:**
  - Run the same scenario suite through a store adapter that calls these functions on a disposable local database, with made-up users.
  - Add the access tests from Briefs/03 §5.
- **Retention:** a proposal of 30 days after the occurrence for requests, replies, attempts and actions. It needs a decision.

The `CoordinationStore` interface in `store.ts` is the contract an adapter must meet:
- all-or-nothing commits;
- an expected version on every write;
- versions that go up by one.

**What this does to the estimate:** the prototype settles the state design and the tests. The v1.0 estimate in Briefs/04 (8–12 weeks) is mostly made up of other work, so it is unchanged:
- accounts and invitations;
- the channel;
- server functions and access rules;
- phone work;
- review.

## Service-blind sharing: not provided

This design is not service-blind. The service can read the approved words, the details (child's first name, date, time, place), names and replies. Row-level security limits clients, not the operator.

If the service must not read shared content, this extra work comes before any such claim:

1. **Keys on every device.** Each adult and caregiver needs device keys, so caregivers need the app; SMS and email can't be service-blind.
2. **Encryption on the phone.** Requests and replies are encrypted on the phone to the recipient's devices and the other guardians' devices. Use an established protocol (for example MLS or the Signal protocol) rather than a new one.
3. **What the server would still see.** It keeps only routing and state: ids, recipient, revision, deadline and state. It can still see who asks whom and when.
4. **Replies.** Free-text replies could no longer be classified by the server. Either the recipient's phone decides yes, no or unclear, or replies become buttons only.
5. **Changing keys.** A new phone, multiple devices, and removing a member all need new keys. A removed caregiver must not be able to read new requests.
6. **Recovery.** A lost phone and backup restore need a recovery path. The choice is between escrow and accepting loss.
7. **Key verification.** Without it, the server could swap keys, and "service-blind" would hold only against passive reading.

Briefs/04 says to evaluate an established encrypted transport in week one and re-estimate before promising a date. No estimate is given here.

## Open questions for the founder

1. Should other guardians see who covered a pickup, or nothing at all?
2. Should Alex's inbox say "Sam has already arranged this" when their yes wasn't needed, or should Sam send an approved message instead?
3. Keep free text strict? Today only plain yes or no counts.
4. Should the reply deadline default to noon, or must the adult always choose it?
5. May the person who said yes report the collection (as now), or only guardians?
6. How long should records be kept?
