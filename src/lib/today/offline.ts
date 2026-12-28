// Offline proof (assignment 05, Claude Code). One shared notice changes one occurrence of a weekly series, privately,
// on the phone: read it (rules, and Apple's on-device model when this iPhone has it), link it to the series it is
// about, show the parent the evidence, let them edit and approve the time, save it, and plan one local reminder.
//
// Pure functions. Nothing here reaches the network, files, messages or credentials: storage is passed in, the model is
// passed in (the app's FoundItems plugin, which only takes text and returns proposals), and reminders come back as a
// list for the HeadsUp plugin to schedule. tests/today/offline.test.ts checks the imports stay that way.
// Made-up data only (Maya, Oakfield Primary, notice 73 from Briefs/05).
import { findInMessage, type Found, type ModelCall } from "@/lib/reader/family-engine";

export const OFFLINE_VERSION = "offline-proof/0" as const;
export const OFFLINE_KEY = "nc.offline-proof.v0";
/** The known reminder: this many minutes before the time the parent approved. */
export const REMINDER_LEAD_MIN = 60;

export type Field = "date" | "time" | "place";
export interface Series {
  id: string;
  title: string; // "Drama club"
  child: string; // from the parent's own setup, never from a guess
  weekday: number; // 0 Monday … 6 Sunday
  time: string; // HH:mm, when it ends (collection)
  place: string;
}
export interface Evidence {
  field: Field | "status" | "series";
  quote: string;
  by: "message" | "you" | "your setup";
}
export interface Change {
  cancelled: boolean;
  before: string | null; // the time the notice says it replaces ("instead of 4:00 pm"), HH:mm
  time: string | null; // the new collection time, HH:mm
  place: string | null;
}
export type FoundBy = "rules" | "model" | "rules and model" | "you";
export interface Proposal {
  id: string;
  messageId: string;
  seriesId: string;
  date: string;
  occurrenceId: string;
  baseRevision: number; // the occurrence's revision when this was read
  kind: "new" | "revision"; // a revision changes something you already approved
  change: Change;
  evidence: Evidence[];
  uncertain: Partial<Record<Field, string>>; // blocks approval until edited or confirmed
  foundBy: FoundBy;
  edits: number;
  status: "pending" | "approved" | "skipped";
}
export interface Reminder {
  state: "scheduled" | "not_permitted" | "too_late" | "none";
  at: string | null; // the phone's local time, "2027-01-12T14:15"
  forRevision: number | null;
}
export interface Occurrence {
  id: string; // "maya-drama@2027-01-12"
  seriesId: string;
  date: string;
  revision: number; // 1 = as the series says
  cancelled: boolean;
  time: string;
  place: string;
  approvedFrom: string | null; // the proposal it came from
  reminder: Reminder;
}
export type ActivityKind =
  | "notice_added"
  | "duplicate_ignored"
  | "revision_received"
  | "edited"
  | "approved"
  | "skipped"
  | "reminder_scheduled"
  | "reminder_not_set"
  | "refused";
export interface Activity {
  at: string;
  kind: ActivityKind;
  summary: string; // never the notice's own text
  ref: string | null;
}
export interface OfflineState {
  version: typeof OFFLINE_VERSION;
  series: Series[];
  occurrences: Record<string, Occurrence>;
  proposals: Proposal[];
  messages: { id: string; addedAt: string }[];
  actions: string[]; // action ids already applied: a second tap does nothing
  activity: Activity[]; // newest first
}
export interface HeadsUpItem {
  id: string;
  at: string;
  title: string;
  body: string;
}

// ------------------------------------------------------------------------------------------------- small helpers
const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
export function weekdayOf(date: string): number {
  return (new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7;
}
export function addDays(date: string, n: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
/** "3:15 pm", "4pm", "16:00" -> "15:15", "16:00", "16:00"; null if it isn't a time. */
export function to24(t: string | null | undefined): string | null {
  const m = /^\s*(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)?\s*$/i.exec(t || "");
  if (!m) return null;
  let h = Number(m[1]);
  const min = Number(m[2] || "0");
  const ap = m[3]?.toLowerCase();
  if (!ap && !m[2]) return null; // "4" alone isn't a time
  if (ap === "pm" && h < 12) h += 12;
  if (ap === "am" && h === 12) h = 0;
  if (h > 23 || min > 59) return null;
  return `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
}
export function clock12(hhmm: string): string {
  const [h, m] = hhmm.split(":").map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
}
function minus(date: string, hhmm: string, minutes: number): string {
  const [h, m] = hhmm.split(":").map(Number);
  let t = h * 60 + m - minutes,
    d = date;
  while (t < 0) {
    t += 1440;
    d = addDays(d, -1);
  }
  return `${d}T${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
}
const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();
/** The same notice gets the same id, however it was shared (spacing and case don't count). */
export function messageId(text: string): string {
  let h = 0x811c9dc5;
  for (const ch of norm(text)) {
    h ^= ch.codePointAt(0)!;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `m-${h.toString(16).padStart(8, "0")}`;
}
export const GENERIC = new Set(
  "club class classes lesson lessons session sessions practice training group after school today cancelled canceled collect from the main gate tonight this".split(
    " ",
  ),
);
export const stems = (s: string) =>
  new Set(
    s
      .toLowerCase()
      .split(/[^a-z]+/)
      .filter((w) => w.length >= 3 && !GENERIC.has(w)),
  );
export const PLACE =
  /\b(?:at|from)\s+(?:the\s+)?((?:[\w'’-]+\s+){0,3}?(?:gate|door|entrance|office|hall|playground|reception|car park|pitch|field))\b/i;
export const BEFORE =
  /\b(?:instead of|rather than|not|was|moved from)\s+(?:the\s+)?(\d{1,2}(?:[:.]\d{2})?\s*(?:am|pm))\b/i;

// ------------------------------------------------------------------------------------------------- state
export function emptyState(series: Series[] = []): OfflineState {
  return {
    version: OFFLINE_VERSION,
    series,
    occurrences: {},
    proposals: [],
    messages: [],
    actions: [],
    activity: [],
  };
}
/** The proof's made-up week: Maya's drama club on today's weekday, so notice 73 is about today whatever the date. */
export function seedSeries(today: string): Series[] {
  return [
    {
      id: "maya-drama",
      title: "Drama club",
      child: "Maya",
      weekday: weekdayOf(today),
      time: "16:00",
      place: "Oakfield Primary",
    },
  ];
}
export const NOTICE_73 =
  "Drama club is cancelled today. Please collect children at the main gate at 3:15 pm instead of 4:00 pm. Next week is unchanged.";
export const NOTICE_73_CORRECTED =
  "Correction: drama club is cancelled today. Please collect children at the main gate at 3:30 pm instead of 4:00 pm. Next week is unchanged.";

export function occurrenceOf(s: OfflineState, seriesId: string, date: string): Occurrence {
  const id = `${seriesId}@${date}`;
  const stored = s.occurrences[id];
  if (stored) return stored;
  const series = s.series.find((x) => x.id === seriesId)!;
  return {
    id,
    seriesId,
    date,
    revision: 1,
    cancelled: false,
    time: series.time,
    place: series.place,
    approvedFrom: null,
    reminder: { state: "none", at: null, forRevision: null },
  };
}
const log = (
  s: OfflineState,
  at: string,
  kind: ActivityKind,
  summary: string,
  ref: string | null = null,
) => ({
  ...s,
  activity: [{ at, kind, summary, ref }, ...s.activity],
});

// ------------------------------------------------------------------------------------------------- reading
/** What the reader found, turned into changes to occurrences of the parent's own series. A found item that no series
 *  matches is left to the ordinary family flow (it's a new thing, not a change). */
export function interpret(
  found: Found[],
  s: OfflineState,
  opts: { messageId: string; foundBy: FoundBy },
): Proposal[] {
  const byDate = new Map<string, Found[]>();
  for (const f of found) {
    if (f.type === "weekly" || !f.date) continue;
    byDate.set(f.date, [...(byDate.get(f.date) || []), f]);
  }
  const out: Proposal[] = [];
  for (const [date, items] of byDate) {
    const closures = items.filter((f) => f.type === "closure");
    const timed = items.filter((f) => f.type === "event" && to24(f.time));
    const before = to24(timed.map((f) => BEFORE.exec(f.quote)?.[1]).find(Boolean));
    const words = stems(items.map((f) => `${f.title} ${f.quote}`).join(" "));
    const series =
      s.series.find((x) => [...stems(x.title)].some((w) => words.has(w))) || // named: "Drama club…"
      s.series.find((x) => before && x.time === before && x.weekday === weekdayOf(date)); // "…instead of 4:00 pm" on its day
    if (!series || (!closures.length && !timed.length)) continue;
    const occ = occurrenceOf(s, series.id, date);
    const pickup = timed.find((f) => PLACE.test(f.quote)) || timed[0];
    const change: Change = {
      cancelled: closures.length > 0,
      before,
      time: pickup ? to24(pickup.time) : null,
      place: pickup ? PLACE.exec(pickup.quote)?.[1].toLowerCase() || null : null,
    };
    const evidence: Evidence[] = [
      ...closures.map((f) => ({
        field: "status" as const,
        quote: f.quote,
        by: "message" as const,
      })),
      ...(pickup ? [{ field: "time" as const, quote: pickup.quote, by: "message" as const }] : []),
      ...(pickup && change.place
        ? [{ field: "place" as const, quote: pickup.quote, by: "message" as const }]
        : []),
      {
        field: "series",
        quote: `${series.child} · ${series.title}, ${DAYS[series.weekday]}s at ${clock12(series.time)}`,
        by: "your setup",
      },
    ];
    const uncertain: Partial<Record<Field, string>> = {};
    if (series.weekday !== weekdayOf(date))
      uncertain.date = `${series.title} is on ${DAYS[series.weekday]}s, and this reads as ${DAYS[weekdayOf(date)]}. Which day is it?`;
    if (before && before !== occ.time && before !== series.time)
      uncertain.time = `The notice says instead of ${clock12(before)}; you have ${clock12(series.time)}.`;
    if (!change.cancelled && !change.time) continue;
    out.push({
      id: `${opts.messageId}:${occ.id}`,
      messageId: opts.messageId,
      seriesId: series.id,
      date,
      occurrenceId: occ.id,
      baseRevision: occ.revision,
      kind: occ.approvedFrom ? "revision" : "new",
      change,
      evidence,
      uncertain,
      foundBy: opts.foundBy,
      edits: 0,
      status: "pending",
    });
  }
  return out;
}

/** Rules and the model, together: where they agree it says so; where they differ the rules' reading is shown (it is
 *  quoted word for word) and the field is marked for the parent to check. */
export function combine(rules: Proposal[], model: Proposal[]): Proposal[] {
  const out: Proposal[] = [];
  const ids = new Set([...rules, ...model].map((p) => p.occurrenceId));
  for (const id of ids) {
    const r = rules.find((p) => p.occurrenceId === id);
    const m = model.find((p) => p.occurrenceId === id);
    if (!r || !m) {
      out.push((r || m)!);
      continue;
    }
    const uncertain = { ...m.uncertain, ...r.uncertain };
    if (m.change.time && r.change.time && m.change.time !== r.change.time)
      uncertain.time = `Two readings: ${clock12(r.change.time)} and ${clock12(m.change.time)}. Which is right?`;
    if (m.change.place && r.change.place && m.change.place !== r.change.place)
      uncertain.place = `Two readings: ${r.change.place} and ${m.change.place}.`;
    const change = {
      ...r.change,
      time: r.change.time ?? m.change.time,
      place: r.change.place ?? m.change.place,
      cancelled: r.change.cancelled || m.change.cancelled,
    };
    out.push({ ...r, change, uncertain, foundBy: "rules and model" });
  }
  return out;
}

export interface ReaderRun {
  reader: "rules" | "model";
  ms: number;
  items: number;
  error: string;
  used: boolean;
}
/** Read one notice both ways, timed, for the comparison the brief asks for. The model is the app's on-device plugin
 *  or null; there is no remote fallback. */
export async function readNotice(
  text: string,
  s: OfflineState,
  opts: { today: string; model: ModelCall | null; now?: () => number },
): Promise<{ runs: ReaderRun[]; rules: Proposal[]; model: Proposal[]; proposals: Proposal[] }> {
  const now = opts.now || (() => (globalThis.performance ? performance.now() : Date.now()));
  const id = messageId(text);
  const t0 = now();
  const byRules = await findInMessage(text, { today: opts.today, model: null });
  const runs: ReaderRun[] = [
    {
      reader: "rules",
      ms: Math.round(now() - t0),
      items: byRules.items.length,
      error: "",
      used: true,
    },
  ];
  const rules = interpret(byRules.items, s, { messageId: id, foundBy: "rules" });
  let model: Proposal[] = [];
  if (opts.model) {
    let error = "";
    const call = opts.model;
    const watched: ModelCall = async (part, instructions) => {
      try {
        return await call(part, instructions);
      } catch (e) {
        error = String((e as Error)?.message || e);
        throw e;
      }
    };
    const t1 = now();
    const byModel = await findInMessage(text, { today: opts.today, model: watched });
    const own = byModel.items.filter((f) => f.foundBy === "model");
    runs.push({
      reader: "model",
      ms: Math.round(now() - t1),
      items: own.length,
      error,
      used: byModel.usedModel,
    });
    model = interpret(own, s, { messageId: id, foundBy: "model" });
  }
  return { runs, rules, model, proposals: combine(rules, model) };
}

/** The parent tells it themselves, with no notice: the manual path that works whatever the model or rules do. */
export function manualProposal(
  s: OfflineState,
  o: {
    seriesId: string;
    date: string;
    cancelled: boolean;
    time: string | null;
    place: string | null;
    at: string;
  },
): Proposal {
  const occ = occurrenceOf(s, o.seriesId, o.date);
  const mid = messageId(`you|${o.seriesId}|${o.date}|${o.at}`);
  return {
    id: `${mid}:${occ.id}`,
    messageId: mid,
    seriesId: o.seriesId,
    date: o.date,
    occurrenceId: occ.id,
    baseRevision: occ.revision,
    kind: occ.approvedFrom ? "revision" : "new",
    change: { cancelled: o.cancelled, before: occ.time, time: o.time, place: o.place },
    evidence: [{ field: "status", quote: "You added this yourself.", by: "you" }],
    uncertain: {},
    foundBy: "you",
    edits: 0,
    status: "pending",
  };
}

// ------------------------------------------------------------------------------------------------- changes
const sameChange = (p: Change, o: Occurrence) =>
  p.cancelled === o.cancelled && (p.time ?? o.time) === o.time && (p.place ?? o.place) === o.place;

/** A shared notice arrives. The same notice again does nothing; a different notice about something already approved
 *  waits as a revision for the parent to review (it is never dropped as "already added"). */
export function receive(
  s: OfflineState,
  text: string,
  proposals: Proposal[],
  at: string,
): { state: OfflineState; outcome: "added" | "duplicate" | "nothing" } {
  const id = messageId(text);
  if (s.messages.some((m) => m.id === id))
    return {
      state: log(s, at, "duplicate_ignored", "The same notice again: nothing changed.", id),
      outcome: "duplicate",
    };
  let next: OfflineState = { ...s, messages: [...s.messages, { id, addedAt: at }] };
  next = log(next, at, "notice_added", "You added a notice.", id);
  let added = 0;
  for (const p of proposals) {
    const occ = occurrenceOf(next, p.seriesId, p.date);
    if (occ.approvedFrom && sameChange(p.change, occ)) {
      next = log(next, at, "duplicate_ignored", "Says what you already approved.", occ.id);
      continue;
    }
    const proposals2 = next.proposals.map((q) =>
      q.occurrenceId === p.occurrenceId && q.status === "pending"
        ? { ...q, status: "skipped" as const }
        : q,
    ); // the newer notice replaces one still waiting
    next = {
      ...next,
      proposals: [
        ...proposals2,
        { ...p, baseRevision: occ.revision, kind: occ.approvedFrom ? "revision" : "new" },
      ],
    };
    if (occ.approvedFrom)
      next = log(
        next,
        at,
        "revision_received",
        "A newer notice changes what you approved.",
        occ.id,
      );
    added++;
  }
  return { state: next, outcome: added ? "added" : "nothing" };
}

export type EditField = "time" | "place" | "date";
/** The parent edits a field (or confirms it as it is). Saving clears that field's question. */
export function edit(
  s: OfflineState,
  proposalId: string,
  field: EditField,
  value: string,
  opts: { actionId: string; at: string; today: string },
): { state: OfflineState; ok: boolean; error?: string } {
  if (s.actions.includes(opts.actionId)) return { state: s, ok: true };
  const p = s.proposals.find((q) => q.id === proposalId && q.status === "pending");
  if (!p) return { state: s, ok: false, error: "That isn't waiting any more." };
  const v = value.trim();
  let patch: Partial<Proposal> = {};
  if (field === "time") {
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(v))
      return { state: s, ok: false, error: "Use a time like 15:15." };
    patch = { change: { ...p.change, time: v } };
  } else if (field === "place") {
    if (!v || v.length > 80) return { state: s, ok: false, error: "Use up to 80 characters." };
    patch = { change: { ...p.change, place: v } };
  } else {
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(v) ||
      Math.abs(Date.parse(v) - Date.parse(opts.today)) > 366 * 864e5
    )
      return { state: s, ok: false, error: "Pick a day within a year." };
    const occ = occurrenceOf(s, p.seriesId, v);
    patch = {
      date: v,
      occurrenceId: occ.id,
      baseRevision: occ.revision,
      id: `${p.messageId}:${occ.id}`,
    };
  }
  const { [field as Field]: _gone, ...uncertain } = p.uncertain;
  const changed: Proposal = {
    ...p,
    ...patch,
    uncertain,
    edits: p.edits + 1,
    evidence: [...p.evidence, { field, quote: v, by: "you" }],
  };
  let next: OfflineState = {
    ...s,
    proposals: s.proposals.map((q) => (q.id === proposalId ? changed : q)),
    actions: [...s.actions, opts.actionId],
  };
  next = log(next, opts.at, "edited", `You set the ${field}.`, changed.occurrenceId);
  return { state: next, ok: true };
}

function reminderFor(o: Occurrence, now: string, permitted: boolean): Reminder {
  const at = minus(o.date, o.time, REMINDER_LEAD_MIN);
  if (!permitted) return { state: "not_permitted", at: null, forRevision: o.revision };
  if (at <= now)
    return {
      state: `${o.date}T${o.time}` > now ? "too_late" : "none",
      at: null,
      forRevision: o.revision,
    };
  return { state: "scheduled", at, forRevision: o.revision };
}

/** The parent approves. Refused while a field is still in question or if the occurrence changed since it was read;
 *  the same tap twice applies once. */
export function approve(
  s: OfflineState,
  proposalId: string,
  opts: { actionId: string; expectedRevision: number; now: string; remindersAllowed: boolean },
): { state: OfflineState; ok: boolean; error?: string } {
  if (s.actions.includes(opts.actionId)) return { state: s, ok: true };
  const p = s.proposals.find((q) => q.id === proposalId);
  if (!p || p.status !== "pending")
    return { state: s, ok: false, error: "That isn't waiting any more." };
  if (Object.keys(p.uncertain).length)
    return { state: s, ok: false, error: "Check the marked details first." };
  const occ = occurrenceOf(s, p.seriesId, p.date);
  if (occ.revision !== opts.expectedRevision) {
    const refused = log(
      s,
      opts.now,
      "refused",
      "It changed since you opened it. Look again.",
      occ.id,
    );
    return { state: refused, ok: false, error: "It changed since you opened it. Look again." };
  }
  const changed: Occurrence = {
    ...occ,
    revision: occ.revision + 1,
    cancelled: p.change.cancelled,
    time: p.change.time ?? occ.time,
    place: p.change.place ?? occ.place,
    approvedFrom: p.id,
    reminder: { state: "none", at: null, forRevision: null },
  };
  changed.reminder = reminderFor(changed, opts.now, opts.remindersAllowed);
  let next: OfflineState = {
    ...s,
    occurrences: { ...s.occurrences, [occ.id]: changed },
    proposals: s.proposals.map((q) => (q.id === p.id ? { ...q, status: "approved" as const } : q)),
    actions: [...s.actions, opts.actionId],
  };
  next = log(next, opts.now, "approved", `You approved ${clock12(changed.time)}.`, occ.id);
  next =
    changed.reminder.state === "scheduled"
      ? log(
          next,
          opts.now,
          "reminder_scheduled",
          `Reminder at ${clock12(changed.reminder.at!.slice(11))}.`,
          occ.id,
        )
      : log(
          next,
          opts.now,
          "reminder_not_set",
          `No reminder: ${changed.reminder.state.replace("_", " ")}.`,
          occ.id,
        );
  return { state: next, ok: true };
}

export function skip(
  s: OfflineState,
  proposalId: string,
  opts: { actionId: string; at: string },
): OfflineState {
  if (s.actions.includes(opts.actionId)) return s;
  const p = s.proposals.find((q) => q.id === proposalId && q.status === "pending");
  if (!p) return s;
  const next = {
    ...s,
    proposals: s.proposals.map((q) =>
      q.id === proposalId ? { ...q, status: "skipped" as const } : q,
    ),
    actions: [...s.actions, opts.actionId],
  };
  return log(next, opts.at, "skipped", "You skipped a change.", p.occurrenceId);
}

// ------------------------------------------------------------------------------------------------- views
export interface WeekRow {
  occurrenceId: string;
  seriesId: string;
  date: string;
  revision: number;
  changed: boolean;
  cancelled: boolean;
  time: string;
  place: string;
  label: string;
}
export function week(s: OfflineState, from: string, days = 14): WeekRow[] {
  const rows: WeekRow[] = [];
  for (let i = 0; i < days; i++) {
    const d = addDays(from, i);
    for (const x of s.series) {
      if (x.weekday !== weekdayOf(d)) continue;
      const o = occurrenceOf(s, x.id, d);
      rows.push({
        occurrenceId: o.id,
        seriesId: x.id,
        date: d,
        revision: o.revision,
        changed: o.revision > 1,
        cancelled: o.cancelled,
        time: o.time,
        place: o.place,
        label: o.cancelled
          ? `${x.child} · ${x.title} cancelled · collect ${clock12(o.time)}, ${o.place}`
          : `${x.child} · ${x.title} · ${clock12(o.time)}`,
      });
    }
  }
  return rows;
}

/** The local reminders to hand the HeadsUp plugin (made-up names only). */
export function headsUpsFor(s: OfflineState, now: string): HeadsUpItem[] {
  return Object.values(s.occurrences)
    .filter((o) => o.reminder.state === "scheduled" && o.reminder.at! > now)
    .map((o) => {
      const x = s.series.find((y) => y.id === o.seriesId)!;
      return {
        id: `nc.headsup.proof-${o.id}`, // the HeadsUp plugin only sets ids with this prefix
        at: o.reminder.at!,
        title: `${x.child}: collect at ${clock12(o.time)}`,
        body: o.cancelled ? `${x.title} is cancelled. ${cap(o.place)}.` : `${x.title}, ${o.place}.`,
      };
    });
}
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

// ------------------------------------------------------------------------------------------------- private storage
export interface Storage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}
export function save(storage: Storage, s: OfflineState): void {
  storage.setItem(OFFLINE_KEY, JSON.stringify(s));
}
/** What was saved, or a fresh start and why (it never throws on a damaged save). */
export function load(storage: Storage, series: Series[]): { state: OfflineState; error: string } {
  const raw = storage.getItem(OFFLINE_KEY);
  if (!raw) return { state: emptyState(series), error: "" };
  try {
    const s = JSON.parse(raw) as OfflineState;
    if (s?.version !== OFFLINE_VERSION || !Array.isArray(s.proposals))
      return {
        state: emptyState(series),
        error: "The saved proof was from another version, so it started again.",
      };
    return { state: s, error: "" };
  } catch {
    return {
      state: emptyState(series),
      error: "The saved proof couldn't be read, so it started again.",
    };
  }
}
