/**
 * Assignment 14: the twelve scenarios, plus who is responsible for unresolved requests.
 * Development only: in-memory service, simulated in-app channel, made-up households.
 */
import { describe, expect, it } from "vitest";
import { classify } from "../../../prototypes/verified-replies/service";
import { ALEX, JORDAN, PRIYA, SAM, SAM_VIEW } from "../../../prototypes/verified-replies/fixtures";
import { act, as, msg, OCC, SAM_VIEW_330, setup } from "./harness";

describe("S01 cancellation", () => {
  it("cancelled before sending: nothing is ever sent", async () => {
    const h = await setup();
    const p = await h.svc.propose(as(SAM), { ...h.proposal(), actionId: act() });
    if (!p.ok) throw new Error(p.refusal);
    const c = await h.svc.cancel(as(SAM), { actionId: act(), requestId: p.value.requestId });
    expect(c).toEqual({ ok: true, value: { state: "cancelled" } });
    await h.svc.deliverDue();
    expect(h.channel.calls).toHaveLength(0);
    expect(await h.statusOf(p.value.requestId)).toEqual({
      label: "Cancelled",
      detail: null,
      needsYou: false,
    });
  });

  it("cancelled after sending, without a message: Alex's yes no longer counts and Sam is told Alex doesn't know", async () => {
    const h = await setup();
    const id = await h.ask();
    await h.svc.cancel(as(SAM), { actionId: act(), requestId: id });
    expect(await h.statusOf(id)).toMatchObject({ detail: "Alex hasn't been told", needsYou: true });
    expect((await h.view()).attention).toContainEqual({
      kind: "tell_recipient",
      requestId: id,
      recipient: ALEX,
    });

    const y = await h.yes();
    expect(y).toEqual({ ok: true, value: { counted: false, state: "cancelled" } });
    expect(h.occ().coverage).toBeNull();
    const inbox = await h.svc.inbox(as(ALEX));
    expect(inbox.ok && inbox.value).toEqual([
      { token: h.tokenOf(id), status: "Sam withdrew this request.", payload: null },
    ]);
  });

  it("cancelled after a yes, with a message: coverage is released and Alex gets exactly the approved words", async () => {
    const h = await setup();
    const id = await h.ask();
    await h.yes();
    expect(h.occ().coverage?.by).toBe(ALEX);
    await h.svc.cancel(as(SAM), {
      actionId: act(),
      requestId: id,
      notice: "Sorry Alex, plans changed. No need now.",
    });
    expect(h.occ().coverage).toBeNull();
    await h.svc.deliverDue();
    const notices = h.sentTo(ALEX).filter((s) => s.payload.kind === "update");
    expect(notices.map((s) => s.payload)).toEqual([
      {
        kind: "update",
        token: h.tokenOf(id),
        from: "Sam",
        text: "Sorry Alex, plans changed. No need now.",
      },
    ]);
    expect(await h.statusOf(id)).toMatchObject({
      label: "Cancelled",
      detail: "Alex was sent your message",
      needsYou: false,
    });
  });
  it("if the message to Alex fails, Sam still sees it needs doing and can send it again", async () => {
    const h = await setup();
    const id = await h.ask();
    h.channel.failing.add(ALEX);
    await h.svc.cancel(as(SAM), { actionId: act(), requestId: id, notice: "No need now, thanks." });
    await h.svc.deliverDue();
    expect(await h.statusOf(id)).toEqual({
      label: "Cancelled",
      detail: "Couldn't send your message to Alex",
      needsYou: true,
    });
    expect((await h.view()).attention).toContainEqual({
      kind: "tell_recipient",
      requestId: id,
      recipient: ALEX,
    });
    h.channel.failing.delete(ALEX);
    expect(
      await h.svc.sendNotice(as(SAM), {
        actionId: act(),
        requestId: id,
        text: "No need now, thanks.",
      }),
    ).toEqual({ ok: true, value: null });
    await h.svc.deliverDue();
    expect(await h.statusOf(id)).toEqual({
      label: "Cancelled",
      detail: "Alex was sent your message",
      needsYou: false,
    });
    expect(h.sentTo(ALEX).filter((x) => x.payload.kind === "update")).toHaveLength(1);
  });
});

describe("S02 double tap", () => {
  it("Send tapped twice at once: one request, one message", async () => {
    const h = await setup();
    const intent = { ...h.proposal(), actionId: "send-1" };
    const [a, b] = await Promise.all([
      h.svc.propose(as(SAM), intent),
      h.svc.propose(as(SAM), intent),
    ]);
    expect(a).toEqual(b);
    expect(h.requests()).toHaveLength(1);
    await Promise.all([h.svc.deliverDue(), h.svc.deliverDue()]);
    expect(h.sentTo(ALEX)).toHaveLength(1);
  });

  it("the same request from a second device, with a new action id, is refused", async () => {
    const h = await setup();
    await h.ask();
    const again = await h.svc.propose(as(SAM), { ...h.proposal(), actionId: act() });
    expect(again).toMatchObject({ ok: false, refusal: "already_asked" });
  });

  it("Yes tapped twice: one acceptance, the second recorded as a repeat", async () => {
    const h = await setup();
    const id = await h.ask();
    const tap = { messageId: "alex-tap-1", token: h.token(), answer: "yes" as const };
    const [a, b] = await Promise.all([h.svc.reply(as(ALEX), tap), h.svc.reply(as(ALEX), tap)]);
    expect(a).toEqual(b);
    const cover = h.occ().coverage;
    const again = await h.yes();
    expect(again).toEqual({ ok: true, value: { counted: false, state: "accepted" } });
    expect(h.occ().coverage).toEqual(cover);
    expect(h.req(id).replies.map((r) => r.effect)).toEqual(["counted", "repeat"]);
  });

  it("Cancel tapped twice returns the same result", async () => {
    const h = await setup();
    const id = await h.ask();
    const intent = { actionId: "cancel-1", requestId: id };
    const [a, b] = await Promise.all([
      h.svc.cancel(as(SAM), intent),
      h.svc.cancel(as(SAM), intent),
    ]);
    expect(a).toEqual({ ok: true, value: { state: "cancelled" } });
    expect(b).toEqual(a);
  });
});

describe("S03 failed delivery", () => {
  it("is shown as not reached, never retried on its own, and no one else is asked", async () => {
    const h = await setup();
    h.channel.failing.add(ALEX);
    const id = await h.ask();
    expect(h.req(id).state).toBe("not_delivered");
    await h.svc.deliverDue();
    expect(h.channel.calls).toHaveLength(1);
    expect(await h.statusOf(id)).toEqual({
      label: "Couldn't reach Alex",
      detail: "Nobody else has been asked",
      needsYou: true,
    });
    const attention = (await h.view()).attention;
    expect(attention).toContainEqual({
      kind: "uncovered",
      occurrenceId: OCC,
      because: "not_delivered",
      backups: [PRIYA],
    });
    expect(h.requests().every((r) => r.recipient === ALEX)).toBe(true);
    expect(h.channel.outbox).toHaveLength(0);
  });

  it("Sam retries: authority is checked again and the second attempt goes through", async () => {
    const h = await setup();
    h.channel.failing.add(ALEX);
    const id = await h.ask();
    h.channel.failing.delete(ALEX);
    expect(await h.svc.retry(as(SAM), { actionId: act(), requestId: id })).toEqual({
      ok: true,
      value: null,
    });
    await h.svc.deliverDue();
    expect(h.req(id).state).toBe("waiting");
    expect(h.req(id).attempts.map((a) => [a.key.split("#")[1], a.outcome])).toEqual([
      ["1", "failed"],
      ["2", "delivered"],
    ]);
  });

  it("no retry after the reply deadline", async () => {
    const h = await setup();
    h.channel.failing.add(ALEX);
    const id = await h.ask();
    h.at("2027-01-12T12:00:00Z");
    expect(await h.svc.retry(as(SAM), { actionId: act(), requestId: id })).toMatchObject({
      ok: false,
      refusal: "expired",
    });
  });
});

describe("S04 acceptance", () => {
  it("a yes from Alex to the current revision covers the pickup; collection stays unknown", async () => {
    const h = await setup();
    const id = await h.ask();
    h.at("2027-01-12T09:00:00Z");
    expect(await h.yes()).toEqual({ ok: true, value: { counted: true, state: "accepted" } });
    expect(h.occ().coverage).toEqual({
      requestId: id,
      by: ALEX,
      revision: 2,
      at: "2027-01-12T09:00:00Z",
    });
    expect(h.occ().collection).toBeNull();
    expect(await h.statusOf(id)).toEqual({
      label: "Alex said yes",
      detail: "Collection not confirmed",
      needsYou: false,
    });
    const inbox = await h.svc.inbox(as(ALEX));
    expect(inbox.ok && inbox.value[0].status).toBe("You said yes. Sam can see it.");
  });

  it("only the named, signed-in recipient can answer", async () => {
    const h = await setup();
    const id = await h.ask();
    const token = h.token();
    for (const who of [PRIYA, JORDAN, SAM]) {
      expect(await h.yes(who, token)).toMatchObject({ ok: false, refusal: "not_recipient" });
    }
    expect(await h.svc.reply(null, { messageId: msg(), token, answer: "yes" })).toMatchObject({
      refusal: "not_signed_in",
    });
    expect(await h.yes(ALEX, "tok-made-up")).toMatchObject({ refusal: "not_found" });
    expect(h.req(id).replies).toEqual([]);
    expect(h.occ().coverage).toBeNull();
  });

  it("collection is a separate report, with who made it", async () => {
    const h = await setup();
    const id = await h.ask();
    await h.yes();
    expect(
      await h.svc.reportCollection(as(PRIYA), {
        actionId: act(),
        occurrenceId: OCC,
        collected: true,
      }),
    ).toMatchObject({
      refusal: "not_authorised",
    });
    h.at("2027-01-12T15:20:00Z");
    await h.svc.reportCollection(as(ALEX), { actionId: act(), occurrenceId: OCC, collected: true });
    expect(h.occ().collection).toEqual({
      status: "collected",
      by: ALEX,
      at: "2027-01-12T15:20:00Z",
      revision: 2,
    });
    expect(await h.statusOf(id)).toMatchObject({
      label: "Alex said yes",
      detail: "Alex says the pickup happened",
    });
  });
});

describe("S05 decline", () => {
  it("a no leaves the pickup uncovered for Sam, and the backup is only suggested", async () => {
    const h = await setup();
    const id = await h.ask();
    expect(await h.no()).toEqual({ ok: true, value: { counted: true, state: "declined" } });
    expect(h.occ().coverage).toBeNull();
    expect(await h.statusOf(id)).toEqual({
      label: "Alex said no",
      detail: "Nobody else has been asked",
      needsYou: true,
    });
    expect((await h.view()).attention).toContainEqual({
      kind: "uncovered",
      occurrenceId: OCC,
      because: "declined",
      backups: [PRIYA],
    });
    expect(h.channel.calls.map((c) => c.to)).toEqual([ALEX]);
  });

  it("Alex can change a no to a yes before the deadline", async () => {
    const h = await setup();
    await h.ask();
    await h.no();
    expect(await h.yes()).toEqual({ ok: true, value: { counted: true, state: "accepted" } });
  });

  it("withdrawing a yes before the pickup releases coverage", async () => {
    const h = await setup();
    await h.ask();
    await h.yes();
    expect(await h.no()).toEqual({ ok: true, value: { counted: true, state: "declined" } });
    expect(h.occ().coverage).toBeNull();
  });
  it("a no, then a yes after noon: kept, not counted, and Sam can count it", async () => {
    const h = await setup();
    const id = await h.ask();
    await h.no();
    h.at("2027-01-12T12:30:00Z");
    expect(await h.yes()).toEqual({ ok: true, value: { counted: false, state: "declined" } });
    expect(h.occ().coverage).toBeNull();
    expect(await h.statusOf(id)).toMatchObject({
      label: "Alex said no",
      detail: "Alex said yes after 12:00",
    });
    expect((await h.view()).attention).toContainEqual({ kind: "late_yes", requestId: id });
    expect(await h.svc.countYes(as(SAM), { actionId: act(), requestId: id })).toEqual({
      ok: true,
      value: null,
    });
    expect(h.occ().coverage?.by).toBe(ALEX);
  });
});

describe("S06 silence at noon", () => {
  it("no reply by 12:00 goes to Sam; nobody else is contacted", async () => {
    const h = await setup();
    const id = await h.ask();
    h.at("2027-01-12T11:59:00Z");
    expect(await h.svc.expireDue()).toEqual([]);
    h.at("2027-01-12T12:00:00Z");
    expect(await h.svc.expireDue()).toEqual([id]);
    expect(await h.statusOf(id)).toEqual({
      label: "No reply from Alex by 12:00",
      detail: "Nobody else has been asked",
      needsYou: true,
    });
    expect((await h.view()).attention).toContainEqual({
      kind: "uncovered",
      occurrenceId: OCC,
      because: "no_reply",
      backups: [PRIYA],
    });
    await h.svc.deliverDue();
    expect(h.channel.calls.map((c) => c.to)).toEqual([ALEX]);
  });

  it("a yes after noon is kept but not counted until Sam counts it", async () => {
    const h = await setup();
    const id = await h.ask();
    h.at("2027-01-12T12:10:00Z");
    // Expiry hasn't run yet: the deadline is still enforced on the reply itself.
    expect(await h.yes()).toEqual({ ok: true, value: { counted: false, state: "no_reply" } });
    expect(h.occ().coverage).toBeNull();
    expect((await h.view()).attention).toContainEqual({ kind: "late_yes", requestId: id });
    expect(await h.statusOf(id)).toMatchObject({ detail: "Alex said yes after 12:00" });
    expect(await h.svc.countYes(as(SAM), { actionId: act(), requestId: id })).toEqual({
      ok: true,
      value: null,
    });
    expect(h.occ().coverage?.by).toBe(ALEX);
  });

  it("Sam can't count a reply that was a no or unclear", async () => {
    const h = await setup();
    const id = await h.ask();
    h.at("2027-01-12T12:10:00Z");
    await h.text("maybe");
    expect(await h.svc.countYes(as(SAM), { actionId: act(), requestId: id })).toMatchObject({
      refusal: "not_allowed_in_state",
    });
  });
});

describe("S07 ambiguous response", () => {
  it("free text that isn't a plain yes or no goes to Sam and covers nothing", async () => {
    const h = await setup();
    const id = await h.ask();
    expect(await h.text("Maybe, I might be a bit late")).toEqual({
      ok: true,
      value: { counted: true, state: "unclear" },
    });
    expect(h.occ().coverage).toBeNull();
    expect((await h.view()).attention).toContainEqual({
      kind: "unclear_reply",
      requestId: id,
      text: "Maybe, I might be a bit late",
    });
    expect(await h.statusOf(id)).toMatchObject({
      label: "Alex replied, but not with a clear yes or no",
      needsYou: true,
    });
    expect(await h.yes()).toEqual({ ok: true, value: { counted: true, state: "accepted" } });
  });

  it.each([
    ["Yes!", "yes"],
    ["yes i can", "yes"],
    ["No", "no"],
    ["I can't", "no"],
    ["No problem!", "unclear"],
    ["yes but I'll be late", "unclear"],
    ["👍", "unclear"],
    ["", "unclear"],
  ])("%j is read as %s", (text, answer) => {
    expect(classify(text)).toBe(answer);
  });
});

describe("S08 late acceptance after reassignment", () => {
  it("Alex's yes after Sam asked Jordan instead never overwrites Jordan's", async () => {
    const h = await setup();
    const alexReq = await h.ask();
    h.at("2027-01-12T10:00:00Z");
    const r = await h.svc.reassign(as(SAM), {
      actionId: act(),
      requestId: alexReq,
      proposal: h.proposal(JORDAN, "Jordan"),
    });
    if (!r.ok) throw new Error(r.refusal);
    await h.svc.deliverDue();
    expect(h.req(alexReq)).toMatchObject({ state: "replaced", replacedBy: r.value.requestId });

    h.at("2027-01-12T10:05:00Z");
    expect(await h.yes(ALEX)).toEqual({ ok: true, value: { counted: false, state: "replaced" } });
    expect(h.occ().coverage).toBeNull();
    expect(await h.yes(JORDAN)).toEqual({ ok: true, value: { counted: true, state: "accepted" } });
    expect(await h.yes(ALEX)).toMatchObject({ value: { counted: false } });
    expect(h.occ().coverage).toMatchObject({ requestId: r.value.requestId, by: JORDAN });
    expect((await h.view()).attention).toContainEqual({
      kind: "tell_recipient",
      requestId: alexReq,
      recipient: ALEX,
    });
    const inbox = await h.svc.inbox(as(ALEX));
    expect(inbox.ok && inbox.value).toEqual([
      { token: h.tokenOf(alexReq), status: "Sam withdrew this request.", payload: null },
    ]);
  });
});

describe("S09 change of pickup time", () => {
  it("a yes for 3:15 pm stops counting when the time moves to 3:30 pm; nothing is resent", async () => {
    const h = await setup();
    const old = await h.ask();
    await h.yes();
    const changed = await h.svc.reportOccurrenceChange(as(SAM), {
      actionId: act(),
      householdId: SAM_VIEW.householdId,
      occurrenceId: OCC,
      revision: 3,
      startsAt: SAM_VIEW_330.occurrence.after,
    });
    expect(changed).toEqual({ ok: true, value: { outdated: [old] } });
    expect(h.occ()).toMatchObject({ revision: 3, coverage: null });
    expect(await h.statusOf(old)).toEqual({
      label: "The time changed after Alex was asked",
      detail: "Alex's reply no longer counts",
      needsYou: true,
    });
    await h.svc.deliverDue();
    expect(h.sentTo(ALEX)).toHaveLength(1);
    expect(await h.yes(ALEX, h.tokenOf(old))).toMatchObject({
      value: { counted: false, state: "outdated" },
    });
  });

  it("asking for the old revision is refused; asking for the new one works", async () => {
    const h = await setup();
    await h.ask();
    await h.svc.reportOccurrenceChange(as(SAM), {
      actionId: act(),
      householdId: SAM_VIEW.householdId,
      occurrenceId: OCC,
      revision: 3,
      startsAt: SAM_VIEW_330.occurrence.after,
    });
    const stale = await h.svc.propose(as(SAM), {
      ...h.proposal(JORDAN, "Jordan"),
      actionId: act(),
    });
    expect(stale).toMatchObject({ ok: false, refusal: "revision_mismatch" });
    h.at(SAM_VIEW_330.clock);
    const fresh = await h.ask(ALEX, "Alex", SAM, SAM_VIEW_330);
    const payload = h.sentTo(ALEX).at(-1)!.payload;
    expect(payload).toMatchObject({
      time: "15:30",
      text: "Hi Alex, could you collect Maya from the main gate at 3:30 pm today?",
    });
    expect(await h.yes()).toMatchObject({ value: { counted: true, state: "accepted" } });
    expect(h.occ().coverage).toMatchObject({ requestId: fresh, revision: 3 });
  });

  it("the same change reported twice is harmless; an older one is refused", async () => {
    const h = await setup();
    await h.ask();
    const change = {
      householdId: SAM_VIEW.householdId,
      occurrenceId: OCC,
      revision: 3,
      startsAt: SAM_VIEW_330.occurrence.after,
    };
    await h.svc.reportOccurrenceChange(as(SAM), { ...change, actionId: act() });
    expect(await h.svc.reportOccurrenceChange(as(JORDAN), { ...change, actionId: act() })).toEqual({
      ok: true,
      value: { outdated: [] },
    });
    expect(
      await h.svc.reportOccurrenceChange(as(JORDAN), {
        ...change,
        revision: 2,
        startsAt: SAM_VIEW.occurrence.after,
        actionId: act(),
      }),
    ).toMatchObject({ refusal: "revision_mismatch" });
  });
  it("a reply for an old revision never counts, even if the request was never marked outdated", async () => {
    const h = await setup();
    const id = await h.ask();
    // The occurrence moved on by another path; the request still says waiting.
    await h.store.run(async (tx) => {
      const o = await tx.get<Record<string, unknown>>("occurrences", OCC);
      tx.put(
        "occurrences",
        OCC,
        { ...o!.value, revision: 3, startsAt: SAM_VIEW_330.occurrence.after },
        o!.version,
      );
    });
    expect(h.req(id).state).toBe("waiting");
    expect(await h.yes()).toEqual({ ok: true, value: { counted: false, state: "waiting" } });
    expect(h.occ().coverage).toBeNull();
  });
});

describe("S10 concurrent acceptances", () => {
  it("Alex and Jordan say yes at the same moment: exactly one covers it, every time", async () => {
    for (let i = 0; i < 20; i++) {
      const h = await setup();
      const a = await h.ask(ALEX, "Alex");
      const j = await h.ask(JORDAN, "Jordan");
      await Promise.all([h.yes(ALEX), h.yes(JORDAN)]);
      const states = [h.req(a).state, h.req(j).state].sort();
      expect(states).toEqual(["accepted", "accepted_not_needed"]);
      const winner = h.req(a).state === "accepted" ? a : j;
      expect(h.occ().coverage?.requestId).toBe(winner);
      expect(h.store.conflicts).toBeGreaterThan(0);
      const loser = winner === a ? j : a;
      expect((await h.view()).attention).toContainEqual(
        expect.objectContaining({ kind: "tell_recipient", requestId: loser }),
      );
    }
  });

  it("if the one who covered it withdraws, Sam can count the other yes; nothing switches by itself", async () => {
    const h = await setup();
    const a = await h.ask(ALEX, "Alex");
    const j = await h.ask(JORDAN, "Jordan");
    await h.yes(ALEX);
    await h.yes(JORDAN);
    expect(h.req(j).state).toBe("accepted_not_needed");
    await h.no(ALEX);
    expect(h.occ().coverage).toBeNull();
    expect(h.req(j).state).toBe("accepted_not_needed");
    expect(await h.svc.countYes(as(SAM), { actionId: act(), requestId: j })).toEqual({
      ok: true,
      value: null,
    });
    expect(h.occ().coverage?.by).toBe(JORDAN);
    expect(h.req(a).state).toBe("declined");
  });
});

describe("S11 revoked caregiver", () => {
  it("removed before sending: nothing is sent", async () => {
    const h = await setup();
    const p = await h.svc.propose(as(SAM), { ...h.proposal(), actionId: act() });
    if (!p.ok) throw new Error(p.refusal);
    await h.svc.revokeMember(as(JORDAN), {
      actionId: act(),
      householdId: SAM_VIEW.householdId,
      personId: ALEX,
    });
    await h.svc.deliverDue();
    expect(h.channel.calls).toHaveLength(0);
    expect(await h.statusOf(p.value.requestId)).toEqual({
      label: "Not sent",
      detail: "Alex can no longer be asked",
      needsYou: true,
    });
  });

  it("authority is rechecked at delivery even if the request was never updated", async () => {
    for (const [who, reason] of [
      [ALEX, "recipient_not_active"],
      [SAM, "requester_not_authorised"],
    ] as const) {
      const h = await setup();
      const p = await h.svc.propose(as(SAM), { ...h.proposal(), actionId: act() });
      if (!p.ok) throw new Error(p.refusal);
      // A membership change that bypassed revokeMember, e.g. made by another path.
      await h.store.run(async (tx) => {
        const m = await tx.get<Record<string, unknown>>(
          "memberships",
          `${SAM_VIEW.householdId}:${who}`,
        );
        tx.put(
          "memberships",
          `${SAM_VIEW.householdId}:${who}`,
          { ...m!.value, status: "revoked" },
          m!.version,
        );
      });
      await h.svc.deliverDue();
      expect(h.channel.calls).toHaveLength(0);
      expect(h.req(p.value.requestId)).toMatchObject({ state: "blocked", blockReason: reason });
    }
  });

  it("removed after saying yes: the yes stops counting and Alex loses access", async () => {
    const h = await setup();
    const id = await h.ask();
    await h.yes();
    const r = await h.svc.revokeMember(as(SAM), {
      actionId: act(),
      householdId: SAM_VIEW.householdId,
      personId: ALEX,
    });
    expect(r).toEqual({ ok: true, value: { affected: [id] } });
    expect(h.occ().coverage).toBeNull();
    expect(await h.statusOf(id)).toEqual({
      label: "Alex can no longer be asked",
      detail: "Their reply no longer counts",
      needsYou: true,
    });
    expect(await h.yes()).toMatchObject({ ok: false, refusal: "not_authorised" });
    expect(await h.svc.inbox(as(ALEX))).toEqual({ ok: true, value: [] });
    expect(
      await h.svc.reportCollection(as(ALEX), {
        actionId: act(),
        occurrenceId: OCC,
        collected: true,
      }),
    ).toMatchObject({
      refusal: "not_authorised",
    });
    expect(await h.svc.propose(as(SAM), { ...h.proposal(), actionId: act() })).toMatchObject({
      refusal: "recipient_not_allowed",
    });
  });
});

describe("S12 offline conflicting updates", () => {
  it("Sam's offline reassignment to Priya loses to Jordan's time change; nothing reaches Priya", async () => {
    const h = await setup();
    const alexReq = await h.ask();
    const seen = (await h.view(SAM)).occurrences[0].version;

    // Online: Jordan reads the 3:30 pm notice and asks Alex again.
    h.at(SAM_VIEW_330.clock);
    const jv = (await h.view(JORDAN)).occurrences[0].version;
    await h.svc.reportOccurrenceChange(as(JORDAN), {
      actionId: act(),
      householdId: SAM_VIEW.householdId,
      occurrenceId: OCC,
      revision: 3,
      startsAt: SAM_VIEW_330.occurrence.after,
      expectedVersion: jv,
    });
    await h.ask(ALEX, "Alex", JORDAN, SAM_VIEW_330);

    // Sam reconnects with an intent made offline against the older version.
    const intent = {
      actionId: "sam-offline-1",
      requestId: alexReq,
      proposal: h.proposal(PRIYA, "Priya"),
      expectedVersion: seen,
    };
    expect(await h.svc.reassign(as(SAM), intent)).toMatchObject({ ok: false, refusal: "conflict" });
    expect(await h.svc.reassign(as(SAM), intent)).toMatchObject({ ok: false, refusal: "conflict" });
    await h.svc.deliverDue();
    expect(h.sentTo(PRIYA)).toHaveLength(0);
    expect(h.requests().some((r) => r.recipient === PRIYA)).toBe(false);
    expect((await h.view(SAM)).occurrences[0]).toMatchObject({ revision: 3 });
  });

  it("two adults' offline changes to the same version: the first applies, the second is refused", async () => {
    const h = await setup();
    const id = await h.ask();
    const v = (await h.view(SAM)).occurrences[0].version;
    const sam = h.svc.cancel(as(SAM), { actionId: act(), requestId: id, expectedVersion: v });
    const jordan = h.svc.designateResponsible(as(JORDAN), {
      actionId: act(),
      occurrenceId: OCC,
      adult: JORDAN,
      expectedVersion: v,
    });
    const results = await Promise.all([sam, jordan]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.filter((r) => !r.ok && r.refusal === "conflict")).toHaveLength(1);
  });

  it("an offline change made against the current version applies normally", async () => {
    const h = await setup();
    const id = await h.ask();
    const v = (await h.view(SAM)).occurrences[0].version;
    expect(
      await h.svc.cancel(as(SAM), { actionId: act(), requestId: id, expectedVersion: v }),
    ).toMatchObject({ ok: true });
  });
});

describe("the responsible adult", () => {
  it("is the requester by default and can be handed to another guardian", async () => {
    const h = await setup();
    await h.ask();
    await h.no();
    expect((await h.view(SAM)).attention.map((a) => a.kind)).toContain("uncovered");
    expect((await h.view(JORDAN)).attention).toEqual([]);
    await h.svc.designateResponsible(as(SAM), {
      actionId: act(),
      occurrenceId: OCC,
      adult: JORDAN,
    });
    expect((await h.view(SAM)).attention).toEqual([]);
    expect((await h.view(JORDAN)).attention.map((a) => a.kind)).toContain("uncovered");
  });

  it("only an active guardian can be responsible; if they are removed, every guardian sees it", async () => {
    const h = await setup();
    await h.ask();
    await h.no();
    expect(
      await h.svc.designateResponsible(as(SAM), {
        actionId: act(),
        occurrenceId: OCC,
        adult: ALEX,
      }),
    ).toMatchObject({
      refusal: "recipient_not_allowed",
    });
    await h.svc.revokeMember(as(JORDAN), {
      actionId: act(),
      householdId: SAM_VIEW.householdId,
      personId: SAM,
    });
    expect((await h.view(JORDAN)).attention).toContainEqual({
      kind: "no_responsible_adult",
      occurrenceId: OCC,
    });
  });
});
