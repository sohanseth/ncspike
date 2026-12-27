# 30 · Offline proof (assignment 05)

Claude Code, 27 Dec 2026. Made-up data only: Maya's drama club and notice 73 from Briefs/05.

## What was built

- **`src/lib/today/offline.ts`**: the local slice, as pure functions. It reads a notice, links it to the parent's own weekly series, shows evidence for each field, marks uncertain fields, and takes the parent's edits and approval. Approval bumps the occurrence's revision, plans one local reminder, saves privately, and builds the two-week view.
  - The same notice twice is ignored.
  - A corrected notice waits as a revision for review.
  - An approval made on an older revision is refused.
  - The same tap twice applies once.
- **Reader fixes in `src/lib/reader/family-engine.ts`**: for notice 73, the rules now find "Drama club cancelled" (today) and "Collect from the main gate" (3:15 pm today, carried from the sentence before). They make nothing of "Next week is unchanged". Apple's model's carried "today" is accepted for a change of time. Before the fix, the rules gave one wrong item ("Unchanged", 18 Jan).
- **`/labs/offline-proof`**: a test harness, not a product screen. It runs the slice on the phone and puts the rules and Apple's model side by side, each timed. It reads the last shared text through the share extension. Reminders go through the HeadsUp plugin, merged with the family heads-ups because the plugin replaces them all. A log records requests per step, and "Copy results" copies it.
- **`tests/today/offline.test.ts`**: 20 acceptance cases. `tests/today/contract.test.ts`: the Today contract's rules on every fixture state.

## Isolation

- The worker (`offline.ts` plus `family-engine.ts`) imports nothing that reaches the network, files, messages or credentials. Test 19 enforces this.
- Storage, the model and reminders are passed in.
- The model is the app's FoundItems plugin: text and instructions in, proposals out.
- No Swift plugin and not the share extension contains network code (checked for URLSession, URLRequest, NWConnection and http).
- If the model is missing or fails, the rules carry on alone, and the error is recorded. There is no remote fallback.
- Manual path: `manualProposal`.

## Bounded blocker: cold start offline

`capacitor.config.ts` sets `server.url` to `https://ncspike.lovable.app`, so the app draws its screens from the live site. With no network at launch, it shows the native offline screen instead of the app. Nothing in the slice can change that.

Fixing it means shipping the screens inside the app: a client-only build of `/family` and `/labs/offline-proof` copied in by `cap sync`, with `server.url` removed. That changes how the app ships, so it is the founder's decision (audit decision 1). It is proposed as the next task.

Until then, offline works only after the page has loaded once in that session: the "warm offline" case.

## Device test plan

**Phone:** iPhone 15 Pro or newer, iOS 26 or later, Apple Intelligence on, English. Install from Xcode with the cable. Open **Your week → Settings → Labs → Offline proof**.

**Before starting:** turn on App Privacy Report (Settings → Privacy & Security → App Privacy Report). In Xcode, open Debug navigator → Memory.

| # | Test | Steps | Record |
|---|---|---|---|
| T1 | Online run, traffic | Open the page, tap **Read it**, then **Approve**. Then open App Privacy Report → NeuralConnexions. | The domains listed. Expected: ncspike.lovable.app (the page) and possibly the Supabase project (sign-in check). Anything at the moment of Read or Approve is unexpected. Also the page log's "requests" per step. |
| T2 | Model and latency | Same run. | The model line (available, or the reason it isn't), the iOS version, rules ms and model ms, items each, any error. |
| T3 | Memory peak | During Read it with the model. | The Xcode memory gauge's peak for the App process. The model runs in Apple's own process, so note that its memory isn't counted here. |
| T4 | Edit and approve | Change the time to 15:20, then back to 15:15. Approve and allow reminders. | Edits = 2. Revision 2. Reminder at 14:15 (the page shows the plan; Settings → Notifications shows it allowed). |
| T5 | Next week unchanged | Look at "The next two weeks". | Today is changed (revision 2); the same day next week is 4:00 pm "(as usual)". |
| T6 | Repeated notice | Tap **Add the same notice again**. | "The same notice again: nothing changed." The revision doesn't move. |
| T7 | Correction | Tap **Add the corrected notice (3:30 pm)**, then Approve. | It waits as "A newer notice changes what you approved". After approving: revision 3, reminder 14:30. |
| T8 | Warm offline | Turn on Aeroplane Mode with the page open, tap **Start again**, then repeat T4 to T7. | It all works; the log shows "offline · requests: none". |
| T9 | Restart | Swipe the app away, reopen it (online), open the page again. | The same week and revision are back. |
| T10 | Cold start offline | Aeroplane Mode on, swipe the app away, open it. | The expected result is the offline screen: the blocker above. |
| T11 | Missing model or unsupported hardware | Turn off Apple Intelligence (Settings → Apple Intelligence & Siri), or use an iPhone 15 or older. | The model line gives the reason; Read it uses the rules alone; the result is the same. |
| T12 | Date ambiguity | On a later day, open the page without tapping Start again (the club stays on the first day's weekday) and tap Read it. | A "Check the day" question; Approve is refused until a day is picked. Also covered by test 10 on a computer. |
| T13 | Capture selected text | In Notes, select the notice, tap Share → NeuralConnexions → **Use the last shared text**. | The text appears; Read it gives the same result. |

Then tap **Copy results** and paste the log into the chat.

## Evidence

All results are on a computer: desktop Chromium at 393×852, not an iPhone.

| Measure | Result | On the iPhone |
|---|---|---|
| Hardware actually tested | None. Desktop Chromium only. | Unverified |
| Model version | Not run; the plugin isn't available off the phone. The plugin labels it apple-foundation-3b; the real version follows iOS. | Unverified (T2) |
| Rules latency | 5–11 ms per read | Unverified (T2) |
| Model latency | Not measured | Unverified (T2) |
| Memory peak | Not measured | Unverified (T3) |
| Errors | None in 20 acceptance cases. Missing model: rules alone, error recorded (test 15). | Unverified (T11) |
| Edits required for notice 73 | 0 with the rules; 0 with simulated model replies | Unverified |
| Data leaving the device | Warm offline: 0 requests from Read to the second Approve (Playwright, network off). Code: no network in the worker or the plugins. | Unverified (T1, T8) |
| Next week unchanged | Yes (test 4 and the browser run) | Unverified (T5) |
| Cold start offline | Blocked by `server.url` | Expected to fail (T10) |

## Go/no-go on iPhone 15 Pro or newer

- **No-go** for offline use after installation while the screens load from the live site.
- **Conditional go** for on-device processing. The slice works without network once loaded, keeps to the rules, and has no remote fallback. The go becomes firm when T1 to T9 pass on a real iPhone and the model's latency and memory are recorded.
