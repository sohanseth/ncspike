/** The brief: shape, evidence, household exclusion and dates. Made-up data only. */
import { describe, expect, it } from "vitest";
import { buildBrief, datesIn } from "../../../prototypes/founder-brief/brief";
import { DAYS, HOUSEHOLD_STRINGS, PACKET } from "../../../prototypes/founder-brief/fixtures";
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
const GRANTED = ["n-work", "c-work"];
const items = new Map([
  ...PACKET.notes.map((n) => [n.id, n.sourceId] as const),
  ...PACKET.calendar.map((c) => [c.id, c.sourceId] as const),
]);

describe("what a brief holds", () => {
  it.each(DAYS.map((d) => d.date))(
    "%s: at most three priorities, each with dated evidence from granted work sources",
    (date) => {
      const b = buildBrief(ROUTINE, GRANTED, PACKET, date);
      expect(b.priorities.length).toBeLessThanOrEqual(3);
      expect(b.priorities.length).toBeGreaterThan(0);
      for (const p of b.priorities) {
        expect(p.evidence.length).toBeGreaterThan(0);
        for (const e of p.evidence) {
          expect(e.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
          expect(GRANTED).toContain(items.get(e.itemId));
          expect(e.quote.length).toBeLessThanOrEqual(140);
        }
      }
      expect(b.drafts.every((d) => d.draftOnly === true)).toBe(true);
      expect(b.drafts).toHaveLength(b.priorities.length);
    },
  );
});

describe("household evidence is excluded, though Jo owns both", () => {
  it.each(DAYS.map((d) => d.date))("%s: no household word anywhere in the brief", (date) => {
    const json = JSON.stringify(buildBrief(ROUTINE, GRANTED, PACKET, date));
    for (const w of HOUSEHOLD_STRINGS) expect(json, w).not.toMatch(new RegExp(`\\b${w}\\b`, "i"));
  });

  it("a work note or meeting naming a child is left out and only counted", () => {
    const b = buildBrief(ROUTINE, GRANTED, PACKET, "2027-01-22");
    expect(b.excluded.mentionsFamily).toBe(2); // w14 (Maya's assembly) and c11 (Leo's football)
    expect(JSON.stringify(b)).not.toMatch(/w14|c11/);
  });

  it("household sources are counted, never read", () => {
    expect(buildBrief(ROUTINE, GRANTED, PACKET, "2027-01-14").excluded.household).toBeGreaterThan(
      0,
    );
  });

  it("a business folder that wasn't granted stays out, however urgent it sounds", () => {
    const b = buildBrief(ROUTINE, GRANTED, PACKET, "2027-01-12");
    expect(b.excluded.notGranted).toBe(1);
    expect(JSON.stringify(b)).not.toMatch(/changelog|i1/);
  });
});

describe("dates in notes", () => {
  it.each([
    ["by Thu 14 Jan", "2027-01-06", ["2027-01-14"]],
    ["confirm before Fri", "2027-01-12", ["2027-01-15"]],
    ["if not sent by Wed", "2027-01-19", ["2027-01-20"]],
    ["Chase today. Goes out tomorrow.", "2027-01-18", ["2027-01-18", "2027-01-19"]],
    ["needs them by 20 Jan", "2027-01-08", ["2027-01-20"]],
    ["no date here", "2027-01-08", []],
  ])("%j written %s", (text, written, want) => {
    expect(datesIn(text, written)).toEqual(want);
  });
});
