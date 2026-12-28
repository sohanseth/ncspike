// Assignment 05 acceptance cases: notice 73 (Briefs/05) through the offline slice, made-up data only. These run on
// any computer; the same slice on a real iPhone is in docs/30-offline-proof.md (unverified until someone runs it).
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import type { ModelCall, Raw } from "@/lib/reader/family-engine";
import {
  NOTICE_73,
  NOTICE_73_CORRECTED,
  approve,
  edit,
  emptyState,
  headsUpsFor,
  load,
  manualProposal,
  readNotice,
  receive,
  save,
  seedSeries,
  skip,
  week,
  weekdayOf,
  type OfflineState,
  type Storage,
} from "@/lib/today/offline";

const TODAY = "2027-01-12"; // a Tuesday
const AT = "2027-01-12T08:12";
const fresh = () => emptyState(seedSeries(TODAY));
const memory = (): Storage & { data: Map<string, string> } => {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
};
const replying =
  (items: Raw[]): ModelCall =>
  async () =>
    items;
const AGREES: Raw[] = [
  {
    type: "closure",
    title: "Drama club cancelled",
    when: "today",
    quote: "Drama club is cancelled today.",
  },
  {
    type: "event",
    title: "Collect children at the main gate",
    when: "today",
    time: "3:15 pm",
    quote: "Please collect children at the main gate at 3:15 pm instead of 4:00 pm.",
  },
];

async function addNotice(s: OfflineState, text: string, at = AT, model: ModelCall | null = null) {
  const read = await readNotice(text, s, { today: at.slice(0, 10), model });
  return { ...receive(s, text, read.proposals, at), read };
}
async function approved73() {
  const { state } = await addNotice(fresh(), NOTICE_73);
  const p = state.proposals[0];
  return approve(state, p.id, {
    actionId: "a1",
    expectedRevision: 1,
    now: AT,
    remindersAllowed: true,
  }).state;
}

describe("offline proof: notice 73", () => {
  it("1. interprets the cancellation and the new collection time, with the evidence for each", async () => {
    const { state, read } = await addNotice(fresh(), NOTICE_73);
    expect(read.runs.map((r) => r.reader)).toEqual(["rules"]);
    expect(state.proposals).toHaveLength(1);
    const p = state.proposals[0];
    expect(p.occurrenceId).toBe("maya-drama@2027-01-12");
    expect(p.change).toEqual({
      cancelled: true,
      before: "16:00",
      time: "15:15",
      place: "main gate",
    });
    expect(p.uncertain).toEqual({});
    expect(p.evidence.find((e) => e.field === "status")?.quote).toBe(
      "Drama club is cancelled today.",
    );
    expect(p.evidence.find((e) => e.field === "time")?.quote).toContain(
      "3:15 pm instead of 4:00 pm",
    );
    expect(p.evidence.find((e) => e.field === "series")).toMatchObject({ by: "your setup" });
  });

  it("2. nothing is made of 'Next week is unchanged'", async () => {
    const { read } = await addNotice(fresh(), NOTICE_73);
    expect(read.proposals.every((p) => p.date === TODAY)).toBe(true);
  });

  it("3. the parent edits the time; a badly written time is refused", async () => {
    const { state } = await addNotice(fresh(), NOTICE_73);
    const p = state.proposals[0];
    expect(edit(state, p.id, "time", "3pm", { actionId: "e0", at: AT, today: TODAY }).ok).toBe(
      false,
    );
    const r = edit(state, p.id, "time", "15:20", { actionId: "e1", at: AT, today: TODAY });
    expect(r.ok).toBe(true);
    expect(r.state.proposals[0].change.time).toBe("15:20");
    expect(r.state.proposals[0].edits).toBe(1);
    expect(r.state.proposals[0].evidence.at(-1)).toEqual({
      field: "time",
      quote: "15:20",
      by: "you",
    });
  });

  it("4. approving changes today's occurrence only; next week stays as it was", async () => {
    const s = await approved73();
    const rows = week(s, TODAY, 14);
    expect(rows.map((r) => [r.date, r.revision, r.cancelled, r.time])).toEqual([
      ["2027-01-12", 2, true, "15:15"],
      ["2027-01-19", 1, false, "16:00"],
    ]);
    expect(rows[0].label).toBe("Maya · Drama club cancelled · collect 3:15 pm, main gate");
  });

  it("5. one known local reminder, an hour before the approved time", async () => {
    const s = await approved73();
    expect(s.occurrences["maya-drama@2027-01-12"].reminder).toEqual({
      state: "scheduled",
      at: "2027-01-12T14:15",
      forRevision: 2,
    });
    expect(headsUpsFor(s, AT)).toEqual([
      {
        id: "nc.headsup.proof-maya-drama@2027-01-12",
        at: "2027-01-12T14:15",
        title: "Maya: collect at 3:15 pm",
        body: "Drama club is cancelled. Main gate.",
      },
    ]);
  });

  it("6. reminders not allowed, or too late: said plainly, nothing scheduled", async () => {
    const { state } = await addNotice(fresh(), NOTICE_73);
    const id = state.proposals[0].id;
    const off = approve(state, id, {
      actionId: "a",
      expectedRevision: 1,
      now: AT,
      remindersAllowed: false,
    }).state;
    expect(off.occurrences["maya-drama@2027-01-12"].reminder.state).toBe("not_permitted");
    const late = approve(state, id, {
      actionId: "b",
      expectedRevision: 1,
      now: "2027-01-12T14:40",
      remindersAllowed: true,
    }).state;
    expect(late.occurrences["maya-drama@2027-01-12"].reminder.state).toBe("too_late");
    expect(headsUpsFor(late, "2027-01-12T14:40")).toEqual([]);
  });

  it("7. the same notice again changes nothing; the same tap twice applies once", async () => {
    const s = await approved73();
    const again = await addNotice(s, `  ${NOTICE_73.toUpperCase()} `, "2027-01-12T08:20");
    expect(again.outcome).toBe("duplicate");
    expect(again.state.proposals).toEqual(s.proposals);
    expect(again.state.occurrences).toEqual(s.occurrences);
    const twice = approve(s, s.proposals[0].id, {
      actionId: "a1",
      expectedRevision: 1,
      now: AT,
      remindersAllowed: true,
    });
    expect(twice.ok).toBe(true);
    expect(twice.state).toBe(s);
  });

  it("8. a corrected notice waits as a revision for review, and approving it moves the reminder", async () => {
    const s = await approved73();
    const { state, outcome } = await addNotice(s, NOTICE_73_CORRECTED, "2027-01-12T10:02");
    expect(outcome).toBe("added");
    const p = state.proposals.find((q) => q.status === "pending")!;
    expect(p).toMatchObject({ kind: "revision", baseRevision: 2, change: { time: "15:30" } });
    expect(state.activity[0].kind).toBe("revision_received");
    expect(state.occurrences["maya-drama@2027-01-12"].time).toBe("15:15"); // not applied until approved
    const done = approve(state, p.id, {
      actionId: "a2",
      expectedRevision: 2,
      now: "2027-01-12T10:05",
      remindersAllowed: true,
    }).state;
    expect(done.occurrences["maya-drama@2027-01-12"]).toMatchObject({ revision: 3, time: "15:30" });
    expect(done.occurrences["maya-drama@2027-01-12"].reminder.at).toBe("2027-01-12T14:30");
    expect(week(done, TODAY)[1]).toMatchObject({ revision: 1, time: "16:00" });
  });

  it("9. an approval made on an older reading is refused", async () => {
    const s = await approved73();
    const { state } = await addNotice(s, NOTICE_73_CORRECTED, "2027-01-12T10:02");
    const p = state.proposals.find((q) => q.status === "pending")!;
    const r = approve(state, p.id, {
      actionId: "old",
      expectedRevision: 1,
      now: "2027-01-12T10:05",
      remindersAllowed: true,
    });
    expect(r.ok).toBe(false);
    expect(r.state.occurrences["maya-drama@2027-01-12"].revision).toBe(2);
    expect(r.state.activity[0].kind).toBe("refused");
  });

  it("10. date ambiguity: 'today' on a day the club doesn't meet is a question, and approval waits for an answer", async () => {
    const wednesday = "2027-01-13T08:12";
    expect(weekdayOf("2027-01-13")).toBe(2);
    const { state } = await addNotice(fresh(), NOTICE_73, wednesday);
    const p = state.proposals[0];
    expect(p.uncertain.date).toMatch(/Tuesdays.*Wednesday/);
    expect(
      approve(state, p.id, {
        actionId: "x",
        expectedRevision: 1,
        now: wednesday,
        remindersAllowed: true,
      }).ok,
    ).toBe(false);
    const fixed = edit(state, p.id, "date", "2027-01-12", {
      actionId: "d",
      at: wednesday,
      today: "2027-01-13",
    });
    expect(fixed.state.proposals[0]).toMatchObject({
      date: "2027-01-12",
      occurrenceId: "maya-drama@2027-01-12",
      uncertain: {},
    });
  });

  it("11. a different 'instead of' time from the parent's own is a question too", async () => {
    const text = NOTICE_73.replace("4:00 pm", "4:30 pm");
    const { state } = await addNotice(fresh(), text);
    expect(state.proposals[0].uncertain.time).toBe(
      "The notice says instead of 4:30 pm; you have 4:00 pm.",
    );
  });

  it("12. restart: saved privately, read back the same; a damaged save starts again without crashing", async () => {
    const s = await approved73();
    const store = memory();
    save(store, s);
    expect(load(store, seedSeries(TODAY))).toEqual({ state: s, error: "" });
    store.setItem("nc.offline-proof.v0", "{not json");
    const broken = load(store, seedSeries(TODAY));
    expect(broken.state.proposals).toEqual([]);
    expect(broken.error).toMatch(/started again/);
  });
});

describe("offline proof: Apple's model, and without it", () => {
  it("13. model agrees with the rules: one change, read both ways, timed", async () => {
    let t = 0;
    const read = await readNotice(NOTICE_73, fresh(), {
      today: TODAY,
      model: replying(AGREES),
      now: () => (t += 5),
    });
    expect(read.runs.map((r) => [r.reader, r.used, r.items, r.error])).toEqual([
      ["rules", true, 2, ""],
      ["model", true, 2, ""],
    ]);
    expect(read.runs.every((r) => r.ms === 5)).toBe(true);
    expect(read.proposals).toHaveLength(1);
    expect(read.proposals[0]).toMatchObject({
      foundBy: "rules and model",
      uncertain: {},
      change: { time: "15:15" },
    });
  });

  it("14. model reads the old time as the new one: the field is marked for the parent; an invented time is dropped", async () => {
    const swapped = AGREES.map((r) => (r.time ? { ...r, time: "4:00 pm" } : r));
    const read = await readNotice(NOTICE_73, fresh(), { today: TODAY, model: replying(swapped) });
    expect(read.proposals[0].uncertain.time).toBe(
      "Two readings: 3:15 pm and 4:00 pm. Which is right?",
    );
    const invented = AGREES.map((r) => (r.time ? { ...r, time: "3:50 pm" } : r)); // 50 isn't in the notice
    const read2 = await readNotice(NOTICE_73, fresh(), { today: TODAY, model: replying(invented) });
    expect(read2.model[0].change.time).toBeNull();
    expect(read2.proposals[0]).toMatchObject({ uncertain: {}, change: { time: "15:15" } });
  });

  it("15. missing model or unsupported iPhone: the rules alone, the error recorded, no remote fallback", async () => {
    const missing: ModelCall = async () => {
      throw new Error("modelNotReady");
    };
    const read = await readNotice(NOTICE_73, fresh(), { today: TODAY, model: missing });
    expect(read.runs[1]).toMatchObject({
      reader: "model",
      used: false,
      items: 0,
      error: "modelNotReady",
    });
    expect(read.proposals[0]).toMatchObject({
      foundBy: "rules",
      change: { time: "15:15", cancelled: true },
    });
  });

  it("16. a model reply that quotes words not in the notice is thrown away", async () => {
    const made: Raw[] = [
      {
        type: "event",
        title: "Pickup",
        when: "today",
        time: "2:00 pm",
        quote: "Collect at 2pm from the hall.",
      },
    ];
    const read = await readNotice(NOTICE_73, fresh(), { today: TODAY, model: replying(made) });
    expect(read.runs[1].items).toBe(0);
    expect(read.proposals[0].foundBy).toBe("rules");
  });

  it("17. the manual path: the parent says it themselves, with no notice and no reader", () => {
    const s = fresh();
    const p = manualProposal(s, {
      seriesId: "maya-drama",
      date: TODAY,
      cancelled: true,
      time: "15:15",
      place: "main gate",
      at: AT,
    });
    const r = receive(s, `manual ${p.id}`, [p], AT);
    const done = approve(r.state, p.id, {
      actionId: "m",
      expectedRevision: 1,
      now: AT,
      remindersAllowed: true,
    }).state;
    expect(done.occurrences["maya-drama@2027-01-12"]).toMatchObject({
      revision: 2,
      cancelled: true,
      time: "15:15",
    });
  });

  it("18. skipping leaves the week as it was", async () => {
    const { state } = await addNotice(fresh(), NOTICE_73);
    const s = skip(state, state.proposals[0].id, { actionId: "s", at: AT });
    expect(week(s, TODAY)[0]).toMatchObject({ revision: 1, time: "16:00", cancelled: false });
  });

  it("19. the worker stays away from network, files, messages and credentials", () => {
    for (const f of ["src/lib/today/offline.ts", "src/lib/reader/family-engine.ts"]) {
      const src = readFileSync(f, "utf8").replace(/\/\/.*$/gm, "");
      expect(src, f).not.toMatch(
        /\bfetch\(|XMLHttpRequest|WebSocket|sendBeacon|localStorage|indexedDB|document\.cookie|@capacitor|supabase|node:fs|import\(/,
      );
      for (const m of src.matchAll(/from\s+"([^"]+)"/g))
        expect(["@/lib/reader/family-engine"], `${f} imports ${m[1]}`).toContain(m[1]);
    }
  });

  it("20. Activity never repeats the notice's own words", async () => {
    const s = await approved73();
    for (const a of s.activity) expect(a.summary).not.toMatch(/collect children|main gate at/i);
  });
});
