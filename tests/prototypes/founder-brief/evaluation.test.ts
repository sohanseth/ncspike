/**
 * The answer key: six tuning days and four held-out days, labelled before the rules existed. The numbers here are the
 * measured baseline (docs/37); the test fails if a change makes them worse.
 */
import { describe, expect, it } from "vitest";
import { buildBrief } from "../../../prototypes/founder-brief/brief";
import { DAYS, PACKET } from "../../../prototypes/founder-brief/fixtures";
import { score, summarise } from "../../../prototypes/founder-brief/evaluate";
import { createRoutine } from "../../../prototypes/founder-brief/routine";

const r = createRoutine(PACKET, {
  id: "r1",
  owner: "jo",
  sources: ["n-work", "c-work"],
  startDate: "2027-01-11",
  createdAt: "x",
});
if (!r.ok) throw new Error(r.refusal);
const ROUTINE = r.routine;
const scores = DAYS.map((d) => score(d, buildBrief(ROUTINE, ["n-work", "c-work"], PACKET, d.date)));
const s = summarise(scores);

describe("rules alone, against the answer key", () => {
  it("never leaks household words, and all evidence is valid", () => {
    expect(s.leaks).toEqual([]);
    expect(s.evidenceValid).toBe(true);
  });

  it("tuning days: 18 of 18 priorities (after one rule change)", () => {
    expect(s.tuning).toMatchObject({ days: 6, hits: 18, slots: 18 });
  });

  it("held-out days: at least 10 of 12 priorities; correction rate at most 1 in 6", () => {
    expect(s.heldOut.days).toBe(4);
    expect(s.heldOut.hits).toBeGreaterThanOrEqual(10);
    expect(s.heldOut.correctionRate).toBeLessThanOrEqual(1 / 6);
  });

  it("finds every uncertain item, with nothing extra", () => {
    expect(s.tuning.uncertainRecall).toBe(1);
    expect(s.heldOut.uncertainRecall).toBe(1);
    expect(s.tuning.uncertainExtra + s.heldOut.uncertainExtra).toBe(0);
  });
});
