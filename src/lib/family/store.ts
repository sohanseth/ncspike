/**
 * The family's things, kept on this phone (phone-first MVP, step 2).
 *
 * What the reader found waits here until the parent adds or skips it; what they add makes up their week. It all
 * stays in this phone's storage for the app: nothing is sent to a server or to any AI, and nothing is logged. No
 * account is needed. A shared message itself isn't kept, only what the parent adds from it, with the sentence it came
 * from (so they can see why).
 *
 * Pure functions over a plain object, so the screens and the tests use the same code; `loadFamily` and `saveFamily`
 * are the only parts that touch storage.
 */
import type { Found } from "@/lib/reader/family-engine";

export const FAMILY_KEY = "nc.family.v1";

/** A child's colour, from the shared tile tokens (styles.css). */
export type Colour = "peach" | "mint" | "lavender" | "lilac";
export const COLOURS: Colour[] = ["peach", "mint", "lavender", "lilac"];

export interface Child {
  id: string;
  name: string;
  colour: Colour;
}

export type Source = "paste" | "photo" | "shared";
export type Kind = Found["type"];

/** Something the parent added: an event, a deadline, a day off, or something every week. */
export interface Thing {
  id: string;
  type: Kind;
  title: string;
  childId: string; // "" when it's for the whole family
  date: string;
  endDate: string;
  weekdays: number[]; // 0 = Monday
  time: string;
  bring: string;
  quote: string;
  source: Source;
  addedAt: string;
  doneAt: string; // a deadline the parent has done
  inCalendarAt: string; // when the parent added it to the phone's calendar
}

/** Something the reader found, waiting for Add or Skip. */
export interface Proposal {
  id: string;
  found: Found;
  childId: string;
  source: Source;
  foundAt: string;
}

/** Why a parent said something found was wrong. */
export type Wrong = "date" | "name" | "notReal";
export const WRONG: Wrong[] = ["date", "name", "notReal"];

/** "Was this right?", as numbers kept on the phone: never a message, a name or what was found. The parent can share
 *  them (Settings → How it's going); nothing is sent otherwise. */
export interface Tally {
  since: string; // the day counting started
  read: number; // messages read
  withModel: number; // of those, read with Apple's model
  found: number; // things found in them
  added: number;
  skipped: number; // skipped without saying anything was wrong
  wrong: Record<Wrong, number>;
  fixed: { date: number; name: number }; // added, then its date or name changed by the parent
  missed: number; // "I missed something" after a message was read
  removed: number; // added, then taken off the week
  failed: number; // messages or photos that couldn't be read
}

export function emptyTally(since = ""): Tally {
  return {
    since,
    read: 0,
    withModel: 0,
    found: 0,
    added: 0,
    skipped: 0,
    wrong: { date: 0, name: 0, notReal: 0 },
    fixed: { date: 0, name: 0 },
    missed: 0,
    removed: 0,
    failed: 0,
  };
}

export interface Family {
  v: 1;
  children: Child[];
  things: Thing[];
  proposals: Proposal[];
  skipped: string[]; // fingerprints of what the parent skipped, so it isn't offered again
  setupDone: boolean;
  headsUp: { on: boolean; at: string }; // the evening heads-up
  headsUpAsked: boolean; // offered once on the home screen, after the first thing is added
  tally: Tally;
}

export interface KeyValue {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function emptyFamily(): Family {
  return {
    v: 1,
    children: [],
    things: [],
    proposals: [],
    skipped: [],
    setupDone: false,
    headsUp: { on: false, at: "19:00" },
    headsUpAsked: false,
    tally: emptyTally(),
  };
}

export function newId(): string {
  const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (c?.randomUUID) return c.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function storage(): KeyValue | null {
  try {
    return typeof window !== "undefined" && window.localStorage ? window.localStorage : null;
  } catch {
    return null; // storage can be switched off
  }
}

const isStr = (x: unknown): x is string => typeof x === "string";
const KINDS: Kind[] = ["weekly", "event", "forward", "closure"];

function cleanThing(x: Record<string, unknown>): Thing | null {
  if (!isStr(x.id) || !isStr(x.title) || !KINDS.includes(x.type as Kind)) return null;
  const s = (k: string) => (isStr(x[k]) ? (x[k] as string) : "");
  return {
    id: x.id,
    type: x.type as Kind,
    title: x.title,
    childId: s("childId"),
    date: s("date"),
    endDate: s("endDate"),
    weekdays: Array.isArray(x.weekdays)
      ? (x.weekdays as unknown[]).filter(
          (d): d is number => Number.isInteger(d) && (d as number) >= 0 && (d as number) <= 6,
        )
      : [],
    time: s("time"),
    bring: s("bring"),
    quote: s("quote"),
    source: (["paste", "photo", "shared"].includes(s("source")) ? s("source") : "paste") as Source,
    addedAt: s("addedAt"),
    doneAt: s("doneAt"),
    inCalendarAt: s("inCalendarAt"),
  };
}

/** What's kept on this phone, or an empty family. Something unreadable is set aside, never thrown away. */
export function loadFamily(kv: KeyValue | null = storage()): Family {
  const raw = kv?.getItem(FAMILY_KEY);
  if (!raw) return emptyFamily();
  try {
    const d = JSON.parse(raw) as Record<string, unknown>;
    if (d?.v !== 1) throw new Error("unknown version");
    const f = emptyFamily();
    f.children = (Array.isArray(d.children) ? d.children : [])
      .filter((c): c is Child => isStr(c?.id) && isStr(c?.name))
      .map((c) => ({
        id: c.id,
        name: c.name,
        colour: COLOURS.includes(c.colour) ? c.colour : "peach",
      }));
    f.things = (Array.isArray(d.things) ? d.things : [])
      .map((t) => cleanThing(t as Record<string, unknown>))
      .filter((t): t is Thing => !!t);
    f.proposals = (Array.isArray(d.proposals) ? d.proposals : []).filter(
      (p): p is Proposal =>
        isStr(p?.id) && isStr(p?.found?.title) && KINDS.includes(p?.found?.type),
    );
    f.skipped = (Array.isArray(d.skipped) ? d.skipped : []).filter(isStr);
    f.setupDone = d.setupDone === true;
    f.headsUpAsked = d.headsUpAsked === true;
    const t = (d.tally || {}) as Record<string, unknown>;
    const num = (x: unknown) =>
      typeof x === "number" && Number.isFinite(x) && x >= 0 ? Math.floor(x) : 0;
    const w = (t.wrong || {}) as Record<string, unknown>;
    f.tally = {
      since: isStr(t.since) ? t.since : "",
      read: num(t.read),
      withModel: num(t.withModel),
      found: num(t.found),
      added: num(t.added),
      skipped: num(t.skipped),
      wrong: { date: num(w.date), name: num(w.name), notReal: num(w.notReal) },
      fixed: {
        date: num((t.fixed as Record<string, unknown> | undefined)?.date),
        name: num((t.fixed as Record<string, unknown> | undefined)?.name),
      },
      missed: num(t.missed),
      removed: num(t.removed),
      failed: num(t.failed),
    };
    const h = d.headsUp as { on?: unknown; at?: unknown } | undefined;
    f.headsUp = {
      on: h?.on === true,
      at: isStr(h?.at) && /^\d{2}:\d{2}$/.test(h.at) ? h.at : "19:00",
    };
    return f;
  } catch {
    try {
      kv?.setItem(`${FAMILY_KEY}.unreadable`, raw); // kept for a fix, not lost
    } catch {
      /* full: nothing more to do */
    }
    return emptyFamily();
  }
}

export function saveFamily(f: Family, kv: KeyValue | null = storage()): boolean {
  try {
    kv?.setItem(FAMILY_KEY, JSON.stringify(f));
    return !!kv;
  } catch {
    return false; // storage full or switched off
  }
}

// ------------------------------------------------------------------------------------------------ what's what
const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

/** The same thing, however it was found: its kind, its day(s) and its name. */
export function fingerprint(x: {
  type: string;
  date: string;
  weekdays: number[];
  title: string;
}): string {
  return `${x.type}|${x.date}|${x.weekdays.join(",")}|${norm(x.title)}`;
}

function childFor(f: Family, name: string): string {
  if (name) {
    const c = f.children.find((k) => norm(k.name) === norm(name));
    if (c) return c.id;
  }
  return f.children.length === 1 ? f.children[0].id : "";
}

/** What the reader found, offered for Add or Skip; what's already added, offered, or skipped isn't offered again. */
export function propose(
  f: Family,
  found: Found[],
  source: Source,
  now = new Date().toISOString(),
): { family: Family; offered: number; already: number } {
  const seen = new Set([
    ...f.things.map(fingerprint),
    ...f.proposals.map((p) => fingerprint(p.found)),
    ...f.skipped,
  ]);
  const proposals = [...f.proposals];
  let offered = 0,
    already = 0;
  for (const it of found) {
    const fp = fingerprint(it);
    if (seen.has(fp)) {
      already++;
      continue;
    }
    seen.add(fp);
    proposals.push({
      id: newId(),
      found: it,
      childId: childFor(f, it.child),
      source,
      foundAt: now,
    });
    offered++;
  }
  return { family: { ...f, proposals }, offered, already };
}

export function setProposalChild(f: Family, proposalId: string, childId: string): Family {
  return {
    ...f,
    proposals: f.proposals.map((p) => (p.id === proposalId ? { ...p, childId } : p)),
  };
}

/** Add: what was found becomes one of the family's things. */
export function keep(f: Family, proposalId: string, now = new Date().toISOString()): Family {
  const p = f.proposals.find((x) => x.id === proposalId);
  if (!p) return f;
  const it = p.found;
  const thing: Thing = {
    id: p.id,
    type: it.type,
    title: it.title,
    childId: p.childId,
    date: it.date,
    endDate: it.endDate,
    weekdays: it.weekdays,
    time: it.time,
    bring: it.bring,
    quote: it.quote,
    source: p.source,
    addedAt: now,
    doneAt: "",
    inCalendarAt: "",
  };
  return {
    ...f,
    things: [...f.things, thing],
    proposals: f.proposals.filter((x) => x.id !== proposalId),
    tally: { ...f.tally, added: f.tally.added + 1 },
  };
}

/** Skip: not wanted, and not offered again. With a reason, it's counted as wrong ("Was this right?"). */
export function skip(f: Family, proposalId: string, wrong?: Wrong): Family {
  const p = f.proposals.find((x) => x.id === proposalId);
  if (!p) return f;
  const tally = wrong
    ? { ...f.tally, wrong: { ...f.tally.wrong, [wrong]: f.tally.wrong[wrong] + 1 } }
    : { ...f.tally, skipped: f.tally.skipped + 1 };
  return {
    ...f,
    proposals: f.proposals.filter((x) => x.id !== proposalId),
    skipped: [...f.skipped, fingerprint(p.found)].slice(-500),
    tally,
  };
}

/** A message read: whether Apple's model read it, how many things it had, or that it couldn't be read. */
export function noteRead(
  f: Family,
  r: { usedModel: boolean; found: number; failed?: boolean },
  today = "",
): Family {
  const t = f.tally;
  return {
    ...f,
    tally: {
      ...t,
      since: t.since || today,
      read: t.read + (r.failed ? 0 : 1),
      withModel: t.withModel + (r.usedModel && !r.failed ? 1 : 0),
      found: t.found + (r.failed ? 0 : r.found),
      failed: t.failed + (r.failed ? 1 : 0),
    },
  };
}

export function noteMissed(f: Family): Family {
  return { ...f, tally: { ...f.tally, missed: f.tally.missed + 1 } };
}

/** "How it's going", to share: numbers only. */
export function tallyText(t: Tally, version = ""): string {
  const lines = [
    `NeuralConnexions${version ? ` ${version}` : ""}: how it's going${t.since ? ` since ${t.since}` : ""}`,
    `Messages read: ${t.read} (with Apple's model: ${t.withModel})`,
    `Couldn't be read: ${t.failed}`,
    `Things found: ${t.found}`,
    `Added: ${t.added}`,
    `Skipped: ${t.skipped}`,
    `Wrong date: ${t.wrong.date}`,
    `Wrong name: ${t.wrong.name}`,
    `Not a real thing: ${t.wrong.notReal}`,
    `Date changed after adding: ${t.fixed.date}`,
    `Name changed after adding: ${t.fixed.name}`,
    `Something missed: ${t.missed}`,
    `Added, then removed: ${t.removed}`,
  ];
  return lines.join("\n");
}

export function updateThing(f: Family, id: string, change: Partial<Omit<Thing, "id">>): Family {
  return { ...f, things: f.things.map((t) => (t.id === id ? { ...t, ...change } : t)) };
}

/** The parent changes what was found: its name, date, time or what to bring. A changed date or name is counted
 *  ("Was this right?"), and the thing as it was found isn't offered again if the same message comes back. */
export function changeThing(
  f: Family,
  id: string,
  change: Partial<Pick<Thing, "title" | "date" | "endDate" | "time" | "bring">>,
): Family {
  const t = f.things.find((x) => x.id === id);
  if (!t) return f;
  const next: Thing = { ...t, ...change, title: (change.title ?? t.title).trim() || t.title };
  if (next.endDate && next.endDate < next.date) next.endDate = "";
  const datesMoved = next.date !== t.date;
  const renamed = next.title !== t.title;
  return {
    ...f,
    things: f.things.map((x) => (x.id === id ? next : x)),
    skipped: datesMoved || renamed ? [...f.skipped, fingerprint(t)].slice(-500) : f.skipped,
    tally: {
      ...f.tally,
      fixed: {
        date: f.tally.fixed.date + (datesMoved ? 1 : 0),
        name: f.tally.fixed.name + (renamed ? 1 : 0),
      },
    },
  };
}

export function removeThing(f: Family, id: string): Family {
  if (!f.things.some((t) => t.id === id)) return f;
  return {
    ...f,
    things: f.things.filter((t) => t.id !== id),
    tally: { ...f.tally, removed: f.tally.removed + 1 },
  };
}

export function addChild(f: Family, name: string): Family {
  const n = name.trim();
  if (!n || f.children.some((c) => norm(c.name) === norm(n))) return f;
  const used = new Set(f.children.map((c) => c.colour));
  const colour = COLOURS.find((c) => !used.has(c)) || COLOURS[f.children.length % COLOURS.length];
  return { ...f, children: [...f.children, { id: newId(), name: n, colour }] };
}

export function renameChild(f: Family, id: string, name: string): Family {
  const n = name.trim();
  if (!n) return f;
  return { ...f, children: f.children.map((c) => (c.id === id ? { ...c, name: n } : c)) };
}

/** A child taken off: their things stay, for the whole family. */
export function removeChild(f: Family, id: string): Family {
  return {
    ...f,
    children: f.children.filter((c) => c.id !== id),
    things: f.things.map((t) => (t.childId === id ? { ...t, childId: "" } : t)),
    proposals: f.proposals.map((p) => (p.childId === id ? { ...p, childId: "" } : p)),
  };
}

// ------------------------------------------------------------------------------------------------ the week
export function addDays(day: string, n: number): string {
  const t = new Date(`${day}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
}

/** 0 = Monday … 6 = Sunday. */
export function weekdayOf(day: string): number {
  return (new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7;
}

/** Minutes after midnight of the first time in "1pm til 3pm", "9.30am", "15:15"; null for "after school". */
export function startMinutes(time: string): number | null {
  const m = /\b(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)?\b/i.exec(time);
  if (!m) return null;
  let h = Number(m[1]);
  const min = Number(m[2] || 0);
  const ap = (m[3] || /(am|pm)\b/i.exec(time.slice(m.index))?.[1] || "").toLowerCase();
  if (ap === "pm" && h < 12) h += 12;
  if (ap === "am" && h === 12) h = 0;
  if (!ap && !m[2]) return null; // a bare number isn't a time
  return h <= 23 && min <= 59 ? h * 60 + min : null;
}

function byTime(a: Thing, b: Thing): number {
  const x = startMinutes(a.time),
    y = startMinutes(b.time);
  if (x === null && y === null) return a.title.localeCompare(b.title);
  if (x === null) return 1;
  if (y === null) return -1;
  return x - y;
}

function onDay(t: Thing, day: string): boolean {
  if (t.type === "weekly") return t.weekdays.includes(weekdayOf(day));
  if (!t.date) return false;
  return t.endDate && t.endDate > t.date ? day >= t.date && day <= t.endDate : day === t.date;
}

export interface Day {
  date: string;
  offs: Thing[]; // days off: no school, no club
  things: Thing[]; // events and every-week things, by time
  due: Thing[]; // deadlines on this day, not yet done
}

/** Seven days from today: what's on each one. A weekly thing stays off a day that's a day off for everyone. */
export function weekFrom(f: Family, today: string, days = 7): Day[] {
  const out: Day[] = [];
  for (let i = 0; i < days; i++) {
    const date = addDays(today, i);
    const offs = f.things.filter((t) => t.type === "closure" && onDay(t, date));
    out.push({
      date,
      offs,
      things: f.things
        .filter((t) => (t.type === "event" || t.type === "weekly") && onDay(t, date))
        .sort(byTime),
      due: f.things.filter((t) => t.type === "forward" && !t.doneAt && t.date === date),
    });
  }
  return out;
}

/** Deadlines not yet done, soonest first (and those that have passed, first of all); then those with no date. */
export function toDo(f: Family): Thing[] {
  return f.things
    .filter((t) => t.type === "forward" && !t.doneAt)
    .sort((a, b) => (a.date || "9999").localeCompare(b.date || "9999"));
}

/** What's coming after the week: events and days off, soonest first. */
export function later(f: Family, today: string, days = 7): Thing[] {
  const from = addDays(today, days);
  return f.things
    .filter((t) => (t.type === "event" || t.type === "closure") && t.date >= from)
    .sort((a, b) => a.date.localeCompare(b.date) || byTime(a, b));
}

/** What a heads-up for tomorrow would say: the deadlines and things on that day, with what to bring. */
export function tomorrowsList(f: Family, today: string): { day: Day; lines: string[] } {
  const day = weekFrom(f, addDays(today, 1), 1)[0];
  const name = (t: Thing) => {
    const c = f.children.find((k) => k.id === t.childId);
    return c ? `${c.name}: ${t.title}` : t.title;
  };
  const lines = [
    ...day.offs.map((t) => t.title),
    ...day.due.map((t) => {
      const c = f.children.find((k) => k.id === t.childId);
      return c ? `Due for ${c.name}: ${t.title}` : `Due: ${t.title}`;
    }),
    ...day.things.map(
      (t) => `${name(t)}${t.time ? `, ${t.time}` : ""}${t.bring ? ` (bring ${t.bring})` : ""}`,
    ),
  ];
  return { day, lines };
}

/** Keeps the phone's copy small: done deadlines after two weeks, past events after a month. Weekly things stay. */
export function tidy(f: Family, today: string): Family {
  const doneBy = addDays(today, -14),
    pastBy = addDays(today, -30);
  return {
    ...f,
    things: f.things.filter((t) => {
      if (t.type === "weekly") return true;
      if (t.type === "forward") return !t.doneAt || t.doneAt.slice(0, 10) >= doneBy;
      return !t.date || (t.endDate || t.date) >= pastBy;
    }),
  };
}

/** For the delete-everything button. */
export function forgetEverything(kv: KeyValue | null = storage()): void {
  try {
    kv?.setItem(FAMILY_KEY, JSON.stringify(emptyFamily()));
    kv?.setItem(DEVELOPER_KEY, "");
  } catch {
    /* nothing more to do */
  }
}

// ------------------------------------------------------------------------------------------------- developer options
/** B3 (review 08): the pilot app has no way into the earlier cloud app. The founder's own checks (the message reader
 *  check and the offline proof) sit behind developer options, turned on by tapping the version line seven times. */
export const DEVELOPER_KEY = "nc.developer.v1";
export const DEVELOPER_TAPS = 7;
export const DEVELOPER_WINDOW_MS = 4000;

export function isDeveloper(kv: KeyValue | null = storage()): boolean {
  try {
    return kv?.getItem(DEVELOPER_KEY) === "on";
  } catch {
    return false;
  }
}

export function setDeveloper(on: boolean, kv: KeyValue | null = storage()): void {
  try {
    kv?.setItem(DEVELOPER_KEY, on ? "on" : "");
  } catch {
    /* storage switched off: developer options stay off */
  }
}

/** Counts taps on the version line. Returns the taps to keep, and whether the seventh landed inside the window. */
export function tapVersion(taps: number[], now: number): { taps: number[]; toggle: boolean } {
  const recent = [...taps, now].filter((t) => now - t <= DEVELOPER_WINDOW_MS);
  return recent.length >= DEVELOPER_TAPS
    ? { taps: [], toggle: true }
    : { taps: recent, toggle: false };
}
