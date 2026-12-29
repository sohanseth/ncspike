/**
 * The brief, by rules alone: three priorities with dated evidence, what isn't settled, and draft next actions.
 * Deterministic, offline and quick. A local model could later rephrase or rerank, but evidence would still come only
 * from these items (docs/37, protocol).
 */
import { addDays, weekdayOf } from "./routine";
import type {
  Brief,
  CalendarEntry,
  DraftAction,
  Evidence,
  Note,
  Packet,
  Priority,
  Routine,
  Uncertain,
} from "./types";

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
const DAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const MONTH_NAMES = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

export const shortDate = (d: string) =>
  `${DAY_NAMES[weekdayOf(d)]} ${Number(d.slice(8))} ${MONTH_NAMES[Number(d.slice(5, 7)) - 1]}`;
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);

/** Every date the text names, resolved against the day it was written. */
export function datesIn(text: string, written: string): string[] {
  const out: string[] = [];
  const year = written.slice(0, 4);
  for (const m of text.matchAll(
    /\b(\d{1,2})\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/gi,
  )) {
    out.push(
      `${year}-${String(MONTHS.indexOf(m[2].toLowerCase()) + 1).padStart(2, "0")}-${m[1].padStart(2, "0")}`,
    );
  }
  // A weekday on its own ("before Fri", "by Wed"): the next one on or after the day it was written.
  for (const m of text.matchAll(
    /\b(?:by|before|on|until)\s+(mon|tue|wed|thu|fri|sat|sun)[a-z]*\b(?!\s+\d)/gi,
  )) {
    const want = DAYS.indexOf(m[1].toLowerCase());
    let d = written;
    while (weekdayOf(d) !== want) d = addDays(d, 1);
    out.push(d);
  }
  if (/\btoday\b/i.test(text)) out.push(written);
  if (/\btomorrow\b/i.test(text)) out.push(addDays(written, 1));
  return [...new Set(out)].sort();
}

const DEADLINE = /\b(by|due|before|deadline|goes out|answer by)\b/i;
// Tuning change (days 11–18): someone asking Jo for something ("Dana wants a memo") counts as an obligation too.
const COMMITMENT =
  /\b(I said I'd|I'll|promised|owe|chase|wants|ask \w+ for|need \w+ (?:\w+ )?to confirm)\b/i;
const RISK = /\b(urgent|broken|overdue|risk|asap|blocked|still hasn't|chased)\b/i;
const PREP = /\b(prep|send|review|bring|decide|agree|read)\b/i;
const UNSURE = /\b(TBC|not sure|maybe|unclear|either|tentative|hold)\b|\?/i;

const STOP = new Set(
  "the and for with that this from their they them then have has had was were will would could should need needs wants want before after about into onto over still also just only what which whether when where your you our are not but all can done more most some such than too very call meeting today tomorrow sent send says said".split(
    " ",
  ),
);
const tokens = (s: string) =>
  new Set(
    s
      .toLowerCase()
      .replace(/[^a-z0-9 ]+/g, " ")
      .split(/\s+/)
      .filter(
        (w) =>
          w.length >= 3 &&
          !STOP.has(w) &&
          !/^\d+$/.test(w) &&
          !MONTHS.includes(w.slice(0, 3)) &&
          !DAYS.includes(w.slice(0, 3)),
      )
      .map((w) => w.replace(/s$/, "")),
  );

interface Item {
  id: string;
  kind: "note" | "calendar";
  date: string; // written, or the meeting's day
  time: string | null;
  text: string; // what's read: the note, or title plus notes
  title: string;
  when: string | null; // the date that matters: deadline, meeting or named day
  score: number;
  reasons: string[];
  words: Set<string>;
}

function scoreItem(it: Omit<Item, "score" | "reasons" | "when" | "words">, today: string): Item {
  const reasons: string[] = [];
  let score = 0;
  const named = it.kind === "calendar" ? [it.date] : datesIn(it.text, it.date);
  const upcoming = named.filter((d) => d >= today);
  const when = it.kind === "calendar" ? it.date : (upcoming[0] ?? named[named.length - 1] ?? null);
  const deadline = it.kind === "note" && DEADLINE.test(it.text) && when !== null;
  if (when) {
    const days = daysBetween(today, when);
    const urgency =
      days < 0 ? ([0, 30, 20, 12][-days] ?? 4) : ([45, 34, 26, 20][days] ?? (days <= 7 ? 12 : 6));
    score += urgency;
    reasons.push(
      days < 0
        ? `was due ${shortDate(when)}`
        : days === 0
          ? "today"
          : days === 1
            ? "tomorrow"
            : shortDate(when),
    );
  }
  if (deadline) {
    score += 20;
    reasons.push("a deadline");
  }
  if (it.kind === "calendar") {
    if (PREP.test(it.text)) {
      score += 18;
      reasons.push("something to prepare");
    } else score -= 20; // a meeting with nothing to do first isn't a priority
  }
  if (it.kind === "note" && COMMITMENT.test(it.text)) {
    score += 12;
    reasons.push("you said you'd do it");
  }
  if (RISK.test(it.text)) {
    score += 15;
    reasons.push("marked urgent or at risk");
  }
  if (it.kind === "note") score += Math.max(0, 4 - daysBetween(it.date, today)); // newer notes first, slightly
  return { ...it, when, score, reasons, words: tokens(it.text) };
}

const firstSentence = (s: string) => {
  const m = /^(.*?[.!?])(\s|$)/.exec(s);
  const t = (m ? m[1] : s).trim();
  return t.length > 90 ? `${t.slice(0, 87)}…` : t;
};
const quote = (s: string) => (s.length > 140 ? `${s.slice(0, 137)}…` : s);

/**
 * Builds the brief from the granted sources only. Household sources, items naming a family member, sources not
 * granted and anything outside the window are left out and only counted.
 */
export function buildBrief(
  routine: Routine,
  granted: string[],
  packet: Packet,
  today: string,
): Brief {
  const excluded = { household: 0, mentionsFamily: 0, notGranted: 0, outOfWindow: 0 };
  const family = packet.householdNames.map((n) => new RegExp(`\\b${n}\\b`, "i"));
  const from = addDays(today, -routine.lookbackDays);
  const until = addDays(today, routine.lookaheadDays);
  const kept: Item[] = [];

  const admit = (sourceId: string, text: string, date: string): boolean => {
    const src = packet.sources.find((s) => s.id === sourceId);
    if (!src || src.context === "household") return (void excluded.household++, false);
    if (!granted.includes(sourceId)) return (void excluded.notGranted++, false);
    if (date < from || date > until) return (void excluded.outOfWindow++, false);
    if (family.some((re) => re.test(text))) return (void excluded.mentionsFamily++, false);
    return true;
  };
  for (const n of packet.notes as Note[]) {
    if (n.date > today) {
      excluded.outOfWindow++;
      continue;
    }
    if (!admit(n.sourceId, n.text, n.date)) continue;
    kept.push(
      scoreItem(
        {
          id: n.id,
          kind: "note",
          date: n.date,
          time: null,
          text: n.text,
          title: firstSentence(n.text),
        },
        today,
      ),
    );
  }
  for (const c of packet.calendar as CalendarEntry[]) {
    const date = c.start.slice(0, 10);
    const text = `${c.title}. ${c.notes}`.trim();
    if (date < today) {
      excluded.outOfWindow++;
      continue;
    }
    if (!admit(c.sourceId, text, date)) continue;
    kept.push(
      scoreItem(
        { id: c.id, kind: "calendar", date, time: c.start.slice(11, 16), text, title: c.title },
        today,
      ),
    );
  }

  // Priorities: the highest-scoring items; related items (two or more shared words) become supporting evidence.
  const ranked = [...kept].sort(
    (a, b) => b.score - a.score || (a.when ?? "9").localeCompare(b.when ?? "9"),
  );
  const groups: Item[][] = [];
  for (const it of ranked) {
    const home = groups.find((g) =>
      g.some((x) => [...x.words].filter((w) => it.words.has(w)).length >= 2),
    );
    if (home) {
      if (home.length < 3) home.push(it);
    } else if (groups.length < 3 && it.score > 0) groups.push([it]);
  }
  const evidence = (x: Item): Evidence => ({
    itemId: x.id,
    kind: x.kind,
    date: x.date,
    quote: quote(x.text),
  });
  const priorities: Priority[] = groups.map((g) => {
    const lead = g[0];
    const title =
      lead.kind === "calendar"
        ? `${lead.title} at ${lead.time} ${lead.date === today ? "today" : `on ${shortDate(lead.date)}`}`
        : lead.title;
    return { title, why: lead.reasons.join(", "), evidence: g.map(evidence), score: lead.score };
  });

  // Not settled: hedged words, and two work meetings at the same time.
  const uncertain: Uncertain[] = kept
    .filter((x) => UNSURE.test(x.text))
    .map((x) => ({ itemId: x.id, date: x.date, question: `Not settled yet: "${quote(x.text)}"` }));
  const meetings = kept
    .filter((x) => x.kind === "calendar")
    .sort((a, b) => a.id.localeCompare(b.id));
  for (let i = 0; i < meetings.length; i++)
    for (let j = 0; j < i; j++)
      if (meetings[i].date === meetings[j].date && meetings[i].time === meetings[j].time)
        uncertain.push({
          itemId: meetings[i].id,
          date: meetings[i].date,
          question: `${meetings[j].title} and ${meetings[i].title} are both at ${meetings[i].time} on ${shortDate(meetings[i].date)}. Which one stays?`,
        });

  const drafts: DraftAction[] = groups.map((g, i) => {
    const lead = g[0];
    const person = /\b(?:send|ask|chase|confirm with|agree [a-z]+ with|to)\s+([A-Z][a-z]+)\b/.exec(
      lead.text,
    )?.[1];
    const text =
      lead.kind === "calendar"
        ? `Prepare for ${lead.title} (${lead.time}): ${lead.text.slice(lead.title.length + 2) || "list what you need"}`
        : person
          ? `Draft a note to ${person} about: ${lead.title}`
          : `Set aside time for: ${lead.title}`;
    return { draftOnly: true as const, text, forPriority: i };
  });

  return { routineId: routine.id, date: today, priorities, uncertain, drafts, excluded };
}
