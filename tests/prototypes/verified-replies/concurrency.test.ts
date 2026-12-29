/** Atomic version checks and races. Every race runs many times with fresh state. */
import { describe, expect, it } from "vitest";
import { ALEX, H1, SAM } from "../../../prototypes/verified-replies/fixtures";
import { MemoryStore, VersionConflict } from "../../../prototypes/verified-replies/store";
import { act, as, OCC, setup } from "./harness";

const RUNS = 15;

describe("the store", () => {
  it("two writers expecting the same version: one commits, the other gets a conflict", async () => {
    const s = new MemoryStore();
    await s.run(async (tx) => tx.put("requests", "r", { n: 0 }, null));
    const bump = () =>
      s.run(async (tx) => {
        const r = await tx.get<{ n: number }>("requests", "r");
        tx.put("requests", "r", { n: r!.value.n + 1 }, r!.version);
      });
    const results = await Promise.allSettled([bump(), bump()]);
    expect(results.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(
      (results.find((r) => r.status === "rejected") as PromiseRejectedResult).reason,
    ).toBeInstanceOf(VersionConflict);
    expect(s.dump().requests.r).toEqual({ n: 1 });
  });

  it("a step with one stale write writes nothing at all", async () => {
    const s = new MemoryStore();
    await s.run(async (tx) => {
      tx.put("requests", "a", { v: 1 }, null);
      tx.put("occurrences", "b", { v: 1 }, null);
    });
    await expect(
      s.run(async (tx) => {
        tx.put("requests", "a", { v: 2 }, 1);
        tx.put("occurrences", "b", { v: 2 }, 7);
      }),
    ).rejects.toBeInstanceOf(VersionConflict);
    expect(s.dump()).toEqual({ requests: { a: { v: 1 } }, occurrences: { b: { v: 1 } } });
  });

  it("creating the same record twice: the second fails", async () => {
    const s = new MemoryStore();
    const create = () => s.run(async (tx) => tx.put("actions", "x", { by: Math.random() }, null));
    const results = await Promise.allSettled([create(), create()]);
    expect(results.filter((r) => r.status === "rejected")).toHaveLength(1);
  });
});

describe("races in the service", () => {
  it("Alex says yes while Sam cancels: always cancelled, never covered", async () => {
    for (let i = 0; i < RUNS; i++) {
      const h = await setup();
      const id = await h.ask();
      await Promise.all([h.yes(), h.svc.cancel(as(SAM), { actionId: act(), requestId: id })]);
      expect(h.req(id).state).toBe("cancelled");
      expect(h.occ().coverage).toBeNull();
    }
  });

  it("Alex says yes while the time changes: always outdated, never covered", async () => {
    for (let i = 0; i < RUNS; i++) {
      const h = await setup();
      const id = await h.ask();
      await Promise.all([
        h.yes(),
        h.svc.reportOccurrenceChange(as(SAM), {
          actionId: act(),
          householdId: H1,
          occurrenceId: OCC,
          revision: 3,
          startsAt: "2027-01-12T15:30:00Z",
        }),
      ]);
      expect(h.req(id).state).toBe("outdated");
      expect(h.occ()).toMatchObject({ revision: 3, coverage: null });
    }
  });

  it("Alex says yes while being removed: never covered", async () => {
    for (let i = 0; i < RUNS; i++) {
      const h = await setup();
      const id = await h.ask();
      await Promise.all([
        h.yes(),
        h.svc.revokeMember(as(SAM), { actionId: act(), householdId: H1, personId: ALEX }),
      ]);
      expect(h.req(id).state).toBe("revoked");
      expect(h.occ().coverage).toBeNull();
    }
  });

  it("Sam cancels while the worker is sending: Alex may get it, and Sam is told Alex hasn't been told", async () => {
    for (let i = 0; i < RUNS; i++) {
      const h = await setup();
      const p = await h.svc.propose(as(SAM), { ...h.proposal(), actionId: act() });
      if (!p.ok) throw new Error(p.refusal);
      await Promise.all([
        h.svc.deliverDue(),
        h.svc.cancel(as(SAM), { actionId: act(), requestId: p.value.requestId }),
      ]);
      const r = h.req(p.value.requestId);
      expect(r.state).toBe("cancelled");
      expect(r.delivered).toBe(h.sentTo(ALEX).length === 1);
      if (r.delivered)
        expect(await h.statusOf(r.id)).toMatchObject({
          detail: "Alex hasn't been told",
          needsYou: true,
        });
    }
  });

  it("two workers at once: each request is sent once", async () => {
    for (let i = 0; i < RUNS; i++) {
      const h = await setup();
      await h.svc.propose(as(SAM), { ...h.proposal(), actionId: act() });
      await Promise.all([h.svc.deliverDue(), h.svc.deliverDue(), h.svc.deliverDue()]);
      expect(h.sentTo(ALEX)).toHaveLength(1);
    }
  });

  it("coverage always points at an accepted request for the current revision", async () => {
    const h = await setup();
    await h.ask();
    await h.yes();
    const occ = h.occ();
    const covering = occ.coverage ? h.req(occ.coverage.requestId) : null;
    expect(covering?.state).toBe("accepted");
    expect(covering?.revision).toBe(occ.revision);
  });
});
