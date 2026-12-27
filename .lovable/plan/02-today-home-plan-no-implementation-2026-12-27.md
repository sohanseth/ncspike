# 02 · Today home: plan (no implementation)

Status: plan only. No app code, backend, auth, schema, dependency or publish change. All examples are made up.

Inputs used: the Lovable project instructions, the current `/workspace` screenshot, Claude's handoff, and the code in
this repo (`src/routes/workspace.index.tsx`, `MainApp.tsx`, `WorkspaceLocalNav.tsx`, `MacWorthKnowing/MacLists/MacFound`,
`src/routes/family.tsx`, `src/lib/family/store.ts`, `src/styles.css`).
Not available in this project: `Briefs/01-Vision-and-Design.md`, `Briefs/05-Shared-Example.md` and the 01 audit. The
example and states below come from the project instructions and the handoff; anything those briefs add needs a check.

## 1. What the home is today

`/workspace` stacks, top to bottom: a text nav (Workspace · Agents · Inbox · Evening brief), "Worth knowing" with
"Nothing from your Mac right now.", a Mac setup sentence, a ten-button toolbar (Search, Add tasks, Chat, Compose, You,
Briefings, Connect, Test, Personalization, Sign out), a greeting bar, five category tiles with red counters, then
email lists by category. A parent has to scan all of it to learn whether anything changed. `/family` (the phone
app's home) already has Check what I found, To do, This week and Later, but no "what changed" answer either.

## 2. The shared example (synthetic)

Tuesday 12 January. Oakfield Primary cancels Maya's drama club. Pickup moves from 4:00 pm to 3:15 pm today.
Source: "School office" message, received 11:02 am, quote: "Drama club is cancelled today. Please collect at 3:15 pm."
The adult's calendar shows busy until 3:45 pm. That line appears only when calendar access is granted; without
it, nothing about a clash is said. No person is ever suggested as a collector.

## 3. Two compositions

### A · Decision first, compact schedule

```text
Tue 12 Jan                         [+] (S)
Checked 2 sources · 2:40 pm
+--------------------------------------+
| (M) Maya · today                     |
| Maya's pickup moved to 3:15 pm       |
| was 4:00 pm                          |
| Drama club is cancelled today.       |
| School office · 11:02 am · Source    |
| You're busy until 3:45 pm.           |   <- only with calendar access
| [ Prepare message ]                  |
| [ I'll collect Maya ]     Change     |
+--------------------------------------+
Also today: Leo's swimming kit by 9:00 am  >
TODAY
3:15 pm  Maya · pickup (was 4:00 pm)
5:30 pm  Leo · football
Review (2) · Deadlines (1)
[ Today ]   [ Week ]   [ Activity ]
```

### B · Short narrative, expandable timeline

```text
Tue 12 Jan                         [+] (S)
Maya's drama club is cancelled, so pickup
is 3:15 pm today, not 4:00 pm. You're busy
until 3:45 pm. You can [Prepare message]
or say [I'll collect Maya].
Source · Change
One more thing needs you today  >
v Today's timeline (3)
[ Today ]   [ Week ]   [ Activity ]
```

### Which is faster for a parent

| Question | A | B |
| --- | --- | --- |
| Time | First line, largest type, fixed place; old time directly under it | Mid-sentence; position shifts with name and wording length |
| Reason | One line under the time, always the same slot | First clause, so reason comes before the time |
| Next action | Two full-width 48px buttons in the thumb zone at 390px | Inline buttons inside prose; smaller targets, wrap unpredictably at 320px |
| Uncertainty | Attaches to the exact field (a chip beside the time) | Has to be woven into a sentence; easy to read as a firm claim |
| Screen reader | Heading, facts, two buttons | One long paragraph with embedded controls |
| Other states | Same slots, swapped content | Each state needs new prose |
| Rest of day | Visible without a tap | Hidden until expanded |

**Recommendation: A**, with two things borrowed from B: the single plain-language reason line, and an expandable
"What happened today" history (closed by default) under the agenda. A gives the time, reason and action in three
fixed places; B makes the parent read a sentence to find a number.

### Same shell, solo adult

No child chip, no household wording; everything else is identical.

```text
Your physio appointment moved to 3:15 pm
was 4:00 pm
The clinic changed today's time.
Riverside Physio · 11:02 am · Source
[ Prepare message ]
[ 3:15 pm works ]            Change
```

Mode comes from one field (`audience: household | solo`); with no children saved the shell is solo.

## 4. Navigation: old to new

Three places (Today, Week, Activity) plus You on the avatar. Phone: bottom bar. 768px and up: left rail.
Every existing route keeps its path; only the way in changes.

| Now | New home | Route (unchanged) |
| --- | --- | --- |
| Workspace link | Today | `/workspace` |
| Greeting bar and date | Date in the Today header; greeting removed | n/a |
| Category tiles with counters (Learning, Professional, Social, Family, Personal) | Filter chips in Activity; no counters on Today | `/workspace` |
| Email lists by category (Personal, Other…) | Activity → Original messages | `/workspace/inbox` |
| Inbox | Activity → Original messages; also "Open original" in any Source sheet | `/workspace/inbox` |
| Evening brief, Briefings button | Activity → Briefs | `/workspace/brief` |
| Drafts | Activity → Drafts; a draft for today's decision opens from the decision | `/workspace/drafts` |
| Compose | In context: "Prepare message" on a decision, "Reply" on an original | n/a |
| Search, Add tasks, Chat | One "+" in the Today header: "Add a message or a task"; search field in Activity | n/a |
| Worth knowing (Mac cards) | Today review queue, shown only when there is something | `/workspace` |
| Check what I found | Today review queue | `/workspace` |
| Your list / Coming up (Mac lists) | Deadlines on Today; Coming up in Week | `/workspace` |
| Mac setup message | You → Connections → Your Mac. On Today only as the disconnected notice when a paired Mac has gone quiet | `/workspace/connections` |
| Connect | You → Connections | `/workspace/connections` |
| Personalization | You → Preferences | `/workspace/personalization` |
| Privacy | You → Privacy and permissions | `/workspace/privacy` |
| Voice settings, Usage | You → Voice; You → Usage | `/workspace/voice-settings`, `/workspace/usage` |
| Agents, agent detail | You → Advanced → Agents (out of normal use) | `/workspace/agents`, `/workspace/agents/$agentId` |
| Test | You → Advanced, internal accounts only | `/workspace/internal/cpaud` |
| Message reader | You → Advanced → Message reader | `/workspace/reader` |
| Source history | Activity (every row opens its source); "Source" on every Today item | n/a |
| Sign out | You → Sign out | `/auth` |
| Phone app home, landing, demo, sign-in pages | Unchanged | `/family`, `/`, `/demo`, `/auth`… |

## 5. First screen

### 390 × 844 (phone)

One column, 16px gutters. Top to bottom: header 56 (date left; "+" and avatar right, 44px each) · source status
line 28 · DecisionCard about 300 · NextUrgentRow 56 · "Today" agenda, first two rows about 130 · bottom bar 64 plus
safe area. Time, reason and both actions sit above the fold; Review and Deadlines start just below it.

### 1440 × 900 (desktop)

Left rail 72 (Today, Week, Activity; avatar at the bottom). Content max 1200, centred, 32px gutters, two columns:
left 7/12 = DecisionCard, NextUrgentRow, Review, Deadlines; right 5/12, sticky = Today agenda (all rows), a Week
peek (next 6 days, empty days collapsed into "Thu–Sat: nothing"), and "What happened today". Source, Change and draft
open as a right-hand panel 420 wide instead of a bottom sheet.

### What changes at 768 and 320

- 768: rail replaces the bottom bar; still one column, max 640, 24px gutters; agenda shows all rows; sheets become
  centred dialogs 560 wide.
- 320: 12px gutters; headline 22/28 (26/32 at 390, 32/38 at 1440); child chip moves above the headline; "was 4:00 pm"
  always on its own line; buttons stack full width, primary first, "Change" becomes a third full-width text button;
  source line breaks into sender, then time; bottom bar keeps icon and label for all three. No sideways scrolling.
  200% zoom at 390 reflows to this layout.

## 6. States (same slots, actual copy)

| State | Headline | Supporting line | Actions |
| --- | --- | --- | --- |
| Urgent | Maya's pickup moved to 3:15 pm | was 4:00 pm · Drama club is cancelled today. | Prepare message · I'll collect Maya · Change |
| Urgent, uncertain | Maya's pickup may have moved to 3:15 pm | chip "time uncertain" · "The message doesn't say which day." | Check the message · Change |
| Second urgent | (row under the card) Also today: Leo's swimming kit by 9:00 am | With three or more: "2 more need you today" | Tap opens it in the card; "Back to Maya's pickup" returns |
| Draft prepared | Message prepared, not sent | "Nothing has left this device." | Share… · Edit wording · Discard |
| Handed to share | Passed to your share sheet at 2:51 pm | "I can't see whether it was sent, delivered or read. Check for a reply yourself." | I've checked · Prepare again |
| Manually checked | Pickup at 3:15 pm, checked by you | "You confirmed this at 3:02 pm." (teal) | Undo |
| Resolved by adult | You're collecting Maya at 3:15 pm | "Next Tuesday's drama club is unchanged." (teal) | Undo |
| Quiet | Nothing has changed today | "Checked 2 sources, last at 2:40 pm." then the agenda. The page stops there. | none |
| Quiet, nothing on | Nothing on today | "Checked 2 sources, last at 2:40 pm." | none |
| Unknown | I can't tell whether today has changed | "Last message from School office: Friday 6:10 pm." Agenda is labelled "Last known". | Add a message · Check connections |
| Disconnected | Nothing is connected | "I can't see changes until you add a message or connect a source." No agenda claim. | Add a message · Connect a source |
| Mac gone quiet | Your Mac hasn't checked in since Monday 9:12 am | "Its lists here may be out of date." | Open connections |
| Loading | (skeleton in the same slots, `aria-busy`) | "Checking today…" | none |
| Error | Today couldn't be loaded | "Nothing was changed. Try again." | Try again |
| Preview | Banner: "Simulation · made-up data" | | Reset (preview only) |

Quiet is shown only when sources are connected and fresh. Stale or missing sources always show Unknown or
Disconnected, never the quiet copy.

Empty sections: Review and Deadlines are hidden when empty (no "0" headings). Week, empty: "Nothing this week."
Activity, empty: "Nothing has happened yet. Things you add or decide will appear here."

### Where uncertainty appears

1. On the field itself: a text chip beside it ("time uncertain", "date uncertain", "name uncertain"), never colour alone.
2. In the verb: "may have moved", and no "Prepare message" until the adult confirms or corrects.
3. In the review queue: "date uncertain" with "Edit before adding" as the first action; Add is disabled until a date is set.
4. In the source status line: "Checked 2 sources · 2:40 pm" or "Last heard Friday 6:10 pm".
5. After sharing: delivery is stated as unknown, in words.

### Source, correction, second urgent issue

- Source: the "Source" link in the card and on every row opens SourceSheet: the quoted words, sender label, received
  time, "Why this is shown" (one sentence), and "Open original". The original notice is never edited.
- Correction: "Change" opens CorrectionSheet: time, date, who it's for; "Only today" (default) or "Every week";
  and "This isn't right" → Wrong date / Wrong name / Not real (the existing three reasons). Saving shows
  "Changed by you at 2:44 pm" on the card and in Activity; next week's occurrence stays as it was unless
  "Every week" is chosen.
- Second urgent: NextUrgentRow sits directly under the card, always visible, never behind a counter.

### Draft preview (DraftSheet)

Title "Message preview". Body: "Maya needs collecting at 3:15 pm today from Oakfield Primary, main gate."
Below: "Includes: time, place, Maya's name. Leaves out: your calendar and the school's message."
Recipient: "You choose who receives this when you share." Buttons: Share… · Copy · Edit wording · Close.

## 7. Tokens

Selected palette: **warm white and indigo**. The page is #FCFCFF, #5443C7 is the single primary action,
violet marks discovery and teal marks confirmed states. Define these as `oklch` role tokens in `src/styles.css`;
the hex values below record the chosen brand colours, not utility classes.

| Role token | Use | Selected value |
| --- | --- | --- |
| `--canvas` | page | #FCFCFF |
| `--ink` | text | deep indigo-charcoal, with at least 4.5:1 body-text contrast |
| `--action` / `--action-foreground` | the one primary button | #5443C7 / #FCFCFF |
| `--discovery` | review queue, found items | restrained violet, distinct from the indigo action |
| `--confirmed` | resolved, checked | teal, always paired with words or an icon |
| `--uncertain` | uncertainty chip | amber, always paired with explicit uncertainty copy |
| `--stale` | unknown, disconnected | neutral grey |

Type: headline `font-display` 26/32 semibold; body Inter 16/24; meta 14/20 `text-muted-foreground`; section labels
`font-mono` 11px uppercase. Card radius `rounded-2xl`, `shadow-soft`. Buttons 48px high, all targets at least 44px.
Focus: `ring-3 ring-ring` with 2px offset. Motion: 150ms fade and 8px rise; none under reduced motion. Icons: lucide only.
Time-of-day atmosphere: a faint top gradient behind the header only, never behind text blocks.

## 8. Components

TodayShell · AppTabs (bar or rail) · TodayHeader · SourceStatusLine · SimulationBanner · DecisionCard (urgent,
uncertain, draft, shared, checked, resolved) · ChangeDelta ("was 4:00 pm") · PersonChip · SourceLink ·
NextUrgentRow · StateNotice (quiet, unknown, disconnected, stale-mac, error) · AgendaCompact / AgendaRow · WeekPeek ·
ReviewQueue / ReviewRow · DeadlineList / DeadlineRow ("Reminder set for 7:00 pm" / "No reminder") · HistoryDisclosure ·
SourceSheet · CorrectionSheet · DraftSheet · AddSheet · YouMenu.

## 9. Keyboard and assistive behaviour

- Order: skip link "Skip to today" → tabs → Add → You → Source → Change → primary → secondary → NextUrgentRow →
  agenda → Review → Deadlines → history.
- Tabs are links in a `nav` with `aria-current="page"`; no arrow-key handling, no single-key shortcuts.
- The headline is the page `h1`. "was 4:00 pm" is read as "previously 4:00 pm".
- Sheets and panels: focus moves to the title, is kept inside, Esc closes, focus returns to the opener.
- Disclosures use `aria-expanded`; Enter and Space toggle.
- State changes announce politely: "You're collecting Maya at 3:15 pm. Undo available."
- Long names wrap to two lines and never push the time off the first line: the time leads on its own line at 320.

## 10. Minimum fields for 03 (contract requests to Claude Code)

Available today: `Thing {id, type, title, childId, date, endDate, weekdays, time, bring, quote, source, doneAt, inCalendarAt}`.

Requested, not built:

| Field | Shape | Needed for |
| --- | --- | --- |
| `occurrenceId`, `seriesId` | string | Change today without touching next week |
| `revision` | integer | Show the latest version; refuse stale edits |
| `change` | `{kind: moved or cancelled or added, timeBefore, timeAfter, dateBefore?, dateAfter?}` | Headline and "was 4:00 pm" |
| `reason` | short string taken from the source | Reason line |
| `needsDecision`, `decideBy` | boolean, time | Which item leads; ordering of further urgent items |
| `uncertainty` | `{fields: [date, time, name, place]}` | Chips, "may have", disabled actions |
| `source` | `{id, kind, label, receivedAt, quote, originalRef}` | Source line and SourceSheet |
| `sourceHealth` | `{state: fresh or stale or missing or disconnected, lastReceivedAt, lastCheckedAt, count}` | Quiet versus Unknown versus Disconnected |
| `place` | string | Draft preview |
| `shareName` | approved display name | Draft preview |
| `calendar` | `{access: granted or denied or unknown, busyUntil?}` | The busy line; never placed in a draft |
| `draft` | `{state: none or prepared or handedToShare, text, preparedAt, handedAt}` | Draft states |
| `manualCheck` | `{checkedAt}` | "Checked by you" with provenance |
| `resolution` | `{choice: self or message or dismissed, at}` | Resolved state and Undo |
| `correction` | `{field, before, after, at, scope: occurrence or series}` | "Changed by you", Activity history |
| `reminder` | `{state: set or none or unavailable, at}` | Deadline rows |
| `audience` | household or solo | Shell wording |
| `simulated` | boolean | Simulation banner |

## 11. Handoff

- Changed files: the plan and the saved design preference only. No app, backend, auth or schema change.
- Proposed scope for the build task: a synthetic, labelled preview of composition A at a new additive route, using
  fixture 05; existing routes untouched until the contract in section 10 is agreed.
- Evidence: the current home's structure read from the code and the supplied screenshot; route list confirmed from
  `src/routes`.
- Untested: nothing was rendered, so the four widths, zoom, contrast and screen-reader behaviour are specifications,
  not results. Briefs 01 and 05 and the 01 audit were not in the project, so any state they define beyond section 6
  is not covered.
- Data shared: none. Only made-up names and times appear here.
- Palette decided by the founder: warm white #FCFCFF with indigo #5443C7; violet for discovery and teal for confirmed states.
- Rollback: delete this file.
- Next task: 03 · Claude Code confirms or amends the field list in section 10 and supplies fixture 05.
