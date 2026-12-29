/** One run as the app would do it: no network, no logs, counts only, time limit, revoke and delete. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { GRANTS, PACKET } from "../../../prototypes/founder-brief/fixtures";
import { createRoutine } from "../../../prototypes/founder-brief/routine";
import {
  emptyStore,
  revokeAndDelete,
  runOnOpen,
  type Store,
} from "../../../prototypes/founder-brief/runner";

const fresh = (): Store => {
  const r = createRoutine(PACKET, {
    id: "r1",
    owner: "jo",
    sources: ["n-work", "c-work"],
    startDate: "2027-01-11",
    createdAt: "x",
  });
  if (!r.ok) throw new Error(r.refusal);
  return { ...emptyStore(), routine: r.routine, grants: GRANTS };
};
const MON = { date: "2027-01-11", time: "08:10" };

afterEach(() => vi.restoreAllMocks());

describe("a run", () => {
  it("shows a brief on the first open, and nothing on the second", () => {
    const a = runOnOpen(fresh(), PACKET, MON, "2027-01-11T08:10");
    expect(a.brief?.priorities).toHaveLength(3);
    const b = runOnOpen(a.store, PACKET, { ...MON, time: "09:00" }, "2027-01-11T09:00");
    expect(b.brief).toBeNull();
    expect(b.record).toMatchObject({ outcome: "skipped", reason: "already_shown_today" });
  });

  it("makes no network call and writes no log", () => {
    const fetchSpy = vi.fn(() => {
      throw new Error("network used");
    });
    vi.stubGlobal("fetch", fetchSpy);
    const logs = (["log", "info", "warn", "error", "debug"] as const).map((k) =>
      vi.spyOn(console, k),
    );
    runOnOpen(fresh(), PACKET, MON, "2027-01-11T08:10");
    expect(fetchSpy).not.toHaveBeenCalled();
    for (const l of logs) expect(l).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it("keeps a run record of counts and times only, never words", () => {
    const a = runOnOpen(fresh(), PACKET, MON, "2027-01-11T08:10");
    const record = JSON.stringify(a.store.runs);
    for (const w of ["Marlow", "Northlight", "Ruth", "deck", "VAT", "export"])
      expect(record).not.toContain(w);
    expect(Object.keys(a.record).sort()).toEqual([
      "at",
      "items",
      "ms",
      "outcome",
      "reason",
      "routineId",
      "withinLimit",
    ]);
  });

  it("over the time limit, shows nothing and says so", () => {
    let t = 0;
    const slow = () => (t += 2500);
    const a = runOnOpen(fresh(), PACKET, MON, "2027-01-11T08:10", slow);
    expect(a.brief).toBeNull();
    expect(a.record).toMatchObject({
      outcome: "skipped",
      reason: "over_time_limit",
      withinLimit: false,
    });
  });

  it("runs well inside the limit, with little memory", () => {
    const before = process.memoryUsage().heapUsed;
    const times: number[] = [];
    let store = fresh();
    for (const date of ["2027-01-11", "2027-01-12", "2027-01-13", "2027-01-14", "2027-01-15"]) {
      const r = runOnOpen(store, PACKET, { date, time: "08:00" }, `${date}T08:00`);
      store = r.store;
      times.push(r.record.ms);
    }
    const grewMb = (process.memoryUsage().heapUsed - before) / 1e6;
    expect(Math.max(...times)).toBeLessThan(200);
    expect(grewMb).toBeLessThan(20);
  });

  it("revoke deletes every brief, run record and grant, and nothing runs again", () => {
    const a = runOnOpen(fresh(), PACKET, MON, "2027-01-11T08:10");
    const gone = revokeAndDelete(a.store, "2027-01-11T09:00");
    expect(gone).toMatchObject({ briefs: {}, runs: [], grants: [], lastShown: null });
    expect(runOnOpen(gone, PACKET, { date: "2027-01-12", time: "08:00" }, "x").record.reason).toBe(
      "revoked",
    );
  });
});
