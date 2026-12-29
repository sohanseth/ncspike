// The single-adult pilot (assignment 06, Claude Code): the phone's private record of what changes today, and the only
// code allowed to change it. Screens read the views made by ./pilot-views.ts and send contract intents here.
//
// One record per dated occurrence ("maya-drama@2027-01-12"), with one revision that Today, Week and Activity all show.
// A message can supply facts but authorises nothing: the parent reviews, corrects, prepares a message, shares it
// themselves and notes what they heard. Returning from the share sheet records an attempt, never a delivery.
//
// Pure functions: no network, files, messages or credentials. The private store, the share sheet and reminders are
// passed in by ./pilot-device.ts. The message's own words stay in this state (the private vault) and never reach a
// draft, a reminder or an Activity line. Made-up data only in tests and the example.
import type { Found } from "@/lib/reader/family-engine";
import type {
  ActionKind,
  ActivityEntry,
  Correction,
  Field,
  Intent,
  IntentResult,
  ManualCheck,
} from "./contract-v1";
import { BEFORE, PLACE, addDays, clock12, messageId, stems, to24, weekdayOf } from "./offline";

export const PILOT_VERSION = "pilot/1" as const;
export const DECIDE_LEAD_MIN = 60; // the decide-by reminder: an hour before
export const FOLLOW_UP_GAP_MIN = 30; // a follow-up is never sooner than this after sharing

// ------------------------------------------------------------------------------------------------- types
export interface PilotSeries {
  id: string;
  title: string; // "Drama club"
  child: string | null; // a saved child's first name; null for the adult themselves
  weekdays: number[]; // 0 Monday … 6 Sunday
  time: string; // HH:mm, when it ends (collection)
  place: string | null;
  origin: "your_week" | "example";
}
export interface PilotSource {
  id: string; // the same text gets the same id
  kind: "shared" | "pasted" | "photo" | "example";
  label: string; // "Oakfield Primary", as the parent knows it
  text: string; // private evidence: stays in the vault
  receivedAt: string | null;
  addedAt: string;
}
export interface Slot {
  date: string;
  time: string | null;
}
export interface PilotChange {
  kind: "moved" | "cancelled" | "added";
  before: Slot | null;
  after: Slot | null;
}
export interface PilotDraft {
  state: "none" | "prepared" | "handed_to_share" | "stale";
  text: string | null;
  includes: ("person" | "time" | "date" | "place")[];
  recipientLabel: string | null; // typed by the parent, never suggested
  forRevision: number | null;
  preparedAt: string | null;
  handedAt: string | null;
  shareOutcome: "unknown" | "cancelled" | null;
}
export interface PilotResolution {
  choice: "open" | "self" | "arranged" | "not_needed" | "dismissed";
  basis: "your_choice" | "your_note" | null;
  at: string | null;
  forRevision: number | null;
}
export interface PilotPending {
  revision: number;
  change: PilotChange; // from the current slot to the new one
  place: string | null;
  sourceId: string;
  reason: string | null;
  quote: string;
  uncertain: Partial<Record<Field, string>>;
  whoOptions?: string[] | null;
}
export interface PilotOccurrence {
  id: string;
  seriesId: string | null;
  date: string;
  kind: "event" | "deadline" | "closure";
  title: string; // the card's words: "Maya's pickup"
  rowTitle: string; // the agenda's words: "Maya · pickup"
  personLabel: string | null;
  shareName: string | null; // the name the parent approved for messages (their own child's first name)
  revision: number; // 1: as the series says
  slot: Slot;
  place: string | null;
  usual: { time: string | null; place: string | null } | null; // the series' own details
  change: PilotChange | null;
  reason: string | null; // the message's words (owner only)
  quote: string | null;
  sourceId: string | null;
  uncertain: Partial<Record<Field, string>>;
  corrections: Correction[];
  draft: PilotDraft;
  check: ManualCheck | null;
  resolution: PilotResolution;
  pending: PilotPending | null;
  undo: {
    resolution: PilotResolution;
    check: ManualCheck | null;
    what: string;
    forRevision: number;
  } | null;
  /** On a weekly thing's usual day, after the parent moved that session to another day: the occurrence it moved to.
   *  The usual day then shows "moved to Thu 14 Jan" instead of its usual time. */
  movedTo?: string | null;
  /** B5: the message matched more than one weekly thing by time alone and named none of them. These are the
   *  candidates' series ids. Until the parent picks one (Change → name), the card names nobody, and Prepare message
   *  and I'll collect stay blocked. */
  whoOptions?: string[] | null;
}
export interface ReviewItem {
  id: string;
  sourceId: string;
  found: Found;
  status: "waiting" | "added" | "skipped";
}
export interface PlannedReminder {
  id: string; // "nc.today.<occurrence>.<kind>"
  occurrenceId: string;
  kind: "decide_by" | "follow_up";
  at: string; // the phone's local time, "2027-01-12T14:15"
  forRevision: number;
  label: string; // only the approved name and time: no message text
}
export interface PilotState {
  version: typeof PILOT_VERSION;
  context: string; // whose space this is on the phone: "device", or "account-…" while signed in
  people: string[];
  series: PilotSeries[];
  overrides: Record<string, { time?: string; place?: string; title?: string }>; // "every week" corrections
  sources: PilotSource[];
  occurrences: Record<string, PilotOccurrence>;
  review: ReviewItem[];
  activity: ActivityEntry[]; // newest first; never the message's words
  actions: string[]; // action ids already applied
  reminders: PlannedReminder[]; // what is set now
  seq: number;
}
export interface Ctx {
  now: string; // ISO instant
  timeZone: string;
  remindersAllowed: boolean;
}
export type Result = { state: PilotState; result: IntentResult };

// ------------------------------------------------------------------------------------------------- time
const DAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const MONTHS =
  "January February March April May June July August September October November December".split(
    " ",
  );
export function localOf(iso: string, timeZone: string): { date: string; time: string } {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(iso));
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return {
    date: `${get("year")}-${get("month")}-${get("day")}`,
    time: `${get("hour")}:${get("minute")}`,
  };
}
/** A local wall time in `timeZone` as a UTC instant. */
export function utcOf(date: string, time: string, timeZone: string): string {
  const guess = Date.parse(`${date}T${time}:00Z`);
  let t = guess;
  for (let i = 0; i < 2; i++) {
    const l = localOf(new Date(t).toISOString(), timeZone);
    const shown = Date.parse(`${l.date}T${l.time}:00Z`);
    t += guess - shown;
  }
  return new Date(t).toISOString().replace(".000Z", "Z");
}
const nowLocal = (c: Ctx) => {
  const l = localOf(c.now, c.timeZone);
  return `${l.date}T${l.time}`;
};
export const todayOf = (c: Ctx) => localOf(c.now, c.timeZone).date;
function shift(date: string, time: string, minutes: number): string {
  const [h, m] = time.split(":").map(Number);
  let t = h * 60 + m + minutes,
    d = date;
  while (t < 0) {
    t += 1440;
    d = addDays(d, -1);
  }
  while (t >= 1440) {
    t -= 1440;
    d = addDays(d, 1);
  }
  return `${d}T${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
}
export function dayPhrase(date: string, today: string): string {
  if (date === today) return "today";
  if (date === addDays(today, 1)) return "tomorrow";
  return `on ${DAY_NAMES[weekdayOf(date)]} ${Number(date.slice(8))} ${MONTHS[Number(date.slice(5, 7)) - 1]}`;
}
const minutesOf = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
const FIELD_WORD: Record<Field, string> = {
  date: "date",
  time: "time",
  place: "place",
  person: "name",
  title: "title",
};

// ------------------------------------------------------------------------------------------------- state
export function emptyPilot(context = "device"): PilotState {
  return {
    version: PILOT_VERSION,
    context,
    people: [],
    series: [],
    overrides: {},
    sources: [],
    occurrences: {},
    review: [],
    activity: [],
    actions: [],
    reminders: [],
    seq: 0,
  };
}
/** Whose space is open: the phone's own when nobody is signed in, else one per account (its id is never stored). */
export function contextFor(userId: string | null | undefined): string {
  if (!userId) return "device";
  return `account-${messageId(`account|${userId}`).slice(2)}`;
}
/** The parent's children and weekly things from Your week, plus the example if it is on. "Every week" corrections
 *  made here are kept on top. */
export function withSeries(
  s: PilotState,
  people: string[],
  fromYourWeek: PilotSeries[],
): PilotState {
  const example = s.series.filter((x) => x.origin === "example");
  const examplePeople = example.map((x) => x.child).filter((c): c is string => !!c);
  return {
    ...s,
    people: [...new Set([...people, ...examplePeople])],
    series: [...fromYourWeek, ...example],
  };
}
/** The made-up week for trying the pilot: Maya's drama club on today's weekday at 4:00 pm. */
export function withExample(s: PilotState, today: string): PilotState {
  if (s.series.some((x) => x.origin === "example")) return s;
  return withSeries(
    {
      ...s,
      series: [
        ...s.series,
        {
          id: "example-maya-drama",
          title: "Drama club",
          child: "Maya",
          weekdays: [weekdayOf(today)],
          time: "16:00",
          place: "Oakfield Primary",
          origin: "example",
        },
      ],
    },
    s.people,
    s.series.filter((x) => x.origin === "your_week"),
  );
}
export const EXAMPLE_NOTICE =
  "Drama club is cancelled today. Please collect children at the main gate at 3:15 pm instead of 4:00 pm. Next week is unchanged.";
export const EXAMPLE_CORRECTION =
  "Correction: drama club is cancelled today. Please collect children at the main gate at 3:30 pm instead of 4:00 pm. Next week is unchanged.";

function seriesOf(s: PilotState, id: string | null): PilotSeries | null {
  if (!id) return null;
  const x = s.series.find((y) => y.id === id);
  if (!x) return null;
  const o = s.overrides[id] || {};
  return { ...x, time: o.time ?? x.time, place: o.place ?? x.place, title: o.title ?? x.title };
}
/** How a weekly thing is offered when the parent has to choose: "Maya · drama club". */
export const whoLabel = (x: PilotSeries) => names(x, false).rowTitle;
/** While B5's question is open the card names no child and no activity. */
const unnamed = (pickup: boolean) =>
  pickup
    ? { title: "A pickup", rowTitle: "Who? · pickup" }
    : { title: "One of your weekly things", rowTitle: "Who? · weekly thing" };
function names(x: PilotSeries, pickup: boolean): { title: string; rowTitle: string } {
  const what = pickup ? "pickup" : lower(x.title);
  return x.child
    ? { title: `${x.child}'s ${what}`, rowTitle: `${x.child} · ${what}` }
    : { title: pickup ? "Your pickup" : `Your ${what}`, rowTitle: cap(what) };
}
const freshDraft = (): PilotDraft => ({
  state: "none",
  text: null,
  includes: [],
  recipientLabel: null,
  forRevision: null,
  preparedAt: null,
  handedAt: null,
  shareOutcome: null,
});
const openResolution = (): PilotResolution => ({
  choice: "open",
  basis: null,
  at: null,
  forRevision: null,
});

/** The occurrence as stored, or as its series says (revision 1) if nothing has touched it. */
export function occurrenceOf(s: PilotState, seriesId: string, date: string): PilotOccurrence {
  const id = `${seriesId}@${date}`;
  if (s.occurrences[id]) return s.occurrences[id];
  const x = seriesOf(s, seriesId)!;
  return {
    id,
    seriesId,
    date,
    kind: "event",
    ...names(x, false),
    personLabel: x.child,
    shareName: x.child,
    revision: 1,
    slot: { date, time: x.time },
    place: x.place,
    usual: { time: x.time, place: x.place },
    change: null,
    reason: null,
    quote: null,
    sourceId: null,
    uncertain: {},
    corrections: [],
    draft: freshDraft(),
    check: null,
    resolution: openResolution(),
    pending: null,
    undo: null,
  };
}
const pristine = (o: PilotOccurrence) =>
  !o.change &&
  !o.corrections.length &&
  o.draft.state === "none" &&
  !o.check &&
  o.resolution.choice === "open";

function log(
  s: PilotState,
  c: Ctx,
  kind: ActivityEntry["kind"],
  summary: string,
  occ: PilotOccurrence | null,
  by: ActivityEntry["by"],
): PilotState {
  const seq = s.seq + 1;
  const entry: ActivityEntry = {
    id: `act-${seq}`,
    at: c.now,
    kind,
    occurrenceId: occ?.id ?? null,
    revision: occ?.revision ?? null,
    summary,
    by,
  };
  return { ...s, seq, activity: [entry, ...s.activity] };
}
const put = (s: PilotState, o: PilotOccurrence): PilotState => ({
  ...s,
  occurrences: { ...s.occurrences, [o.id]: o },
});

// ------------------------------------------------------------------------------------------------- reading
interface Linked {
  series: PilotSeries;
  date: string;
  cancelled: boolean;
  time: string | null;
  before: string | null;
  place: string | null;
  reason: string | null;
  quote: string;
  uncertain: Partial<Record<Field, string>>;
  whoOptions: string[];
}
/** What the reader found, linked to the parent's own weekly things. The rest waits for review. */
export function link(found: Found[], s: PilotState): { linked: Linked[]; rest: Found[] } {
  const byDate = new Map<string, Found[]>();
  const rest: Found[] = [];
  for (const f of found) {
    if (f.type === "weekly" || !f.date) rest.push(f);
    else byDate.set(f.date, [...(byDate.get(f.date) || []), f]);
  }
  const linked: Linked[] = [];
  for (const [date, items] of byDate) {
    const closures = items.filter((f) => f.type === "closure");
    const timed = items.filter((f) => f.type === "event" && to24(f.time));
    const before = to24(timed.map((f) => BEFORE.exec(f.quote)?.[1]).find(Boolean));
    const words = stems(items.map((f) => `${f.title} ${f.quote}`).join(" "));
    const all = s.series.map((x) => seriesOf(s, x.id)!);
    const named = all.find((x) => [...stems(x.title)].some((w) => words.has(w)));
    // B5: matched by time alone. With more than one weekly thing at that time, the message could mean any of them.
    const byTime = before
      ? all.filter((x) => x.time === before && x.weekdays.includes(weekdayOf(date)))
      : [];
    const series = named || byTime[0];
    if (!series || (!closures.length && !timed.length)) {
      rest.push(...items);
      continue;
    }
    const pickup = timed.find((f) => PLACE.test(f.quote)) || timed[0];
    const times = [...new Set(timed.map((f) => to24(f.time)))];
    const uncertain: Partial<Record<Field, string>> = {};
    if (!series.weekdays.includes(weekdayOf(date)))
      uncertain.date = `${series.title} isn't on ${DAY_NAMES[weekdayOf(date)]}s. Which day does the message mean?`;
    if (before && before !== series.time)
      uncertain.time = `The message says instead of ${clock12(before)}; you have ${clock12(series.time)}.`;
    if (times.length > 1)
      uncertain.time = `The message gives ${times.map((t) => clock12(t!)).join(" and ")}. Which is right?`;
    const whoOptions = !named && byTime.length > 1 ? byTime.map((x) => x.id) : [];
    if (whoOptions.length)
      uncertain.person = `${byTime.length} of your weekly things are at ${clock12(before!)} on ${
        DAY_NAMES[weekdayOf(date)]
      }s: ${byTime.map(whoLabel).join(" and ")}. The message names neither. Which one does it mean?`;
    linked.push({
      series,
      date,
      cancelled: closures.length > 0,
      time: pickup ? to24(pickup.time) : null,
      before,
      place: pickup ? PLACE.exec(pickup.quote)?.[1].toLowerCase() || null : null,
      reason: closures[0]?.quote ?? pickup?.quote ?? null,
      quote: [...new Set([...closures, ...(pickup ? [pickup] : [])].map((f) => f.quote))].join(" "),
      uncertain,
      whoOptions,
    });
  }
  return { linked, rest };
}

function changeSummary(o: PilotOccurrence): string {
  if (o.change?.kind === "moved" && o.slot.time)
    return `${o.title} moved to ${clock12(o.slot.time)}`;
  if (o.change?.kind === "cancelled") return `${o.title} is cancelled`;
  return o.title;
}

/** A message the parent added (pasted, shared or photographed). The same message again changes nothing. A message
 *  about something already changed, decided or shared waits as a revision for the parent to review. */
export function addMessage(
  s: PilotState,
  input: { text: string; kind: PilotSource["kind"]; label: string; receivedAt?: string | null },
  found: Found[],
  c: Ctx,
): { state: PilotState; outcome: "added" | "duplicate" | "nothing" } {
  const id = messageId(input.text);
  const label = input.label.trim().slice(0, 60) || "a message";
  const known = s.sources.find((x) => x.id === id);
  if (known)
    return {
      state: log(
        s,
        c,
        "duplicate_ignored",
        `Ignored a second copy of the ${known.label} message`,
        null,
        "app",
      ),
      outcome: "duplicate",
    };
  const source: PilotSource = {
    id,
    kind: input.kind,
    label,
    text: input.text,
    receivedAt: input.receivedAt ?? null,
    addedAt: c.now,
  };
  let next: PilotState = { ...s, sources: [...s.sources, source] };
  const { linked, rest } = link(found, next);
  const lines: string[] = [];
  for (const l of linked) {
    const occ = occurrenceOf(next, l.series.id, l.date);
    const after: Slot = { date: l.date, time: l.time ?? occ.slot.time };
    const pickup = l.cancelled && !!l.time;
    const change: PilotChange = l.time
      ? { kind: "moved", before: { date: l.date, time: occ.usual?.time ?? occ.slot.time }, after }
      : {
          kind: "cancelled",
          before: { date: l.date, time: occ.usual?.time ?? occ.slot.time },
          after: null,
        };
    const same =
      occ.change &&
      occ.slot.time === after.time &&
      (l.place ?? occ.place) === occ.place &&
      (occ.change.kind === "cancelled") === (change.kind === "cancelled");
    if (same) {
      next = log(
        next,
        c,
        "duplicate_ignored",
        `Says what you already have for ${occ.title}`,
        occ,
        "app",
      );
      continue;
    }
    if (!pristine(occ)) {
      const pending: PilotPending = {
        revision: occ.revision + 1,
        change: { ...change, before: occ.slot },
        place: l.place,
        sourceId: id,
        reason: l.reason,
        quote: l.quote,
        uncertain: l.uncertain,
        whoOptions: l.whoOptions.length ? l.whoOptions : null,
      };
      const waiting = { ...occ, pending };
      next = put(next, waiting);
      const t = change.after?.time ? clock12(change.after.time) : "it's cancelled";
      next = log(
        next,
        c,
        "revision_received",
        `A newer message from ${label} says ${t}: waiting for you to review it`,
        waiting,
        "message",
      );
      continue;
    }
    const who = l.whoOptions.length > 0;
    const changed: PilotOccurrence = {
      ...occ,
      kind: "event",
      ...(who ? unnamed(pickup) : names(l.series, pickup)),
      ...(who ? { personLabel: null, shareName: null, whoOptions: l.whoOptions } : {}),
      revision: occ.revision + 1,
      slot: after,
      place: l.place ?? occ.place,
      change,
      reason: l.reason,
      quote: l.quote,
      sourceId: id,
      uncertain: l.uncertain,
    };
    next = put(next, changed);
    lines.push(changeSummary(changed));
  }
  for (const f of rest)
    next = {
      ...next,
      review: [
        ...next.review,
        { id: `rev-${id}-${next.review.length}`, sourceId: id, found: f, status: "waiting" },
      ],
    };
  const what = lines.length
    ? `: ${lines.join("; ")}`
    : rest.length
      ? `: ${rest.length} to check`
      : "";
  const firstChanged = linked.length
    ? (next.occurrences[`${linked[0].series.id}@${linked[0].date}`] ?? null)
    : null;
  next = log(next, c, "notice_added", `Added a message from ${label}${what}`, firstChanged, "you");
  next = syncReminders(next, c);
  return { state: next, outcome: linked.length || rest.length ? "added" : "nothing" };
}

/** Add or skip something found that isn't one of the parent's weekly things. */
export function reviewItem(
  s: PilotState,
  itemId: string,
  choice: "add" | "skip",
  c: Ctx,
): PilotState {
  const item = s.review.find((r) => r.id === itemId && r.status === "waiting");
  if (!item) return s;
  let next: PilotState = {
    ...s,
    review: s.review.map((r) =>
      r.id === itemId ? { ...r, status: choice === "add" ? "added" : "skipped" } : r,
    ),
  };
  if (choice === "skip")
    return log(next, c, "decided", `You skipped “${item.found.title}”`, null, "you");
  if (!item.found.date) return s; // the date must be set first
  const f = item.found;
  const time = to24(f.time);
  const occ: PilotOccurrence = {
    id: `one:${item.id}@${f.date}`,
    seriesId: null,
    date: f.date,
    kind: f.type === "forward" ? "deadline" : f.type === "closure" ? "closure" : "event",
    title: f.child ? `${f.child}: ${lower(f.title)}` : f.title,
    rowTitle: f.child ? `${f.child} · ${lower(f.title)}` : f.title,
    personLabel: f.child || null,
    shareName: f.child || null,
    revision: 1,
    slot: { date: f.date, time },
    place: null,
    usual: null,
    change: { kind: "added", before: null, after: { date: f.date, time } },
    reason: f.quote,
    quote: f.quote,
    sourceId: item.sourceId,
    uncertain: {},
    corrections: [],
    draft: freshDraft(),
    check: null,
    resolution: openResolution(),
    pending: null,
    undo: null,
  };
  next = put(next, occ);
  next = log(next, c, "decided", `You added “${f.title}”`, occ, "you");
  return syncReminders(next, c);
}

// ------------------------------------------------------------------------------------------------- actions
interface Allowed {
  kind: ActionKind;
  disabledReason: string | null;
}
const firstUncertain = (o: PilotOccurrence) => Object.keys(o.uncertain)[0] as Field | undefined;

/** What the parent may do now. The same list is shown and enforced: anything else is refused. */
export function actionsFor(o: PilotOccurrence): Allowed[] {
  const ok = (...kinds: ActionKind[]) => kinds.map((kind) => ({ kind, disabledReason: null }));
  if (o.pending) return ok("review_revision", "open_source");
  if (o.movedTo) return ok("open_source");
  if (o.resolution.choice === "dismissed") return ok("undo", "open_source");
  if (o.resolution.choice === "self" || o.resolution.choice === "arranged")
    return ok("undo", "open_source", "correct");
  const current = o.draft.forRevision === o.revision;
  if (o.draft.state === "prepared" && current)
    return ok("share_draft", "discard_draft", "confirm_self", "open_source");
  if (o.draft.state === "handed_to_share" && current)
    return [
      ...ok("record_check", "prepare_draft", "confirm_self", "open_source"),
      ...(o.undo ? ok("undo") : []),
    ];
  const unsure = firstUncertain(o);
  const why = o.whoOptions?.length
    ? "Choose which one it's for first"
    : unsure
      ? `Set the ${FIELD_WORD[unsure]} first`
      : null;
  const blocked = why ?? (!o.slot.time ? "Set the time first" : null);
  return [
    { kind: "prepare_draft", disabledReason: blocked },
    { kind: "confirm_self", disabledReason: why },
    ...ok("correct", "open_source", "dismiss"),
    ...(o.undo ? ok("undo") : []),
  ];
}

/** The message the parent may share: the approved name, the time, the day and the place, and nothing else. Never the
 *  message's words, the calendar, the reason or anyone's availability. */
export function draftFor(o: PilotOccurrence, today: string): Pick<PilotDraft, "text" | "includes"> {
  const t = o.slot.time ? clock12(o.slot.time) : null;
  const day = dayPhrase(o.slot.date, today);
  const place = o.place
    ? /^(the|a|an)\b/i.test(o.place) || /^[A-Z]/.test(o.place)
      ? o.place
      : `the ${o.place}`
    : null;
  if (o.shareName && o.kind === "event") {
    const pick = o.title.endsWith("pickup");
    const text = pick
      ? `${o.shareName} needs collecting at ${t} ${day}${place ? ` from ${place}` : ""}.`
      : `${o.shareName}'s ${o.rowTitle.split(" · ")[1] ?? "plans"} is at ${t} ${day}${place ? `, ${place}` : ""}.`;
    return { text, includes: ["person", "time", "date", ...(place ? (["place"] as const) : [])] };
  }
  return {
    text: `${o.rowTitle} is at ${t} ${day}${place ? `, ${place}` : ""}.`,
    includes: ["time", "date", ...(place ? (["place"] as const) : [])],
  };
}

/** Follow up three hours before, on the hour, and not within 30 minutes of sharing; none if that leaves no time. */
export function followUpAt(o: PilotOccurrence, handedLocal: string): string | null {
  if (!o.slot.time) return null;
  const three = shift(o.slot.date, o.slot.time, -180);
  const onHour = `${three.slice(0, 14)}00`;
  const earliest = shift(handedLocal.slice(0, 10), handedLocal.slice(11, 16), FOLLOW_UP_GAP_MIN);
  const at = onHour > earliest ? onHour : earliest;
  const decide = shift(o.slot.date, o.slot.time, -DECIDE_LEAD_MIN);
  return at < decide ? at : null;
}

/** The reminders this occurrence should have now. */
export function plannedFor(o: PilotOccurrence, s: PilotState, c: Ctx): PlannedReminder[] {
  if (
    !o.change ||
    o.movedTo ||
    o.resolution.choice === "dismissed" ||
    o.resolution.choice === "not_needed" ||
    !o.slot.time
  )
    return [];
  const out: PlannedReminder[] = [];
  const t = clock12(o.slot.time);
  const at = shift(o.slot.date, o.slot.time, -DECIDE_LEAD_MIN);
  const collecting = o.resolution.choice === "self" && o.personLabel;
  out.push({
    id: `nc.today.${o.id}.decide_by`,
    occurrenceId: o.id,
    kind: "decide_by",
    at,
    forRevision: o.revision,
    label: collecting
      ? `Collect ${o.personLabel} at ${t}`
      : `${o.title} is at ${t}${at.slice(0, 10) === o.slot.date ? " today" : ""}`,
  });
  const handed =
    o.draft.state === "handed_to_share" && o.draft.forRevision === o.revision && o.draft.handedAt;
  const answered =
    o.check &&
    !o.check.stale &&
    (o.check.statement === "helper_agreed" || o.check.statement === "helper_declined");
  if (handed && !answered && o.resolution.choice === "open") {
    const when = followUpAt(
      o,
      `${localOf(o.draft.handedAt!, c.timeZone).date}T${localOf(o.draft.handedAt!, c.timeZone).time}`,
    );
    if (when)
      out.push({
        id: `nc.today.${o.id}.follow_up`,
        occurrenceId: o.id,
        kind: "follow_up",
        at: when,
        forRevision: o.revision,
        label: o.draft.recipientLabel
          ? `Check whether ${o.draft.recipientLabel} replied`
          : `Check for a reply about ${o.title}`,
      });
  }
  void s;
  return out;
}

/** Work out every reminder again; record what was set, moved or cancelled. Obsolete ones are simply not in the new
 *  list: the device replaces all of the pilot's reminders with this list. */
export function syncReminders(s: PilotState, c: Ctx): PilotState {
  const now = nowLocal(c);
  const want = c.remindersAllowed
    ? Object.values(s.occurrences)
        .flatMap((o) => plannedFor(o, s, c))
        .filter((r) => r.at > now)
    : [];
  let next = s;
  const occ = (r: PlannedReminder) => s.occurrences[r.occurrenceId] ?? null;
  for (const old of s.reminders) {
    const still = want.find((w) => w.id === old.id);
    if (!still && old.at > now)
      next = log(
        next,
        c,
        "reminder_cancelled",
        `Cancelled the ${clock12(old.at.slice(11))} reminder`,
        occ(old),
        "app",
      );
  }
  for (const w of want) {
    const old = s.reminders.find((r) => r.id === w.id);
    if (!old)
      next = log(
        next,
        c,
        "reminder_scheduled",
        `Reminder set for ${clock12(w.at.slice(11))}: ${w.label}`,
        occ(w),
        "app",
      );
    else if (old.at !== w.at || old.forRevision !== w.forRevision)
      next = log(
        next,
        c,
        "reminder_scheduled",
        `Reminder moved to ${clock12(w.at.slice(11))}: ${w.label}`,
        occ(w),
        "app",
      );
  }
  return { ...next, reminders: want };
}

/** The notifications to hand the device: the approved name and time only. */
export function notificationsFor(
  s: PilotState,
): { id: string; at: string; title: string; body: string }[] {
  return s.reminders.map((r) => ({
    id: r.id,
    at: r.at,
    title: r.label,
    body: "Open Today for details.",
  }));
}

const refuse = (
  s: PilotState,
  reason: Extract<IntentResult, { ok: false }>["reason"],
  o: PilotOccurrence | null,
): Result => ({
  state: s,
  result: { ok: false, reason, currentRevision: o?.revision ?? null },
});

function validCorrection(
  field: Field,
  value: string,
  today: string,
  people: string[],
): string | null {
  const v = value.trim();
  if (field === "time")
    return /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? null : "Use a time like 15:15.";
  if (field === "date")
    return /^\d{4}-\d{2}-\d{2}$/.test(v) &&
      Math.abs(Date.parse(v) - Date.parse(today)) <= 366 * 864e5
      ? null
      : "Pick a day within a year.";
  if (field === "person")
    return v === "" || people.includes(v) ? null : "Pick one of your children, or nobody.";
  if (field === "title") return v && v.length <= 80 ? null : "Use up to 80 characters.";
  return v.length <= 80 ? null : "Use up to 80 characters.";
}

/** Invalidate what rested on the old details: a draft and a note go stale; a choice made for the old time reopens. */
function invalidate(o: PilotOccurrence, reopen: boolean): PilotOccurrence {
  const draft =
    o.draft.state === "prepared" || o.draft.state === "handed_to_share"
      ? { ...o.draft, state: "stale" as const }
      : o.draft;
  const check = o.check ? { ...o.check, stale: true } : null;
  const resolution = reopen && o.resolution.choice !== "open" ? openResolution() : o.resolution;
  return { ...o, draft, check, resolution, undo: null };
}

/** Apply one intent from a screen. A repeated action id, a stale revision or an action not offered is refused. */
export function applyIntent(s: PilotState, intent: Intent, c: Ctx): Result {
  const o = s.occurrences[intent.occurrenceId] ?? null;
  if (s.actions.includes(intent.actionId)) return refuse(s, "duplicate", o);
  if (!o) return refuse(s, "invalid", null);
  if (intent.expectedRevision !== o.revision) return refuse(s, "stale_revision", o);
  const allowed = actionsFor(o).find((a) => a.kind === intent.kind);
  if (!allowed || allowed.disabledReason) return refuse(s, "not_permitted", o);
  const today = todayOf(c);
  const done = (next: PilotState, occ: PilotOccurrence): Result => {
    const withAction = { ...next, actions: [...next.actions, intent.actionId] };
    return { state: syncReminders(withAction, c), result: { ok: true, revision: occ.revision } };
  };
  const snapshot = (what: string) => ({
    resolution: o.resolution,
    check: o.check,
    what,
    forRevision: o.revision,
  });

  switch (intent.kind) {
    case "open_source":
      return { state: s, result: { ok: true, revision: o.revision } };

    case "prepare_draft": {
      const d = draftFor(o, today);
      const occ = {
        ...o,
        draft: {
          ...freshDraft(),
          ...d,
          state: "prepared" as const,
          forRevision: o.revision,
          preparedAt: c.now,
        },
      };
      return done(
        log(put(s, occ), c, "draft_prepared", `Prepared a message about ${o.title}`, occ, "you"),
        occ,
      );
    }
    case "discard_draft": {
      const occ = { ...o, draft: freshDraft() };
      return done(
        log(put(s, occ), c, "decided", `You discarded the message about ${o.title}`, occ, "you"),
        occ,
      );
    }
    case "share_draft": {
      if (intent.shareResult !== "handed" && intent.shareResult !== "cancelled")
        return refuse(s, "invalid", o);
      if (intent.shareResult === "cancelled") {
        const occ = { ...o, draft: { ...o.draft, shareOutcome: "cancelled" as const } };
        return done(
          log(
            put(s, occ),
            c,
            "share_cancelled",
            "You closed the share sheet without sharing",
            occ,
            "you",
          ),
          occ,
        );
      }
      const recipient = intent.recipient?.trim().slice(0, 40) || null;
      const occ = {
        ...o,
        draft: {
          ...o.draft,
          state: "handed_to_share" as const,
          handedAt: c.now,
          shareOutcome: "unknown" as const,
          recipientLabel: recipient,
        },
      };
      return done(
        log(
          put(s, occ),
          c,
          "handed_to_share",
          `Passed a message about ${o.title} to your share sheet`,
          occ,
          "you",
        ),
        occ,
      );
    }
    case "record_check": {
      const st = intent.check?.statement;
      const helper = intent.check?.helperLabel?.trim().slice(0, 40) || null;
      if (!st) return refuse(s, "invalid", o);
      if ((st === "helper_agreed" || st === "helper_declined") && !helper)
        return refuse(s, "invalid", o);
      const check: ManualCheck = {
        provenance: "parent_statement",
        statement: st,
        helperLabel: helper,
        at: c.now,
        forRevision: o.revision,
        stale: false,
      };
      const resolution: PilotResolution =
        st === "helper_agreed"
          ? { choice: "arranged", basis: "your_note", at: c.now, forRevision: o.revision }
          : o.resolution;
      const said = {
        time_confirmed: "the time is right",
        helper_agreed: `${helper} agreed`,
        helper_declined: `${helper} can't`,
        no_reply_yet: "no reply yet",
      }[st];
      const occ = { ...o, check, resolution, undo: snapshot(said) };
      let next = log(
        put(s, occ),
        c,
        "manual_check",
        `You noted: ${said}. This is your note, not a reply I can see.`,
        occ,
        "you",
      );
      if (st === "helper_agreed")
        next = log(next, c, "decided", `${o.title}: arranged, by your note`, occ, "you");
      return done(next, occ);
    }
    case "confirm_self": {
      const occ = {
        ...o,
        resolution: {
          choice: "self" as const,
          basis: "your_choice" as const,
          at: c.now,
          forRevision: o.revision,
        },
        undo: snapshot("your choice"),
      };
      const t = o.slot.time ? ` at ${clock12(o.slot.time)}` : "";
      const words =
        o.personLabel && o.kind === "event"
          ? `You're collecting ${o.personLabel}${t}`
          : `You're handling ${o.title}${t}`;
      return done(log(put(s, occ), c, "decided", words, occ, "you"), occ);
    }
    case "dismiss": {
      const occ = {
        ...o,
        resolution: {
          choice: "dismissed" as const,
          basis: "your_choice" as const,
          at: c.now,
          forRevision: o.revision,
        },
        undo: snapshot("dismissed"),
      };
      return done(log(put(s, occ), c, "decided", `You dismissed ${o.title}`, occ, "you"), occ);
    }
    case "undo": {
      if (!o.undo || o.undo.forRevision !== o.revision) return refuse(s, "not_permitted", o);
      const occ = { ...o, resolution: o.undo.resolution, check: o.undo.check, undo: null };
      return done(log(put(s, occ), c, "undone", `You undid: ${o.undo.what}`, occ, "you"), occ);
    }
    case "review_revision": {
      const p = o.pending!;
      const after = p.change.after;
      const occ: PilotOccurrence = {
        ...invalidate(o, true),
        revision: p.revision,
        slot: after ?? o.slot,
        place: p.place ?? o.place,
        change: after
          ? {
              kind: "moved",
              before: { date: o.date, time: o.usual?.time ?? o.change?.before?.time ?? null },
              after,
            }
          : { kind: "cancelled", before: o.slot, after: null },
        reason: p.reason ?? p.quote,
        quote: p.quote,
        sourceId: p.sourceId,
        uncertain: p.uncertain,
        pending: null,
        movedTo: null,
        ...(p.whoOptions?.length
          ? {
              ...unnamed(/pickup/i.test(o.title)),
              personLabel: null,
              shareName: null,
              whoOptions: p.whoOptions,
            }
          : {}),
      };
      const t = after?.time ? clock12(after.time) : "cancelled";
      return done(
        log(
          put(s, occ),
          c,
          "revision_accepted",
          `You reviewed the newer message: ${o.title} now ${t}`,
          occ,
          "you",
        ),
        occ,
      );
    }
    case "correct": {
      const k = intent.correction;
      if (!k) return refuse(s, "invalid", o);
      const choosingWho = k.field === "person" && !!o.whoOptions?.length;
      const whoSeries = choosingWho
        ? o
            .whoOptions!.map((id) => seriesOf(s, id))
            .find((x) => x && whoLabel(x) === k.value.trim())
        : undefined;
      if (choosingWho ? !whoSeries : validCorrection(k.field, k.value, today, s.people))
        return refuse(s, "invalid", o);
      if (k.scope === "series" && !o.seriesId) return refuse(s, "invalid", o);
      const v = k.value.trim();
      const before =
        k.field === "time"
          ? o.slot.time
          : k.field === "date"
            ? o.date
            : k.field === "place"
              ? o.place
              : k.field === "person"
                ? o.personLabel
                : o.title;
      const moved = k.field === "time" || k.field === "date";
      let occ: PilotOccurrence = invalidate({ ...o, revision: o.revision + 1 }, moved);
      if (k.field === "time") occ = { ...occ, slot: { ...occ.slot, time: v } };
      if (k.field === "place") occ = { ...occ, place: v || null };
      if (k.field === "title")
        occ = {
          ...occ,
          title: v,
          rowTitle: occ.personLabel ? `${occ.personLabel} · ${lower(v)}` : v,
        };
      if (k.field === "person" && !choosingWho)
        occ = { ...occ, personLabel: v || null, shareName: v || null };
      let next = s;
      if (choosingWho && whoSeries) {
        // B5: the parent picked which weekly thing the message meant. The change moves onto that one; the one it was
        // first filed under goes back to its usual details.
        const id = `${whoSeries.id}@${o.date}`;
        const there = s.occurrences[id];
        if (id !== o.id && there && !pristine(there)) return refuse(s, "invalid", o);
        const rest = { ...s.occurrences };
        delete rest[o.id];
        next = { ...s, occurrences: rest };
        const base = occurrenceOf({ ...s, occurrences: {} }, whoSeries.id, o.date);
        occ = {
          ...occ,
          id,
          seriesId: whoSeries.id,
          ...names(whoSeries, /pickup/i.test(o.title)),
          personLabel: whoSeries.child,
          shareName: whoSeries.child,
          usual: base.usual,
          change: occ.change
            ? { ...occ.change, before: { date: o.date, time: base.usual?.time ?? null } }
            : null,
          whoOptions: null,
        };
      }
      if (k.field === "date") {
        const id = o.seriesId ? `${o.seriesId}@${v}` : o.id.replace(/@\d{4}-\d{2}-\d{2}$/, `@${v}`);
        const there = s.occurrences[id];
        const ownMarker = there?.movedTo === o.id; // moving back to where it came from
        if (id !== o.id && there && !pristine(there) && !ownMarker) return refuse(s, "invalid", o);
        const rest = { ...s.occurrences };
        delete rest[o.id];
        if (id !== o.id) {
          // markers that pointed here now point to the new day; one on the new day itself goes
          for (const [mid, m] of Object.entries(rest)) {
            if (m.movedTo !== o.id) continue;
            if (mid === id) delete rest[mid];
            else rest[mid] = { ...m, movedTo: id };
          }
          // a confirmed session moved off its usual day leaves a marker there; a guessed date was only a misreading
          const x = seriesOf(s, o.seriesId);
          if (x && o.seriesId && x.weekdays.includes(weekdayOf(o.date)) && !o.uncertain.date) {
            const base = occurrenceOf({ ...s, occurrences: {} }, o.seriesId, o.date);
            rest[o.id] = {
              ...base,
              title: o.title,
              rowTitle: o.rowTitle,
              revision: o.revision + 1,
              change: {
                kind: "moved",
                before: { date: o.date, time: base.slot.time },
                after: { date: v, time: occ.slot.time },
              },
              sourceId: o.sourceId,
              quote: o.quote,
              reason: o.reason,
              resolution: {
                choice: "not_needed",
                basis: "your_choice",
                at: c.now,
                forRevision: o.revision + 1,
              },
              movedTo: id,
            };
          }
        }
        next = { ...s, occurrences: rest };
        occ = {
          ...occ,
          id,
          date: v,
          slot: { ...occ.slot, date: v },
          change: occ.change
            ? { ...occ.change, after: occ.change.after ? { ...occ.change.after, date: v } : null }
            : null,
        };
      }
      const rest = { ...occ.uncertain };
      delete rest[k.field];
      occ = {
        ...occ,
        uncertain: rest,
        corrections: [
          ...occ.corrections,
          {
            field: k.field,
            before,
            after: v || null,
            at: c.now,
            scope: k.scope,
            revision: occ.revision,
            by: "you",
          },
        ],
      };
      if (
        k.scope === "series" &&
        o.seriesId &&
        (k.field === "time" || k.field === "place" || k.field === "title")
      )
        next = {
          ...next,
          overrides: {
            ...next.overrides,
            [o.seriesId]: { ...next.overrides[o.seriesId], [k.field]: v },
          },
        };
      const scope = k.scope === "series" ? "every week" : "today only";
      next = log(
        put(next, occ),
        c,
        "corrected",
        `You changed the ${FIELD_WORD[k.field]} for ${occ.title}, ${scope}`,
        occ,
        "you",
      );
      return done(next, occ);
    }
    default:
      return refuse(s, "not_permitted", o);
  }
}

// ------------------------------------------------------------------------------------------------- deletion
/** Delete one message and everything worked out from it: changes, corrections, drafts, notes, reminders and items
 *  waiting for review. Activity keeps its own words (never the message's). If a message about it was passed to the
 *  share sheet, that copy has left the phone and can't be recalled from here. */
export function deleteSource(
  s: PilotState,
  sourceId: string,
  c: Ctx,
): { state: PilotState; sharedBeyondPhone: boolean } {
  const source = s.sources.find((x) => x.id === sourceId);
  if (!source) return { state: s, sharedBeyondPhone: false };
  let shared = false;
  const occurrences: Record<string, PilotOccurrence> = {};
  for (const o of Object.values(s.occurrences)) {
    let occ = o;
    if (occ.pending?.sourceId === sourceId) occ = { ...occ, pending: null };
    if (occ.sourceId === sourceId) {
      if (occ.draft.state === "handed_to_share" || occ.draft.handedAt) shared = true;
      if (!occ.seriesId) continue; // a one-off from this message goes entirely
      const sx = seriesOf(s, occ.seriesId);
      if (!sx || !sx.weekdays.includes(weekdayOf(occ.date))) continue; // moved to a day it doesn't meet: goes too
      const base = occurrenceOf({ ...s, occurrences: {} }, occ.seriesId, occ.date);
      occ = { ...base, revision: occ.revision + 1, pending: occ.pending }; // back to the series, never to an old revision
    }
    occurrences[occ.id] = occ;
  }
  let next: PilotState = {
    ...s,
    sources: s.sources.filter((x) => x.id !== sourceId),
    occurrences,
    review: s.review.filter((r) => r.sourceId !== sourceId),
  };
  next = log(
    next,
    c,
    "deleted",
    `You deleted a message from ${source.label} and what came from it${shared ? ". A message you passed to the share sheet can't be recalled from here" : ""}`,
    null,
    "you",
  );
  return { state: syncReminders(next, c), sharedBeyondPhone: shared };
}

/** Delete everything in this space: messages, changes, notes, Activity and reminders. Your week's own things stay
 *  where they are; the example goes. */
export function deleteEverything(s: PilotState): PilotState {
  return {
    ...emptyPilot(s.context),
    series: s.series.filter((x) => x.origin === "your_week"),
    people: s.people,
    seq: s.seq,
  };
}

// ------------------------------------------------------------------------------------------------- storage
export function serialise(s: PilotState): string {
  return JSON.stringify(s);
}
export function parse(raw: string | null, context: string): { state: PilotState; error: string } {
  if (!raw) return { state: emptyPilot(context), error: "" };
  try {
    const s = JSON.parse(raw) as PilotState;
    if (s?.version !== PILOT_VERSION || typeof s.occurrences !== "object" || s.context !== context)
      return {
        state: emptyPilot(context),
        error: "The saved Today was from another version or space, so it started again.",
      };
    return { state: s, error: "" };
  } catch {
    return {
      state: emptyPilot(context),
      error: "The saved Today couldn't be read, so it started again.",
    };
  }
}

/** Your week's weekly things with a start time, as series (read only: the pilot never writes Your week). */
export function seriesFromYourWeek(
  things: {
    id: string;
    type: string;
    title: string;
    childId: string;
    weekdays: number[];
    time: string;
  }[],
  children: { id: string; name: string }[],
  startMinutes: (t: string) => number | null,
): PilotSeries[] {
  const out: PilotSeries[] = [];
  for (const t of things) {
    if (t.type !== "weekly" || !t.weekdays.length) continue;
    const m = startMinutes(t.time);
    if (m === null) continue;
    out.push({
      id: `yw-${t.id}`,
      title: t.title,
      child: children.find((c) => c.id === t.childId)?.name ?? null,
      weekdays: t.weekdays,
      time: `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`,
      place: null,
      origin: "your_week",
    });
  }
  return out;
}
export { minutesOf };
