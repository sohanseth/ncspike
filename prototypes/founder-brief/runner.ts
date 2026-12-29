/**
 * One run, as the app would do it on first open: recheck the routine and every grant, build the brief within the
 * time limit, and keep a run record with counts only. No network, no logging, nothing sent.
 */
import { buildBrief } from "./brief";
import { checkRun } from "./routine";
import type { Brief, Grant, Packet, Routine, RunRecord } from "./types";

export interface Store {
  routine: Routine | null;
  grants: Grant[];
  briefs: Record<string, Brief>;
  runs: RunRecord[];
  lastShown: string | null;
}

export const emptyStore = (): Store => ({
  routine: null,
  grants: [],
  briefs: {},
  runs: [],
  lastShown: null,
});

const clock = () => (globalThis.performance ? globalThis.performance.now() : Date.now());

export function runOnOpen(
  store: Store,
  packet: Packet,
  now: { date: string; time: string },
  at: string,
  elapsed: () => number = clock,
): { store: Store; brief: Brief | null; record: RunRecord } {
  const t0 = elapsed();
  const r = store.routine;
  const skip = (reason: string) => {
    const record: RunRecord = {
      routineId: r?.id ?? "",
      at,
      outcome: "skipped",
      reason,
      items: 0,
      ms: 0,
      withinLimit: true,
    };
    return { store: { ...store, runs: [...store.runs, record] }, brief: null, record };
  };
  if (!r) return skip("no_routine");
  const check = checkRun(r, store.grants, packet, now, store.lastShown);
  if (!check.ok) return skip(check.reason);
  const brief = buildBrief(r, check.sources, packet, now.date);
  const ms = Math.round((elapsed() - t0) * 100) / 100;
  const withinLimit = ms <= r.runtimeLimitMs;
  const items =
    brief.priorities.reduce((n, p) => n + p.evidence.length, 0) + brief.uncertain.length;
  const record: RunRecord = {
    routineId: r.id,
    at,
    outcome: withinLimit ? "brief" : "skipped",
    reason: withinLimit ? null : "over_time_limit",
    items,
    ms,
    withinLimit,
  };
  if (!withinLimit)
    return { store: { ...store, runs: [...store.runs, record] }, brief: null, record };
  return {
    store: {
      ...store,
      briefs: { ...store.briefs, [now.date]: brief },
      runs: [...store.runs, record],
      lastShown: now.date,
    },
    brief,
    record,
  };
}

/** Stop the routine and delete everything it made: briefs and run records. The grants go too. */
export function revokeAndDelete(store: Store, at: string): Store {
  return {
    routine: store.routine ? { ...store.routine, revokedAt: at } : null,
    grants: [],
    briefs: {},
    runs: [],
    lastShown: null,
  };
}
