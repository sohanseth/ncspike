/**
 * NeuralConnexions · Today view contract, version 1 (proposal for assignment 03, not yet in the repo)
 *
 * The public interface between the app's private core (parser, store, policy, reminders: Claude Code) and the screens
 * (Today, Week, Activity, the correction sheet: Lovable). Screens read views and send intents; they never write the
 * store. Everything here is local to the phone: no field is sent anywhere. All data in FIXTURE_05 is made up.
 *
 * Additions from review 05 (all additive, contract still "today/1"): AgendaRow.seriesId, TodayView.pageActions,
 * the correction sheet's input rules, and fixture states for the review queue, deadlines, a stale calendar, a duplicate
 * notice and a correction by the parent, a full Activity day and a week that reaches next Tuesday.
 *
 * Freshness rules (the views apply them; screens only show the result):
 * - A connected source is "fresh" if it checked in within the last 2 hours, "stale" after that, "disconnected" when
 *   its link is gone. Only fresh connected sources allow the "quiet" day ("Nothing has changed today").
 * - Messages the parent adds are "manual": the app checks nothing itself, so it may only say "nothing you've added".
 * - The calendar allows a busy line only when access is granted and it was read after the message was added and
 *   within the last 30 minutes. A granted but older read is stale: say when it was read and claim nothing.
 *
 * Times: every moment is given twice, as the phone's local wall time in `timeZone` and as UTC. A date with no time is
 * a LocalDate. "Today" is the local date in `timeZone`, never the server's.
 */

export const TODAY_CONTRACT = "today/1" as const;

// ------------------------------------------------------------------------------------------------ basics
export type IsoInstant = string; // "2027-01-12T08:12:00Z"
export type LocalDate = string; // "2027-01-12"
export type LocalTime = string; // "15:15" (24-hour, in timeZone)
export interface WallTime {
  date: LocalDate;
  time: LocalTime | null; // null: all day, or the message gives no time
  utc: IsoInstant | null; // null when time is null
}

/** A field the parser can be unsure of. Uncertainty always names the field. */
export type Field = "date" | "time" | "place" | "person" | "title";
export type Uncertain = Partial<Record<Field, { why: string }>>;

// ------------------------------------------------------------------------------------------------ the source
export interface SourceRef {
  id: string; // the stored notice, local only
  kind: "shared" | "pasted" | "photo" | "fixture";
  label: string; // as the parent knows it: "Oakfield Primary"
  receivedAt: IsoInstant | null; // when the message says it was sent, if it does
  addedAt: IsoInstant; // when it was added to the app
  quote: string; // the sentence the item rests on (owner view only, never in a draft)
  originalRef: string; // a local handle for "Open original", never a URL
}

/**
 * Where the app's knowledge comes from. On the phone in v0.x every source is "manual": the parent adds messages and
 * the app never checks anything by itself, so it can never say "nothing has changed", only "nothing you've added".
 * "connected" sources (a paired Mac, later a calendar feed) can be fresh, stale or disconnected.
 */
export interface SourceHealth {
  key: string;
  label: string;
  mode: "manual" | "connected";
  state: "fresh" | "stale" | "missing" | "disconnected" | "manual";
  lastReceivedAt: IsoInstant | null;
  lastCheckedAt: IsoInstant | null; // connected sources only
  count: number; // notices from it today
}

// ------------------------------------------------------------------------------------------------ one occurrence
export interface Change {
  kind: "moved" | "cancelled" | "added";
  before: WallTime | null; // "was 4:00 pm"
  after: WallTime | null; // null when cancelled
  minutesEarlier: number | null; // 45; negative when later
  scope: "occurrence"; // a notice changes one occurrence; a series change is a correction by the parent
}

export interface Correction {
  field: Field;
  before: string | null;
  after: string | null;
  at: IsoInstant;
  scope: "occurrence" | "series";
  revision: number; // the revision the correction made
  by: "you";
}

/** Only from a granted, fresh calendar read. The app never says anyone is free, and never names an event. */
export interface CalendarView {
  access: "granted" | "denied" | "not_asked" | "unavailable";
  checkedAt: IsoInstant | null;
  busyUntil: WallTime | null; // set only when access is granted and the check is newer than the change
}

export interface DraftView {
  state: "none" | "prepared" | "handed_to_share" | "stale";
  text: string | null; // built by the app from `includes` only
  includes: ("person" | "time" | "date" | "place")[];
  recipientLabel: string | null; // only if the parent typed it; never suggested
  forRevision: number | null;
  preparedAt: IsoInstant | null;
  handedAt: IsoInstant | null; // the share sheet opened and closed; nothing more is known
  shareOutcome: "unknown" | "cancelled" | null; // never "sent", "delivered" or "accepted" in v0.x
}

/** What the parent said they checked. Always the parent's statement, never verified. */
export interface ManualCheck {
  provenance: "parent_statement";
  statement: "time_confirmed" | "helper_agreed" | "helper_declined" | "no_reply_yet";
  helperLabel: string | null; // typed by the parent
  at: IsoInstant;
  forRevision: number;
  stale: boolean; // a newer revision arrived after it
}

export interface Resolution {
  choice: "open" | "self" | "arranged" | "not_needed" | "dismissed";
  basis: "your_choice" | "your_note" | null; // "arranged" rests on a manual check
  at: IsoInstant | null;
  forRevision: number | null;
  collection: "unknown"; // the app never knows whether a child was collected
}

export interface Reminder {
  kind: "decide_by" | "follow_up" | "evening_before" | "deadline";
  state: "scheduled" | "none" | "not_permitted" | "unavailable" | "past" | "cancelled";
  at: WallTime | null;
  forRevision: number | null;
  label: string; // the notification's words, e.g. "Check whether Alex replied"
}

export type ActionKind =
  | "open_source"
  | "correct"
  | "confirm_self"
  | "prepare_draft"
  | "edit_draft"
  | "share_draft"
  | "discard_draft"
  | "record_check"
  | "review_revision"
  | "dismiss"
  | "add_to_calendar"
  | "undo";

/** What the screens may offer now. Anything not listed is not permitted; a disabled action says why. */
export interface Action {
  kind: ActionKind;
  expectedRevision: number;
  disabledReason: string | null;
}

/** A newer notice for the same occurrence, waiting for the parent to review it. */
export interface PendingRevision {
  revision: number;
  change: Change;
  source: SourceRef;
  invalidates: ("draft" | "manual_check" | "resolution" | "reminders")[];
}

export interface OccurrenceView {
  occurrenceId: string; // one dated instance: "maya-drama@2027-01-12"
  seriesId: string | null; // the weekly thing it belongs to: "maya-drama"
  revision: number; // increases with every accepted change
  kind: "event" | "deadline" | "closure" | "weekly";
  title: string;
  personLabel: string | null; // "Maya"; null for the whole family or a solo adult
  shareName: string | null; // the name the parent approved for messages
  slot: WallTime; // the current time (after any change)
  end: WallTime | null;
  change: Change | null;
  reason: string | null; // one line, the message's own words
  place: string | null; // the message's own words
  uncertain: Uncertain;
  needsDecision: boolean;
  decideBy: (WallTime & { derived: boolean }) | null; // derived: worked out by the app, not said in the message
  source: SourceRef;
  corrections: Correction[];
  calendar: CalendarView;
  draft: DraftView;
  manualCheck: ManualCheck | null;
  resolution: Resolution;
  reminders: Reminder[];
  pending: PendingRevision | null;
  actions: Action[];
}

// ------------------------------------------------------------------------------------------------ rows and history
export interface AgendaRow {
  occurrenceId: string;
  seriesId: string | null; // the weekly thing it belongs to: a change to one occurrence leaves the others alone
  revision: number;
  slot: WallTime;
  title: string;
  personLabel: string | null;
  changed: boolean; // "(was 4:00 pm)" when true
  wasTime: LocalTime | null;
  resolved: boolean;
}

export interface ReviewRow {
  proposalId: string; // found in a message, not yet added
  title: string;
  slot: WallTime;
  personLabel: string | null;
  uncertain: Uncertain;
  source: SourceRef;
  actions: ("add" | "edit_before_adding" | "skip" | "wrong")[]; // "add" absent while a date is uncertain
}

export interface DeadlineRow {
  occurrenceId: string;
  revision: number;
  title: string;
  due: WallTime;
  personLabel: string | null;
  reminder: Reminder;
}

export interface ActivityEntry {
  id: string;
  at: IsoInstant;
  kind:
    | "notice_added"
    | "duplicate_ignored"
    | "revision_received"
    | "revision_accepted"
    | "corrected"
    | "decided"
    | "draft_prepared"
    | "handed_to_share"
    | "share_cancelled"
    | "manual_check"
    | "reminder_scheduled"
    | "reminder_cancelled"
    | "undone"
    | "deleted";
  occurrenceId: string | null;
  revision: number | null;
  summary: string; // the app's words; never the message's text
  by: "you" | "message" | "app";
}

// ------------------------------------------------------------------------------------------------ the views
export type DayState =
  | "decision" // something needs the parent
  | "quiet" // connected sources are fresh and nothing changed
  | "manual" // phone-only: nothing the parent added changes today (the app checks nothing itself)
  | "nothing_on"
  | "unknown" // a connected source is stale
  | "disconnected" // nothing added and nothing connected
  | "loading"
  | "error";

interface ViewBase {
  contract: typeof TODAY_CONTRACT;
  generatedAt: IsoInstant;
  timeZone: string; // "Europe/London"
  today: LocalDate;
  audience: "household" | "solo";
  simulated: boolean; // shows "Simulation · made-up data"
}

/** Page-level actions, outside any one occurrence. "+", You and the tabs are app chrome and always there. */
export type PageAction =
  | "add_message" // paste, share or photograph a message: every state but loading and error
  | "open_connections"; // only when a connected source exists (a paired Mac); never offered to a phone-only parent

export interface TodayView extends ViewBase {
  view: "today";
  dayState: DayState;
  pageActions: PageAction[];
  sources: SourceHealth[];
  lead: OccurrenceView | null; // the decision card
  alsoUrgent: OccurrenceView[]; // NextUrgentRow, soonest decideBy first
  agenda: AgendaRow[];
  review: ReviewRow[];
  deadlines: DeadlineRow[];
  history: ActivityEntry[]; // "What happened today", newest first
}

export interface WeekView extends ViewBase {
  view: "week";
  days: {
    date: LocalDate;
    rows: AgendaRow[];
    offs: { title: string; personLabel: string | null }[];
  }[];
}

export interface ActivityView extends ViewBase {
  view: "activity";
  entries: ActivityEntry[];
}

export interface CorrectionSheetView extends ViewBase {
  view: "correction";
  occurrenceId: string;
  revision: number;
  /**
   * Editable fields. Saving any change makes revision + 1, adds a Correction (by: "you") and a "corrected" Activity
   * entry, clears that field's uncertainty, marks a prepared draft and a manual check stale, and reschedules the
   * occurrence's reminders. Rules: time is HH:mm, 00:00 to 23:59; date is within a year of today; a choice must be one
   * of `choices` (a saved child, or none); text is at most 80 characters and not empty when required.
   */
  fields: {
    field: Field;
    value: string | null;
    fromMessage: string | null;
    uncertain: { why: string } | null;
    input: "time" | "date" | "text" | "choice";
    choices: string[] | null;
    required: boolean;
  }[];
  /** "series" is offered only for an occurrence with a seriesId; "occurrence" (only today) is always the default. */
  scopes: ("occurrence" | "series")[];
  defaultScope: "occurrence";
  wrongReasons: ("date" | "name" | "notReal")[];
  source: SourceRef;
}

// ------------------------------------------------------------------------------------------------ intents
/** What a screen sends. Repeating an actionId does nothing; a stale expectedRevision is refused. */
export interface Intent {
  actionId: string;
  kind: ActionKind;
  occurrenceId: string;
  expectedRevision: number;
  correction?: { field: Field; value: string; scope: "occurrence" | "series" };
  check?: { statement: ManualCheck["statement"]; helperLabel?: string };
  shareResult?: "handed" | "cancelled";
  /** Typed by the parent before sharing, only for their own follow-up reminder ("Check whether Alex replied"). */
  recipient?: string;
}
export type IntentResult =
  | { ok: true; revision: number }
  | {
      ok: false;
      reason: "stale_revision" | "not_permitted" | "duplicate" | "invalid";
      currentRevision: number | null;
    };

// ------------------------------------------------------------------------------------------------ not built: v1.0
/** The most a recipient could ever receive, after an explicit share, in v1.0. Not stored or sent in v0.x. */
export interface RecipientProjectionV1 {
  requestId: string;
  occurrenceRef: string; // opaque; never the occurrenceId
  revision: number;
  personShareName: string;
  date: LocalDate;
  time: LocalTime;
  place: string;
  expiresAt: IsoInstant;
}

// ================================================================================================ FIXTURE 05
// Brief 05's shared example: Tuesday 12 January 2027, Europe/London (GMT, so local = UTC). The view is generated at
// 8:20 am. Oakfield Primary's notice arrived at 8:12 am. Maya's drama club (Tuesdays 4:00 pm) is cancelled today;
// pickup moves to 3:15 pm at the main gate. Next week is unchanged. Made-up names, times and places only.

const TZ = "Europe/London";
const at = (date: LocalDate, time: LocalTime): WallTime => ({
  date,
  time,
  utc: `${date}T${time}:00Z`,
});
const allow = (kinds: ActionKind[], revision: number): Action[] =>
  kinds.map((kind) => ({ kind, expectedRevision: revision, disabledReason: null }));

const notice73: SourceRef = {
  id: "notice-73",
  kind: "fixture",
  label: "Oakfield Primary",
  receivedAt: "2027-01-12T08:12:00Z",
  addedAt: "2027-01-12T08:13:00Z",
  quote:
    "Drama club is cancelled today. Please collect children at the main gate at 3:15 pm instead of 4:00 pm.",
  originalRef: "local:notice-73",
};

const base = {
  contract: TODAY_CONTRACT,
  generatedAt: "2027-01-12T08:20:00Z",
  timeZone: TZ,
  today: "2027-01-12",
  audience: "household" as const,
  simulated: true,
};

const manualSource: SourceHealth = {
  key: "messages",
  label: "Messages you add",
  mode: "manual",
  state: "manual",
  lastReceivedAt: "2027-01-12T08:12:00Z",
  lastCheckedAt: null,
  count: 1,
};

const mayaPickup: OccurrenceView = {
  occurrenceId: "maya-drama@2027-01-12",
  seriesId: "maya-drama",
  revision: 2, // 1: the usual Tuesday 4:00 pm; 2: notice 73
  kind: "event",
  title: "Maya's pickup",
  personLabel: "Maya",
  shareName: "Maya",
  slot: at("2027-01-12", "15:15"),
  end: null,
  change: {
    kind: "moved",
    before: at("2027-01-12", "16:00"),
    after: at("2027-01-12", "15:15"),
    minutesEarlier: 45,
    scope: "occurrence",
  },
  reason: "Drama club is cancelled today.",
  place: "Oakfield Primary, main gate",
  uncertain: {},
  needsDecision: true,
  decideBy: { ...at("2027-01-12", "14:15"), derived: true }, // an hour before, worked out by the app
  source: notice73,
  corrections: [],
  calendar: {
    access: "granted",
    checkedAt: "2027-01-12T08:19:00Z",
    busyUntil: at("2027-01-12", "15:45"),
  },
  draft: {
    state: "none",
    text: null,
    includes: [],
    recipientLabel: null,
    forRevision: null,
    preparedAt: null,
    handedAt: null,
    shareOutcome: null,
  },
  manualCheck: null,
  resolution: { choice: "open", basis: null, at: null, forRevision: null, collection: "unknown" },
  reminders: [
    {
      kind: "decide_by",
      state: "scheduled",
      at: at("2027-01-12", "14:15"),
      forRevision: 2,
      label: "Maya's pickup is at 3:15 pm today",
    },
  ],
  pending: null,
  actions: allow(["prepare_draft", "confirm_self", "correct", "open_source", "dismiss"], 2),
};

const leoKit: OccurrenceView = {
  ...mayaPickup,
  occurrenceId: "one:leo-swim-kit@2027-01-12",
  seriesId: null,
  revision: 1,
  kind: "deadline",
  title: "Leo's swimming kit",
  personLabel: "Leo",
  shareName: "Leo",
  slot: at("2027-01-12", "09:00"),
  change: null,
  reason: "Bring swimming kit by 9:00 am.",
  place: null,
  decideBy: { ...at("2027-01-12", "09:00"), derived: false },
  source: {
    ...notice73,
    id: "notice-71",
    receivedAt: "2027-01-11T17:40:00Z",
    addedAt: "2027-01-11T18:02:00Z",
    quote: "Year 2 swimming is on Tuesday: please bring swimming kit by 9:00 am.",
    originalRef: "local:notice-71",
  },
  calendar: { access: "granted", checkedAt: "2027-01-12T08:19:00Z", busyUntil: null },
  reminders: [
    {
      kind: "deadline",
      state: "scheduled",
      at: at("2027-01-12", "08:30"),
      forRevision: 1,
      label: "Leo's swimming kit by 9:00 am",
    },
  ],
  actions: allow(["confirm_self", "correct", "open_source", "dismiss"], 1),
};

const agendaToday: AgendaRow[] = [
  {
    occurrenceId: "maya-drama@2027-01-12",
    seriesId: "maya-drama",
    revision: 2,
    slot: at("2027-01-12", "15:15"),
    title: "Maya · pickup",
    personLabel: "Maya",
    changed: true,
    wasTime: "16:00",
    resolved: false,
  },
  {
    occurrenceId: "leo-football@2027-01-12",
    seriesId: "leo-football",
    revision: 1,
    slot: at("2027-01-12", "17:30"),
    title: "Leo · football",
    personLabel: "Leo",
    changed: false,
    wasTime: null,
    resolved: false,
  },
];

const added: ActivityEntry = {
  id: "act-1",
  at: "2027-01-12T08:13:00Z",
  kind: "notice_added",
  occurrenceId: "maya-drama@2027-01-12",
  revision: 2,
  summary: "Added a message from Oakfield Primary: Maya's pickup moved to 3:15 pm",
  by: "you",
};

const today = (over: Partial<TodayView>): TodayView => ({
  ...base,
  view: "today",
  dayState: "decision",
  pageActions: ["add_message"],
  sources: [manualSource],
  lead: mayaPickup,
  alsoUrgent: [],
  agenda: agendaToday,
  review: [],
  deadlines: [],
  history: [added],
  ...over,
});

const prepared: DraftView = {
  state: "prepared",
  text: "Maya needs collecting at 3:15 pm today from Oakfield Primary, main gate.",
  includes: ["person", "time", "date", "place"],
  recipientLabel: null,
  forRevision: 2,
  preparedAt: "2027-01-12T08:24:00Z",
  handedAt: null,
  shareOutcome: null,
};

const MAYA_ID = "maya-drama@2027-01-12";
const E = {
  duplicate: {
    id: "act-dup",
    at: "2027-01-12T08:16:00Z",
    kind: "duplicate_ignored",
    occurrenceId: MAYA_ID,
    revision: 2,
    summary: "Ignored a second copy of the Oakfield Primary message",
    by: "app",
  } as ActivityEntry,
  prepared: {
    id: "act-2",
    at: "2027-01-12T08:24:00Z",
    kind: "draft_prepared",
    occurrenceId: MAYA_ID,
    revision: 2,
    summary: "Prepared a message about Maya's pickup",
    by: "you",
  } as ActivityEntry,
  corrected: {
    id: "act-cor",
    at: "2027-01-12T08:26:00Z",
    kind: "corrected",
    occurrenceId: MAYA_ID,
    revision: 3,
    summary: "You changed the place for Maya's pickup to the side gate, today only",
    by: "you",
  } as ActivityEntry,
  rescheduled: {
    id: "act-rem2",
    at: "2027-01-12T08:26:00Z",
    kind: "reminder_scheduled",
    occurrenceId: MAYA_ID,
    revision: 3,
    summary: "Reminder for 2:15 pm moved to the new details",
    by: "app",
  } as ActivityEntry,
  handed: {
    id: "act-3",
    at: "2027-01-12T08:31:00Z",
    kind: "handed_to_share",
    occurrenceId: MAYA_ID,
    revision: 2,
    summary: "Passed a message about Maya's pickup to your share sheet",
    by: "you",
  } as ActivityEntry,
  followUp: {
    id: "act-rem",
    at: "2027-01-12T08:31:00Z",
    kind: "reminder_scheduled",
    occurrenceId: MAYA_ID,
    revision: 2,
    summary: "Reminder set for 12:00 pm: Check whether Alex replied",
    by: "app",
  } as ActivityEntry,
  revision: {
    id: "act-rev",
    at: "2027-01-12T09:41:00Z",
    kind: "revision_received",
    occurrenceId: MAYA_ID,
    revision: 3,
    summary: "A newer message from Oakfield Primary says 3:30 pm: waiting for you to review it",
    by: "message",
  } as ActivityEntry,
  checked: {
    id: "act-chk",
    at: "2027-01-12T12:04:00Z",
    kind: "manual_check",
    occurrenceId: MAYA_ID,
    revision: 2,
    summary: "You noted: Alex agreed. This is your note, not a reply I can see.",
    by: "you",
  } as ActivityEntry,
  followUpOff: {
    id: "act-remx",
    at: "2027-01-12T12:04:00Z",
    kind: "reminder_cancelled",
    occurrenceId: MAYA_ID,
    revision: 2,
    summary: "Cancelled the 12:00 pm reminder",
    by: "app",
  } as ActivityEntry,
  arranged: {
    id: "act-arr",
    at: "2027-01-12T12:04:00Z",
    kind: "decided",
    occurrenceId: MAYA_ID,
    revision: 2,
    summary: "Maya's pickup: arranged, by your note",
    by: "you",
  } as ActivityEntry,
  self: {
    id: "act-self",
    at: "2027-01-12T08:22:00Z",
    kind: "decided",
    occurrenceId: MAYA_ID,
    revision: 2,
    summary: "You're collecting Maya at 3:15 pm",
    by: "you",
  } as ActivityEntry,
  undone: {
    id: "act-undo",
    at: "2027-01-12T12:10:00Z",
    kind: "undone",
    occurrenceId: MAYA_ID,
    revision: 2,
    summary: "You undid: arranged, by your note",
    by: "you",
  } as ActivityEntry,
};

export const FIXTURE_05 = {
  /** The decision card: moved 45 minutes earlier, with the busy line (calendar granted and fresh). */
  urgent: today({}),

  /** The same notice without a day: the date is uncertain, so no message can be prepared yet. */
  uncertain: today({
    lead: {
      ...mayaPickup,
      uncertain: { date: { why: "The message doesn't say which day." } },
      source: {
        ...notice73,
        quote: "Please collect children at the main gate at 3:15 pm instead of 4:00 pm.",
      },
      calendar: { access: "not_asked", checkedAt: null, busyUntil: null },
      reminders: [],
      actions: [
        { kind: "open_source", expectedRevision: 2, disabledReason: null },
        { kind: "correct", expectedRevision: 2, disabledReason: null },
        { kind: "prepare_draft", expectedRevision: 2, disabledReason: "Set the date first" },
      ],
    },
  }),

  /** A second thing needs the parent today: NextUrgentRow. */
  secondUrgent: today({ alsoUrgent: [leoKit] }),

  /** A message is prepared; nothing has left the phone. */
  draftPrepared: today({
    lead: {
      ...mayaPickup,
      draft: prepared,
      actions: allow(
        ["share_draft", "edit_draft", "discard_draft", "confirm_self", "open_source"],
        2,
      ),
    },
    history: [
      {
        id: "act-2",
        at: "2027-01-12T08:24:00Z",
        kind: "draft_prepared",
        occurrenceId: "maya-drama@2027-01-12",
        revision: 2,
        summary: "Prepared a message about Maya's pickup",
        by: "you",
      },
      added,
    ],
  }),

  /** Passed to the share sheet. Whether it was sent, delivered or read is unknown. */
  handedToShare: today({
    lead: {
      ...mayaPickup,
      draft: {
        ...prepared,
        state: "handed_to_share",
        recipientLabel: "Alex",
        handedAt: "2027-01-12T08:31:00Z",
        shareOutcome: "unknown",
      },
      reminders: [
        ...mayaPickup.reminders,
        {
          kind: "follow_up",
          state: "scheduled",
          at: at("2027-01-12", "12:00"),
          forRevision: 2,
          label: "Check whether Alex replied",
        },
      ],
      actions: allow(["record_check", "prepare_draft", "confirm_self", "open_source"], 2),
    },
  }),

  /** The parent noted that Alex agreed: their statement, not a verified reply. Collection stays unknown. */
  manuallyChecked: today({
    lead: {
      ...mayaPickup,
      needsDecision: false,
      draft: {
        ...prepared,
        state: "handed_to_share",
        recipientLabel: "Alex",
        handedAt: "2027-01-12T08:31:00Z",
        shareOutcome: "unknown",
      },
      manualCheck: {
        provenance: "parent_statement",
        statement: "helper_agreed",
        helperLabel: "Alex",
        at: "2027-01-12T12:04:00Z",
        forRevision: 2,
        stale: false,
      },
      resolution: {
        choice: "arranged",
        basis: "your_note",
        at: "2027-01-12T12:04:00Z",
        forRevision: 2,
        collection: "unknown",
      },
      reminders: [
        {
          kind: "follow_up",
          state: "cancelled",
          at: at("2027-01-12", "12:00"),
          forRevision: 2,
          label: "Check whether Alex replied",
        },
      ],
      actions: allow(["undo", "open_source", "correct"], 2),
    },
    agenda: agendaToday.map((r, i) => (i === 0 ? { ...r, resolved: true } : r)),
    history: [E.arranged, E.followUpOff, E.checked, E.followUp, E.handed, E.prepared, added],
  }),

  /** The parent will collect Maya themselves. */
  resolved: today({
    lead: {
      ...mayaPickup,
      needsDecision: false,
      resolution: {
        choice: "self",
        basis: "your_choice",
        at: "2027-01-12T08:22:00Z",
        forRevision: 2,
        collection: "unknown",
      },
      actions: allow(["undo", "open_source", "correct"], 2),
    },
    agenda: agendaToday.map((r, i) => (i === 0 ? { ...r, resolved: true } : r)),
    history: [E.self, added],
  }),

  /** A newer notice says 3:30 pm: waiting for review; the draft, check and reminders would be invalidated. */
  changedAgain: today({
    lead: {
      ...mayaPickup,
      draft: {
        ...prepared,
        state: "handed_to_share",
        recipientLabel: "Alex",
        handedAt: "2027-01-12T08:31:00Z",
        shareOutcome: "unknown",
      },
      pending: {
        revision: 3,
        change: {
          kind: "moved",
          before: at("2027-01-12", "15:15"),
          after: at("2027-01-12", "15:30"),
          minutesEarlier: -15,
          scope: "occurrence",
        },
        source: {
          ...notice73,
          id: "notice-74",
          receivedAt: "2027-01-12T09:40:00Z",
          addedAt: "2027-01-12T09:41:00Z",
          quote: "Correction: please collect children at 3:30 pm today, not 3:15 pm.",
          originalRef: "local:notice-74",
        },
        invalidates: ["draft", "reminders"],
      },
      actions: allow(["review_revision", "open_source"], 2),
    },
    history: [E.revision, E.handed, E.prepared, added],
  }),

  /** Connected sources are fresh and nothing changed (only possible with a connected source, such as a paired Mac). */
  quiet: today({
    dayState: "quiet",
    sources: [
      {
        key: "mac",
        label: "Your Mac",
        mode: "connected",
        state: "fresh",
        lastReceivedAt: "2027-01-12T07:55:00Z",
        lastCheckedAt: "2027-01-12T08:18:00Z",
        count: 0,
      },
    ],
    lead: null,
    agenda: [agendaToday[1]],
    history: [],
  }),

  /** Phone only: nothing the parent added changes today. The app can't say nothing changed. */
  manual: today({
    dayState: "manual",
    sources: [{ ...manualSource, lastReceivedAt: "2027-01-11T17:40:00Z", count: 0 }],
    lead: null,
    agenda: [agendaToday[1]],
    history: [],
  }),

  /** A connected source has gone quiet: the agenda is "last known". */
  unknown: today({
    dayState: "unknown",
    pageActions: ["add_message", "open_connections"],
    sources: [
      {
        key: "mac",
        label: "Your Mac",
        mode: "connected",
        state: "stale",
        lastReceivedAt: "2027-01-08T18:10:00Z",
        lastCheckedAt: "2027-01-11T09:12:00Z",
        count: 0,
      },
    ],
    lead: null,
    agenda: [agendaToday[1]],
    history: [],
  }),

  /** Nothing added and nothing connected: no agenda claim. */
  disconnected: today({
    dayState: "disconnected",
    sources: [],
    lead: null,
    agenda: [],
    history: [],
  }),

  /** A solo adult: no person chip, no household wording. */
  solo: today({
    audience: "solo",
    lead: {
      ...mayaPickup,
      occurrenceId: "physio@2027-01-12",
      seriesId: "physio",
      title: "Your physio appointment",
      personLabel: null,
      shareName: null,
      reason: "The clinic changed today's time.",
      place: "Riverside Physio",
      source: {
        ...notice73,
        id: "notice-80",
        label: "Riverside Physio",
        receivedAt: "2027-01-12T11:02:00Z",
        addedAt: "2027-01-12T11:03:00Z",
        quote: "We've had to move today's appointment from 4:00 pm to 3:15 pm.",
        originalRef: "local:notice-80",
      },
      calendar: { access: "denied", checkedAt: null, busyUntil: null },
      actions: allow(["confirm_self", "prepare_draft", "correct", "open_source"], 2),
    },
    agenda: [
      { ...agendaToday[0], occurrenceId: "physio@2027-01-12", title: "Physio", personLabel: null },
    ],
    history: [],
  }),

  /** Calendar access is granted, but it was read before the message: say when it was read and claim nothing. */
  staleCalendar: today({
    lead: {
      ...mayaPickup,
      calendar: { access: "granted", checkedAt: "2027-01-11T07:00:00Z", busyUntil: null },
    },
  }),

  /** The same notice added twice: the second copy changes nothing and is only recorded. */
  duplicate: today({ history: [E.duplicate, added] }),

  /** The parent corrected the place, today only: revision 3, recorded with the time and the scope. */
  correctedByYou: today({
    lead: {
      ...mayaPickup,
      revision: 3,
      place: "Oakfield Primary, side gate",
      corrections: [
        {
          field: "place",
          before: "Oakfield Primary, main gate",
          after: "Oakfield Primary, side gate",
          at: "2027-01-12T08:26:00Z",
          scope: "occurrence",
          revision: 3,
          by: "you",
        },
      ],
      reminders: [{ ...mayaPickup.reminders[0], forRevision: 3 }],
      actions: allow(["prepare_draft", "confirm_self", "correct", "open_source", "dismiss"], 3),
    },
    agenda: agendaToday.map((r, i) => (i === 0 ? { ...r, revision: 3 } : r)),
    history: [E.rescheduled, E.corrected, added],
  }),

  /** A full morning: the decision, a second urgent thing, two found items to review and three deadlines. */
  busyDay: today({
    alsoUrgent: [leoKit],
    review: [
      {
        proposalId: "prop-trip",
        title: "Year 3 trip to the Science Centre",
        slot: at("2027-01-21", "09:00"),
        personLabel: "Maya",
        uncertain: {},
        source: {
          ...notice73,
          id: "notice-75",
          addedAt: "2027-01-12T08:14:00Z",
          quote: "Year 3 will visit the Science Centre on Thursday 21st January.",
          originalRef: "local:notice-75",
        },
        actions: ["add", "edit_before_adding", "skip", "wrong"],
      },
      {
        proposalId: "prop-photos",
        title: "Class photos",
        slot: { date: "2027-01-12", time: null, utc: null },
        personLabel: "Leo",
        uncertain: { date: { why: 'The message says "next week" without a day.' } },
        source: {
          ...notice73,
          id: "notice-76",
          addedAt: "2027-01-12T08:15:00Z",
          quote: "Class photos are next week; please send Leo in his school jumper.",
          originalRef: "local:notice-76",
        },
        actions: ["edit_before_adding", "skip", "wrong"], // no Add until the parent sets a date
      },
    ],
    deadlines: [
      {
        occurrenceId: "one:trip-form@2027-01-15",
        revision: 1,
        title: "Return the trip form",
        due: at("2027-01-15", "09:00"),
        personLabel: "Maya",
        reminder: {
          kind: "evening_before",
          state: "scheduled",
          at: at("2027-01-14", "19:00"),
          forRevision: 1,
          label: "Due tomorrow for Maya: return the trip form",
        },
      },
      {
        occurrenceId: "one:trip-payment@2027-01-18",
        revision: 1,
        title: "Pay £9.50 for the trip",
        due: { date: "2027-01-18", time: null, utc: null },
        personLabel: "Maya",
        reminder: {
          kind: "evening_before",
          state: "not_permitted",
          at: null,
          forRevision: 1,
          label: "Notifications are off for NeuralConnexions",
        },
      },
      {
        occurrenceId: "one:parents-evening@2027-01-20",
        revision: 1,
        title: "Book a parents' evening slot",
        due: { date: "2027-01-20", time: null, utc: null },
        personLabel: null,
        reminder: {
          kind: "deadline",
          state: "none",
          at: null,
          forRevision: null,
          label: "No reminder",
        },
      },
    ],
  }),
} satisfies Record<string, TodayView>;

/** The correction sheet for Maya's pickup. */
export const FIXTURE_05_CORRECTION: CorrectionSheetView = {
  ...base,
  view: "correction",
  occurrenceId: "maya-drama@2027-01-12",
  revision: 2,
  fields: [
    {
      field: "time",
      value: "15:15",
      fromMessage: "3:15 pm",
      uncertain: null,
      input: "time",
      choices: null,
      required: true,
    },
    {
      field: "date",
      value: "2027-01-12",
      fromMessage: "today",
      uncertain: null,
      input: "date",
      choices: null,
      required: true,
    },
    {
      field: "person",
      value: "Maya",
      fromMessage: null,
      uncertain: null,
      input: "choice",
      choices: ["Maya", "Leo"],
      required: false,
    },
    {
      field: "place",
      value: "Oakfield Primary, main gate",
      fromMessage: "the main gate",
      uncertain: null,
      input: "text",
      choices: null,
      required: false,
    },
  ],
  scopes: ["occurrence", "series"],
  defaultScope: "occurrence",
  wrongReasons: ["date", "name", "notReal"],
  source: notice73,
};

/** Week view, today to next Tuesday: only 12 January changed (revision 2); 19 January is still revision 1 at 4:00 pm. */
export const FIXTURE_05_WEEK: WeekView = {
  ...base,
  view: "week",
  days: [
    { date: "2027-01-12", rows: agendaToday, offs: [] },
    { date: "2027-01-13", rows: [], offs: [] },
    { date: "2027-01-14", rows: [], offs: [] },
    { date: "2027-01-15", rows: [], offs: [] },
    { date: "2027-01-16", rows: [], offs: [] },
    { date: "2027-01-17", rows: [], offs: [] },
    { date: "2027-01-18", rows: [], offs: [] },
    {
      date: "2027-01-19",
      rows: [
        {
          occurrenceId: "maya-drama@2027-01-19",
          seriesId: "maya-drama",
          revision: 1, // untouched: notice 73 changed only 12 January
          slot: at("2027-01-19", "16:00"),
          title: "Maya · drama club",
          personLabel: "Maya",
          changed: false,
          wasTime: null,
          resolved: false,
        },
      ],
      offs: [],
    },
  ],
};

/** Activity for the handed-to-share path. */
export const FIXTURE_05_ACTIVITY: ActivityView = {
  ...base,
  view: "activity",
  entries: [
    {
      id: "act-3",
      at: "2027-01-12T08:31:00Z",
      kind: "handed_to_share",
      occurrenceId: "maya-drama@2027-01-12",
      revision: 2,
      summary: "Passed a message about Maya's pickup to your share sheet",
      by: "you",
    },
    {
      id: "act-2",
      at: "2027-01-12T08:24:00Z",
      kind: "draft_prepared",
      occurrenceId: "maya-drama@2027-01-12",
      revision: 2,
      summary: "Prepared a message about Maya's pickup",
      by: "you",
    },
    added,
  ],
};

/**
 * A whole day of Activity, newest first, covering every kind a parent can cause: a duplicate, a correction (today
 * only), a draft and the share sheet, the follow-up reminder, a manual check, a decision, Undo and a newer notice.
 */
export const FIXTURE_05_ACTIVITY_FULL: ActivityView = {
  ...base,
  view: "activity",
  entries: [
    E.undone,
    E.arranged,
    E.followUpOff,
    E.checked,
    E.revision,
    E.followUp,
    E.handed,
    E.rescheduled,
    E.corrected,
    E.prepared,
    E.duplicate,
    added,
  ],
};
