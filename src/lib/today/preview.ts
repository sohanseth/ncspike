/**
 * Preview-only helpers for /preview/today (Lovable). Everything here reads the Today contract; nothing is saved,
 * sent or fetched. The contract and FIXTURE_05 belong to Claude Code (contract-v1.ts) and are not edited here.
 */
import {
  FIXTURE_05,
  FIXTURE_05_ACTIVITY,
  FIXTURE_05_WEEK,
  type Action,
  type ActionKind,
  type ActivityEntry,
  type AgendaRow,
  type Field,
  type IsoInstant,
  type LocalDate,
  type LocalTime,
  type OccurrenceView,
  type TodayView,
} from "./contract-v1";

// ------------------------------------------------------------------------------------------------ states
/**
 * Scenarios the founder asked to see that FIXTURE_05 does not contain. They are derived here from the fixture so the
 * contract file stays untouched; each one is a request to Claude Code to add to the fixture or reject.
 */
const maya = FIXTURE_05.urgent.lead as OccurrenceView;
export const PREVIEW_EXTRAS: Record<string, TodayView> = {
  /** Calendar access is granted, but the last read is older than the notice: no busy line can be shown. */
  staleCalendar: {
    ...FIXTURE_05.urgent,
    lead: { ...maya, calendar: { access: "granted", checkedAt: "2027-01-11T07:00:00Z", busyUntil: null } },
  },
  /** The same notice was added twice; the second copy is ignored and only recorded in Activity. */
  duplicate: {
    ...FIXTURE_05.urgent,
    history: [
      {
        id: "act-dup",
        at: "2027-01-12T08:16:00Z",
        kind: "duplicate_ignored",
        occurrenceId: maya.occurrenceId,
        revision: 2,
        summary: "Ignored a second copy of the Oakfield Primary message",
        by: "app",
      },
      ...FIXTURE_05.urgent.history,
    ],
  },
  /** The parent corrected the place for today only. */
  correctedByYou: {
    ...FIXTURE_05.urgent,
    lead: {
      ...maya,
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
      actions: maya.actions.map((a) => ({ ...a, expectedRevision: 3 })),
    },
    history: [
      {
        id: "act-cor",
        at: "2027-01-12T08:26:00Z",
        kind: "corrected",
        occurrenceId: maya.occurrenceId,
        revision: 3,
        summary: "You changed the place for Maya's pickup, today only",
        by: "you",
      },
      ...FIXTURE_05.urgent.history,
    ],
  },
};

export const PREVIEW_STATES: Record<string, TodayView> = { ...FIXTURE_05, ...PREVIEW_EXTRAS };
export const FIXTURE_KEYS = Object.keys(FIXTURE_05);
export const EXTRA_KEYS = Object.keys(PREVIEW_EXTRAS);
export const DEFAULT_STATE = "urgent";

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

export const FIELD_WORD: Record<Field, string> = { date: "date", time: "time", place: "place", person: "name", title: "title" };

// ------------------------------------------------------------------------------------------------ actions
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
        ],
        tone: "stale",
        agendaLabel: "Last known",
      };
    case "disconnected":
      return {
        headline: "Nothing is connected",
        lines: ["I can't see changes until you add a message or connect a source."],
        tone: "stale",
        agendaLabel: null,
      };
    case "loading":
      return { headline: "Checking today…", lines: [], tone: "stale", agendaLabel: null };
    case "error":
      return { headline: "Today couldn't be loaded", lines: ["Nothing was changed. Try again."], tone: "stale", agendaLabel: null };
    case "decision":
      return { headline: "Today", lines: [], tone: "quiet", agendaLabel: "Today" };
  }
}
