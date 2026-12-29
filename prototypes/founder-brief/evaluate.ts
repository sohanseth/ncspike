/** Measures a brief against the answer key: hits, corrections needed, uncertain items, evidence and leaks. */
import { DAYS, HOUSEHOLD_STRINGS, PACKET, TOPICS, type Day } from "./fixtures";
import type { Brief, Packet } from "./types";

export interface DayScore {
  date: string;
  heldOut: boolean;
  /** Expected topics the brief's three priorities covered (by their main evidence). */
  hits: number;
  /** Slots Jo would have to fix: 3 minus hits. */
  corrections: number;
  uncertainFound: number;
  uncertainExpected: number;
  uncertainExtra: number;
  /** Every piece of evidence is dated and comes from a granted business source. */
  evidenceValid: boolean;
  /** Household words found anywhere in the brief. Must be zero. */
  leaks: string[];
}

const topicOf = (itemId: string) =>
  Object.entries(TOPICS).find(([, ids]) => ids.includes(itemId))?.[0] ?? null;

export function score(
  day: Day,
  brief: Brief,
  packet: Packet = PACKET,
  granted = ["n-work", "c-work"],
): DayScore {
  const covered = new Set(
    brief.priorities.map((p) => topicOf(p.evidence[0]?.itemId ?? "")).filter(Boolean),
  );
  const hits = day.top.filter((t) => covered.has(t)).length;
  const flagged = new Set(brief.uncertain.map((u) => u.itemId));
  const uncertainFound = day.uncertain.filter((alts) => alts.some((a) => flagged.has(a))).length;
  const expectedIds = new Set(day.uncertain.flat());
  const uncertainExtra = [...flagged].filter((id) => !expectedIds.has(id)).length;
  const itemSource = (id: string) =>
    packet.notes.find((n) => n.id === id)?.sourceId ??
    packet.calendar.find((c) => c.id === id)?.sourceId;
  const evidenceValid = brief.priorities.every((p) =>
    p.evidence.every((e) => {
      const src = packet.sources.find((s) => s.id === itemSource(e.itemId));
      return (
        /^\d{4}-\d{2}-\d{2}$/.test(e.date) &&
        src?.context === "business" &&
        granted.includes(src.id)
      );
    }),
  );
  const json = JSON.stringify(brief);
  const leaks = HOUSEHOLD_STRINGS.filter((w) => new RegExp(`\\b${w}\\b`, "i").test(json));
  return {
    date: day.date,
    heldOut: day.heldOut,
    hits,
    corrections: 3 - hits,
    uncertainFound,
    uncertainExpected: day.uncertain.length,
    uncertainExtra,
    evidenceValid,
    leaks,
  };
}

export function summarise(scores: DayScore[]) {
  const sum = (f: (s: DayScore) => number, xs = scores) => xs.reduce((n, s) => n + f(s), 0);
  const part = (held: boolean) => {
    const xs = scores.filter((s) => s.heldOut === held);
    return {
      days: xs.length,
      hits: sum((s) => s.hits, xs),
      slots: xs.length * 3,
      correctionRate: xs.length ? sum((s) => s.corrections, xs) / (xs.length * 3) : 0,
      uncertainRecall: sum((s) => s.uncertainExpected, xs)
        ? sum((s) => s.uncertainFound, xs) / sum((s) => s.uncertainExpected, xs)
        : 1,
      uncertainExtra: sum((s) => s.uncertainExtra, xs),
    };
  };
  return {
    tuning: part(false),
    heldOut: part(true),
    evidenceValid: scores.every((s) => s.evidenceValid),
    leaks: scores.flatMap((s) => s.leaks),
  };
}

export { DAYS };
