/**
 * Preview-only helpers for /preview/today (Lovable). Everything here reads the Today contract; nothing is saved,
 * sent or fetched. The contract and FIXTURE_05 belong to Claude Code (contract-v1.ts) and are not edited here.
 */
import {
  FIXTURE_05,
  FIXTURE_05_ACTIVITY,
  FIXTURE_05_ACTIVITY_FULL,
  FIXTURE_05_WEEK,
  type Action,
  type ActionKind,
  type ActivityEntry,
  type AgendaRow,
  type DeadlineRow,
  type Field,
  type IsoInstant,
  type LocalDate,
  type LocalTime,
  type OccurrenceView,
  type SourceHealth,
  type SourceRef,
  type TodayView,
} from "./contract-v1";

// ------------------------------------------------------------------------------------------------ states
const maya = FIXTURE_05.urgent.lead as OccurrenceView;
const LONG_CHILD = "Maximiliana-Evangeline";
const LONG_PLACE = "St Bartholomew-the-Great Church of England Primary School, north playground gate by the bicycle shelter";

/**
 * Preview-only states. None of these is in contract today/1: each sits on top of a fixture view and is listed in the
 * picker under "Preview only". `overlay` names the made-up screen drawn over the view; null means the view is only a
 * layout test. The fields the app would need for them are in docs/33-onboarding-accessibility-review.md.
 */
export type PreviewOverlay = "firstUse" | "unreadable" | "nothingFound" | "modelUnavailable" | "offline";
export const PREVIEW_ONLY: Record<string, { view: TodayView; overlay: PreviewOverlay | null }> = {
  /** Nothing added yet: the first screen offers the example and pasting, before any account or connection. */
  firstUse: { view: FIXTURE_05.disconnected, overlay: "firstUse" },
  /** The last thing added could not be read at all (empty, or not text). */
  unreadable: { view: FIXTURE_05.manual, overlay: "unreadable" },
  /** The last message was read and nothing in it changes the week. */
  nothingFound: { view: FIXTURE_05.manual, overlay: "nothingFound" },
  /** Apple's model was not available: the rules still read the message, and the card is shown as usual. */
  modelUnavailable: { view: FIXTURE_05.urgent, overlay: "modelUnavailable" },
  /** The app's own native screen when the device is offline before the page has loaded. Reference only. */
  offline: { view: FIXTURE_05.manual, overlay: "offline" },
  /** Long names, a long place and a second urgent item, to test wrapping. */
  longNames: {
    overlay: null,
    view: {
      ...FIXTURE_05.secondUrgent,
      lead: {
        ...maya,
        occurrenceId: "long-names@2027-01-12",
        seriesId: "long-names",
        title: `${LONG_CHILD}'s Wolfeschlegelsteinhausenbergerdorff pickup`,
        personLabel: `${LONG_CHILD} Featherstonehaugh-Cholmondeley`,
        shareName: LONG_CHILD,
        place: LONG_PLACE,
        source: { ...maya.source, label: "St Bartholomew-the-Great C of E Primary School office and after-school clubs" },
      },
      agenda: FIXTURE_05.secondUrgent.agenda.map((r, i) =>
        i === 0 ? { ...r, occurrenceId: "long-names@2027-01-12", seriesId: "long-names", title: `${LONG_CHILD} · Wolfeschlegelsteinhausenbergerdorff pickup` } : r,
      ),
      history: [],
    },
  },
};

export const PREVIEW_STATES: Record<string, TodayView> = {
  ...FIXTURE_05,
  ...Object.fromEntries(Object.entries(PREVIEW_ONLY).map(([key, v]) => [key, v.view])),
};
export const FIXTURE_KEYS = Object.keys(FIXTURE_05);
export const PREVIEW_ONLY_KEYS = Object.keys(PREVIEW_ONLY);
export const DEFAULT_STATE = "urgent";
export function overlayOf(key: string): PreviewOverlay | null {
  return PREVIEW_ONLY[key]?.overlay ?? null;
}

export const STATE_LABELS: Record<string, string> = {
  urgent: "Urgent",
  uncertain: "Uncertain date",
  secondUrgent: "Two urgent",
  draftPrepared: "Draft prepared",
  handedToShare: "Handed to share",
  manuallyChecked: "Manually checked",
  resolved: "Resolved by you",
  changedAgain: "Changed again",
  quiet: "Quiet morning",
  manual: "Phone only",
  unknown: "Unknown",
  disconnected: "Disconnected",
  solo: "Solo adult",
  staleCalendar: "Stale calendar",
  duplicate: "Duplicate message",
  correctedByYou: "Corrected by you",
  busyDay: "Busy day",
  firstUse: "First use",
  unreadable: "Unreadable message",
  nothingFound: "Nothing found",
  modelUnavailable: "Model unavailable",
  offline: "Device offline",
  longNames: "Long names",
};

export function stateKeyOf(value: unknown): string {
  return typeof value === "string" && Object.hasOwn(PREVIEW_STATES, value) ? value : DEFAULT_STATE;
}
export type PreviewTab = "today" | "week" | "activity";
export function tabOf(value: unknown): PreviewTab {
  return value === "week" || value === "activity" ? value : "today";
}

// ------------------------------------------------------------------------------------------------ times
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "15:15" → "3:15 pm". */
export function clock(time: LocalTime): string {
  const [h = "0", m = "00"] = time.split(":");
  const hour = Number(h);
  return `${hour % 12 === 0 ? 12 : hour % 12}:${m} ${hour < 12 ? "am" : "pm"}`;
}

/** "2027-01-12" → "Tue 12 Jan". */
export function dayLabel(date: LocalDate): string {
  const d = new Date(`${date}T00:00:00Z`);
  return `${DAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}

function local(iso: IsoInstant, timeZone: string): { date: LocalDate; time: LocalTime } {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(iso));
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return { date: `${get("year")}-${get("month")}-${get("day")}`, time: `${get("hour")}:${get("minute")}` };
}

type Zone = { timeZone: string; today: LocalDate };
/** An instant in the view's time zone: "8:12 am" today, otherwise "Mon 11 Jan, 5:40 pm". */
export function when(iso: IsoInstant, zone: Zone): string {
  const at = local(iso, zone.timeZone);
  return at.date === zone.today ? clock(at.time) : `${dayLabel(at.date)}, ${clock(at.time)}`;
}

// ------------------------------------------------------------------------------------------------ the decision card
export type CardKind = "pending" | "self" | "checked" | "handed" | "prepared" | "change";
export interface CardCopy {
  kind: CardKind;
  headline: string;
  lines: string[];
  confirmed: boolean;
}

const hasUncertainty = (o: OccurrenceView) => Object.keys(o.uncertain).length > 0;
const slotClock = (o: OccurrenceView) => (o.slot.time ? clock(o.slot.time) : null);

const CHECK_WORDS: Record<NonNullable<OccurrenceView["manualCheck"]>["statement"], (helper: string) => string> = {
  time_confirmed: () => "the time is right",
  helper_agreed: (h) => `${h} agreed`,
  helper_declined: (h) => `${h} can't`,
  no_reply_yet: () => "no reply yet",
};
const INVALIDATED: Record<string, string> = {
  draft: "message",
  manual_check: "note",
  resolution: "choice",
  reminders: "reminders",
};

function list(words: string[]): string {
  if (words.length <= 1) return words.join("");
  return `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;
}

/** The plain change headline: "Maya's pickup moved to 3:15 pm". Used for the card and for NextUrgentRow. */
export function changeHeadline(o: OccurrenceView): string {
  const t = slotClock(o);
  const unsure = hasUncertainty(o);
  if (o.change?.kind === "moved" && t) return `${o.title} ${unsure ? "may have moved" : "moved"} to ${t}`;
  if (o.change?.kind === "cancelled") return `${o.title} ${unsure ? "may be" : "is"} cancelled`;
  if (!t) return o.title;
  return o.kind === "deadline" ? `${o.title} by ${t}` : `${o.title} at ${t}`;
}

export function cardCopy(o: OccurrenceView, zone: Zone): CardCopy {
  const t = slotClock(o);
  const who = o.personLabel;
  if (o.pending) {
    const next = o.pending.change.after?.time;
    const prev = o.pending.change.before?.time;
    const lost = list(o.pending.invalidates.map((k) => INVALIDATED[k] ?? k));
    return {
      kind: "pending",
      headline: `Changed again: ${next ? clock(next) : "cancelled"}${prev ? ` (was ${clock(prev)})` : ""}`,
      lines: [
        `A newer message from ${o.pending.source.label} was added at ${when(o.pending.source.addedAt, zone)}.`,
        lost ? `Reviewing it replaces your ${lost}.` : "Review it to update today.",
      ],
      confirmed: false,
    };
  }
  if (o.resolution.choice === "self") {
    const collecting = o.kind === "event" && who;
    return {
      kind: "self",
      headline: collecting ? `You're collecting ${who}${t ? ` at ${t}` : ""}` : t ? `${t} works for you` : `${o.title}: you're handling it`,
      lines: [
        o.resolution.at ? `Your choice at ${when(o.resolution.at, zone)}.` : "Your choice.",
        ...(collecting ? [`I can't see whether ${who} is collected.`] : []),
        ...(o.change?.scope === "occurrence" && o.seriesId ? ["Only today changes. The usual weekly time stays as it was."] : []),
      ],
      confirmed: true,
    };
  }
  if (o.manualCheck && !o.manualCheck.stale) {
    const said = CHECK_WORDS[o.manualCheck.statement](o.manualCheck.helperLabel ?? "They");
    return {
      kind: "checked",
      headline: `${o.title}${t ? ` at ${t}` : ""}, noted by you`,
      lines: [
        `You noted at ${when(o.manualCheck.at, zone)}: ${said}.`,
        "This is your own note, not a reply I can see.",
        ...(who ? [`I can't see whether ${who} is collected.`] : []),
      ],
      confirmed: true,
    };
  }
  if (o.draft.state === "handed_to_share") {
    return {
      kind: "handed",
      headline: `Passed to your share sheet${o.draft.handedAt ? ` at ${when(o.draft.handedAt, zone)}` : ""}`,
      lines: ["Delivery is unknown. I can't see what happened after the share sheet closed.", "Check for a reply yourself."],
      confirmed: false,
    };
  }
  if (o.draft.state === "prepared") {
    return { kind: "prepared", headline: "Message prepared", lines: ["Nothing has left this device."], confirmed: false };
  }
  return { kind: "change", headline: changeHeadline(o), lines: o.reason ? [o.reason] : [], confirmed: false };
}

/** Only from a granted calendar read. Never says anyone is free. */
export function busyLine(o: OccurrenceView): { text: string; overlap: boolean } | null {
  const until = o.calendar.busyUntil;
  if (!until?.time) return null;
  const overlap = until.date === o.slot.date && !!o.slot.time && until.time > o.slot.time;
  const base = `You're busy until ${clock(until.time)}.`;
  return { text: overlap && o.slot.time ? `${base} That overlaps ${clock(o.slot.time)}.` : base, overlap };
}

/** Calendar access is granted but its last read is older than the message: say so, claim nothing. */
export function calendarStaleLine(o: OccurrenceView, zone: Zone): string | null {
  const c = o.calendar;
  if (c.access !== "granted" || c.busyUntil || !c.checkedAt || c.checkedAt >= o.source.addedAt) return null;
  return `Calendar last read ${when(c.checkedAt, zone)}, before this message. I can't tell whether you're busy.`;
}

/** What the calendar was read for, said where the busy line is; or why there is no busy line. Text only: no control. */
export function calendarScopeLine(o: OccurrenceView, zone: Zone): string | null {
  const c = o.calendar;
  if (c.busyUntil && c.checkedAt) return `From your calendar, read ${when(c.checkedAt, zone)}: busy times only, never what the events are.`;
  if (!o.slot.time || o.kind !== "event" || o.resolution.choice !== "open") return null;
  if (c.access === "denied" || c.access === "not_asked") return "I haven't got your calendar, so I can't tell whether this overlaps anything.";
  return null;
}

export const FIELD_WORD: Record<Field, string> = { date: "date", time: "time", place: "place", person: "name", title: "title" };

// ------------------------------------------------------------------------------------------------ actions
/** Listed by the fixture but not built anywhere: the message is made from the approved fields and can't be reworded. */
export const UNSUPPORTED_ACTIONS: ActionKind[] = ["edit_draft"];
export function shownActions(o: OccurrenceView): Action[] {
  return o.actions.filter((a) => !UNSUPPORTED_ACTIONS.includes(a.kind));
}

const PRIMARY_ORDER: ActionKind[] = ["review_revision", "share_draft", "record_check", "prepare_draft", "confirm_self"];

/** The single indigo action: the first permitted, enabled one in priority order. */
export function primaryAction(o: OccurrenceView): Action | null {
  for (const kind of PRIMARY_ORDER) {
    const found = o.actions.find((a) => a.kind === kind && !a.disabledReason);
    if (found) return found;
  }
  if (hasUncertainty(o)) return o.actions.find((a) => a.kind === "open_source" && !a.disabledReason) ?? null;
  return null;
}

export function actionLabel(a: Action, o: OccurrenceView, isPrimary = false): string {
  switch (a.kind) {
    case "open_source":
      return isPrimary ? "Check the message" : "Source";
    case "correct":
      return "Change";
    case "confirm_self":
      if (o.kind === "event" && o.personLabel) return `I'll collect ${o.personLabel}`;
      if (o.kind === "event" && o.slot.time) return `${clock(o.slot.time)} works`;
      return "I'll do this";
    case "prepare_draft":
      return o.draft.state === "handed_to_share" ? "Prepare again" : "Prepare message";
    case "edit_draft":
      return "Edit wording";
    case "share_draft":
      return "Share…";
    case "discard_draft":
      return "Discard";
    case "record_check":
      return "I've checked";
    case "review_revision":
      return "Review";
    case "dismiss":
      return "Dismiss";
    case "add_to_calendar":
      return "Add to calendar";
    case "undo":
      return "Undo";
  }
}

const MAYA = maya.occurrenceId;
const NEXT: Partial<Record<ActionKind, string>> = {
  prepare_draft: "draftPrepared",
  share_draft: "handedToShare",
  confirm_self: "resolved",
  record_check: "manuallyChecked",
  discard_draft: "urgent",
  review_revision: "urgent",
  undo: "urgent",
};
/** Where a button goes in the preview: only to a state the fixture really has for this occurrence, else nowhere. */
export function nextState(kind: ActionKind, o: OccurrenceView): string | null {
  return o.occurrenceId === MAYA ? (NEXT[kind] ?? null) : null;
}

// ------------------------------------------------------------------------------------------------ rows
/** One history for Today's disclosure and the Activity tab, so the two never disagree. */
export function activityFor(view: TodayView): ActivityEntry[] {
  return view.lead?.draft.state === "handed_to_share" ? FIXTURE_05_ACTIVITY.entries : view.history;
}
/** The Activity tab. The busy day shows the fixture's whole day; every other state shows the same rows as Today. */
export function activityTabFor(view: TodayView): ActivityEntry[] {
  return view === FIXTURE_05.busyDay ? FIXTURE_05_ACTIVITY_FULL.entries : activityFor(view);
}

/** A deadline's reminder, in words. Says plainly when there is none and why. */
export function deadlineReminderText(d: DeadlineRow, zone: Zone): string {
  const r = d.reminder;
  if (r.state === "scheduled" && r.at?.utc) return `Reminder set for ${when(r.at.utc, zone)}`;
  if (r.state === "not_permitted") return "No reminder: notifications are off for this app";
  if (r.state === "cancelled") return "Reminder cancelled";
  if (r.state === "past") return "The reminder time has passed";
  if (r.state === "unavailable") return "No reminder: this device can't set one";
  return "No reminder";
}
export function dueText(d: DeadlineRow): string {
  return `${dayLabel(d.due.date)}${d.due.time ? `, ${clock(d.due.time)}` : ""}`;
}

export type WeekBlock =
  | { kind: "day"; date: LocalDate; rows: AgendaRow[]; offs: { title: string; personLabel: string | null }[] }
  | { kind: "empty"; from: LocalDate; to: LocalDate };

/** The week, with today's rows taken from the same view as Today and empty days collapsed. */
export function weekFor(view: TodayView): WeekBlock[] {
  const blocks: WeekBlock[] = [];
  for (const day of FIXTURE_05_WEEK.days) {
    const rows = day.date === view.today ? view.agenda : day.rows;
    const last = blocks[blocks.length - 1];
    if (rows.length === 0 && day.offs.length === 0) {
      if (last?.kind === "empty") last.to = day.date;
      else blocks.push({ kind: "empty", from: day.date, to: day.date });
    } else blocks.push({ kind: "day", date: day.date, rows, offs: day.offs });
  }
  return blocks;
}

export function agendaText(row: AgendaRow): string {
  const t = row.slot.time ? clock(row.slot.time) : "All day";
  return `${t} ${row.title}${row.changed && row.wasTime ? ` (was ${clock(row.wasTime)})` : ""}`;
}

// ------------------------------------------------------------------------------------------------ day states
export function sourceStatus(view: TodayView): string {
  const connected = view.sources.filter((s) => s.mode === "connected");
  if (view.sources.length === 0) return "No sources";
  if (connected.length === 0) {
    const last = view.sources.map((s) => s.lastReceivedAt).filter((x): x is string => !!x).sort().pop();
    return last ? `Messages you add · last ${when(last, view)}` : "Messages you add";
  }
  const stale = connected.find((s) => s.state !== "fresh");
  if (stale) return stale.lastReceivedAt ? `Last heard ${when(stale.lastReceivedAt, view)}` : "Not heard from yet";
  const checked = connected.map((s) => s.lastCheckedAt).filter((x): x is string => !!x).sort().pop();
  const n = connected.length;
  return `Checked ${n} ${n === 1 ? "source" : "sources"}${checked ? ` · ${when(checked, view)}` : ""}`;
}

export interface Notice {
  headline: string;
  lines: string[];
  tone: "quiet" | "stale";
  agendaLabel: string | null; // null: make no agenda claim
}
export function noticeFor(view: TodayView): Notice {
  const first = view.sources[0];
  switch (view.dayState) {
    case "quiet":
      return { headline: "Nothing has changed today", lines: [`${sourceStatus(view).replace(" · ", ", last at ")}.`], tone: "quiet", agendaLabel: "Today" };
    case "manual":
      return {
        headline: "Nothing you've added changes today.",
        lines: [
          first?.lastReceivedAt ? `Last message added: ${when(first.lastReceivedAt, view)}.` : "You haven't added a message yet.",
          "I only know about messages you add.",
        ],
        tone: "quiet",
        agendaLabel: "Today",
      };
    case "nothing_on":
      return { headline: "Nothing on today", lines: [`${sourceStatus(view)}.`], tone: "quiet", agendaLabel: null };
    case "unknown":
      return {
        headline: "I can't tell whether today has changed",
        lines: [
          first?.lastReceivedAt ? `Last message from ${first.label}: ${when(first.lastReceivedAt, view)}.` : "A source has gone quiet.",
          ...(first?.lastCheckedAt ? [`It last checked in ${when(first.lastCheckedAt, view)}.`] : []),
          "What's below is the last I knew, not today's news.",
        ],
        tone: "stale",
        agendaLabel: "Last known",
      };
    case "disconnected": {
      // A phone-only parent is never told to connect anything: only a connected source can be "not connected".
      const lost = view.sources.find((x) => x.mode === "connected");
      return lost
        ? {
            headline: `${lost.label} isn't connected`,
            lines: [`I can't see changes from ${lost.label} until it's back.`, "You can still add a message yourself."],
            tone: "stale",
            agendaLabel: null,
          }
        : {
            headline: "No messages added yet",
            lines: ["I only know about messages you add.", "Add one to see what it changes today."],
            tone: "stale",
            agendaLabel: null,
          };
    }
    case "loading":
      return { headline: "Checking today…", lines: [], tone: "stale", agendaLabel: null };
    case "error":
      return { headline: "Today couldn't be loaded", lines: ["Nothing was changed. Try again."], tone: "stale", agendaLabel: null };
    case "decision":
      return { headline: "Today", lines: [], tone: "quiet", agendaLabel: "Today" };
  }
}

// ------------------------------------------------------------------------------------------------ preview-only copy
/** Made-up copy for results of reading a message that contract today/1 does not carry yet. */
export interface ReadNote {
  headline: string;
  lines: string[];
  blocking: boolean; // false: the card is still shown and usable
}
export const READ_NOTES: Record<"unreadable" | "nothingFound" | "modelUnavailable", ReadNote> = {
  unreadable: {
    headline: "I couldn't read that message",
    lines: ["It was empty, or it wasn't text.", "Nothing was added or changed."],
    blocking: true,
  },
  nothingFound: {
    headline: "Nothing in that message changes your week",
    lines: ["I looked for a time, a date or a cancellation and found none.", "Nothing was added to today or your week."],
    blocking: true,
  },
  modelUnavailable: {
    headline: "Read with the built-in rules only",
    lines: ["Apple's on-device model isn't available right now, so this wasn't double-checked.", "Compare the time and place with the message."],
    blocking: false,
  },
};

/** The app's own native screen (ios/App/App/MainViewController.swift), quoted for reference. */
export const OFFLINE_REFERENCE = {
  headline: "You're offline",
  body: "NeuralConnexions needs a connection to open. Your week is still saved on this phone.",
  action: "Try again",
} as const;

export const SOURCE_KIND: Record<SourceRef["kind"], string> = {
  shared: "Shared from another app",
  pasted: "Pasted by you",
  photo: "A photo, in Your week",
  fixture: "Made-up example",
};

/** One source's health, in words, for the Sources sheet. */
export function sourceHealthText(s: SourceHealth, zone: Zone): string {
  const heard = s.lastReceivedAt ? `Last message ${when(s.lastReceivedAt, zone)}.` : "No messages yet.";
  if (s.mode === "manual") return `Messages you add. I check nothing myself. ${heard}`;
  const checked = s.lastCheckedAt ? when(s.lastCheckedAt, zone) : null;
  if (s.state === "fresh") return `Connected${checked ? `, checked in ${checked}` : ""}. ${heard}`;
  if (s.state === "disconnected") return `Not connected. ${heard}`;
  return `Gone quiet${checked ? `: last checked in ${checked}` : ""}. ${heard}`;
}
