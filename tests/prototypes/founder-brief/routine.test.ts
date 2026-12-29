/** The routine record and the checks before every run. Made-up data only. */
import { describe, expect, it } from "vitest";
import { GRANTS, PACKET } from "../../../prototypes/founder-brief/fixtures";
import {
  checkRun,
  createRoutine,
  pause,
  resume,
  revoke,
} from "../../../prototypes/founder-brief/routine";
import type { Grant } from "../../../prototypes/founder-brief/types";

const make = (sources = ["n-work", "c-work"]) =>
  createRoutine(PACKET, {
    id: "r1",
    owner: "jo",
    sources,
    startDate: "2027-01-11",
    createdAt: "2027-01-08T09:00",
  });
const routine = () => {
  const r = make();
  if (!r.ok) throw new Error(r.refusal);
  return r.routine;
};
const MON = { date: "2027-01-11", time: "08:10" };

describe("the routine record", () => {
  it("holds owner, purpose, sources, trigger, network, output, limit, expiry and controls", () => {
    expect(routine()).toMatchObject({
      owner: "jo",
      approvedSources: ["n-work", "c-work"],
      trigger: {
        kind: "first_open_weekday",
        weekdays: [0, 1, 2, 3, 4],
        from: "06:00",
        until: "12:00",
      },
      network: "none",
      allowedOutput: { priorities: 3, draftActions: "drafts_only_never_sent" },
      runtimeLimitMs: 2000,
      expires: "2027-02-07",
      reviewOn: "2027-01-24",
      pausedAt: null,
      revokedAt: null,
    });
  });

  it("refuses household sources, even though the same adult owns them", () => {
    expect(make(["n-work", "n-home"])).toEqual({ ok: false, refusal: "household_source" });
    expect(make(["c-family"])).toEqual({ ok: false, refusal: "household_source" });
    expect(make([])).toEqual({ ok: false, refusal: "no_sources" });
    expect(make(["n-made-up"])).toEqual({ ok: false, refusal: "unknown_source" });
  });
});

describe("checked again before every run", () => {
  it("runs on the first open of a weekday morning, once", () => {
    expect(checkRun(routine(), GRANTS, PACKET, MON, null)).toEqual({
      ok: true,
      sources: ["n-work", "c-work"],
    });
    expect(checkRun(routine(), GRANTS, PACKET, MON, "2027-01-11")).toEqual({
      ok: false,
      reason: "already_shown_today",
    });
  });

  it("not at weekends, not outside 06:00–12:00", () => {
    expect(
      checkRun(routine(), GRANTS, PACKET, { date: "2027-01-16", time: "08:00" }, null),
    ).toEqual({ ok: false, reason: "not_a_weekday" });
    expect(
      checkRun(routine(), GRANTS, PACKET, { date: "2027-01-11", time: "05:59" }, null),
    ).toEqual({ ok: false, reason: "outside_window" });
    expect(
      checkRun(routine(), GRANTS, PACKET, { date: "2027-01-11", time: "12:00" }, null),
    ).toEqual({ ok: false, reason: "outside_window" });
  });

  it("stops by itself after four weeks", () => {
    expect(
      checkRun(routine(), GRANTS, PACKET, { date: "2027-02-05", time: "08:00" }, null),
    ).toMatchObject({ ok: true });
    expect(
      checkRun(routine(), GRANTS, PACKET, { date: "2027-02-08", time: "08:00" }, null),
    ).toEqual({ ok: false, reason: "expired" });
  });

  it("pause, resume and revoke", () => {
    const p = pause(routine(), "2027-01-11T08:00");
    expect(checkRun(p, GRANTS, PACKET, MON, null)).toEqual({ ok: false, reason: "paused" });
    expect(checkRun(resume(p), GRANTS, PACKET, MON, null)).toMatchObject({ ok: true });
    expect(checkRun(revoke(routine(), "2027-01-11T08:00"), GRANTS, PACKET, MON, null)).toEqual({
      ok: false,
      reason: "revoked",
    });
  });

  it("a source whose grant was withdrawn is left out at the very next run", () => {
    const withdrawn: Grant[] = GRANTS.map((g) =>
      g.sourceId === "c-work" ? { ...g, revokedAt: "2027-01-11T07:00" } : g,
    );
    expect(checkRun(routine(), withdrawn, PACKET, MON, null)).toEqual({
      ok: true,
      sources: ["n-work"],
    });
    const none = GRANTS.map((g) => ({ ...g, revokedAt: "2027-01-11T07:00" }));
    expect(checkRun(routine(), none, PACKET, MON, null)).toEqual({
      ok: false,
      reason: "no_sources_granted",
    });
  });

  it("a grant alone adds nothing: the source must also be approved, and business", () => {
    const extra: Grant[] = [
      ...GRANTS,
      { sourceId: "n-ideas", grantedAt: "x", revokedAt: null },
      { sourceId: "n-home", grantedAt: "x", revokedAt: null },
    ];
    expect(checkRun(routine(), extra, PACKET, MON, null)).toEqual({
      ok: true,
      sources: ["n-work", "c-work"],
    });
    const tampered = { ...routine(), approvedSources: ["n-work", "n-home"] };
    expect(checkRun(tampered, extra, PACKET, MON, null)).toEqual({ ok: true, sources: ["n-work"] });
  });
});
