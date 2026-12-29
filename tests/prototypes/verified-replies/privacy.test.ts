/** What each person and the service can see. Made-up data only. */
import { describe, expect, it } from "vitest";
import { defaultDraft, prepareProposal } from "../../../prototypes/verified-replies/device";
import {
  ALEX,
  H1,
  H2,
  JORDAN,
  PRIYA,
  ROBIN,
  ROBIN_VIEW,
  SAM,
  SAM_VIEW,
  privateStrings,
} from "../../../prototypes/verified-replies/fixtures";
import {
  NOTICE_PAYLOAD_FIELDS,
  REQUEST_PAYLOAD_FIELDS,
} from "../../../prototypes/verified-replies/payload";
import { act, as, msg, OCC, setup, type Harness } from "./harness";

const leaks = (json: string, secrets: string[]) => secrets.filter((s) => json.includes(s));

describe("Alex's payload", () => {
  it("holds only the allowed fields and the approved words: no original message, no private appointment", async () => {
    const h = await setup();
    const id = await h.ask();
    const [sent] = h.sentTo(ALEX);
    expect(Object.keys(sent.payload).sort()).toEqual([...REQUEST_PAYLOAD_FIELDS].sort());
    expect(sent.payload).toEqual({
      kind: "pickup_request",
      token: h.tokenOf(id),
      from: "Sam",
      text: "Hi Alex, could you collect Maya from the main gate at 3:15 pm today?",
      child: "Maya",
      date: "2027-01-12",
      time: "15:15",
      place: "Main gate",
      replyBy: "2027-01-12T12:00:00Z",
      replies: ["yes", "no"],
    });
    const json = JSON.stringify(sent.payload);
    expect(leaks(json, privateStrings(SAM_VIEW))).toEqual([]);
    // Nor anything about the household beyond the requester's first name.
    expect(
      leaks(json, ["Jordan", "Priya", "Robin", "Leo", H1, H2, OCC, id, SAM, JORDAN, PRIYA]),
    ).toEqual([]);
  });

  it("an update holds only its own fields", async () => {
    const h = await setup();
    const id = await h.ask();
    await h.svc.cancel(as(SAM), { actionId: act(), requestId: id, notice: "No need now, thanks." });
    await h.svc.deliverDue();
    const update = h.sentTo(ALEX).find((s) => s.payload.kind === "update")!;
    expect(Object.keys(update.payload).sort()).toEqual([...NOTICE_PAYLOAD_FIELDS].sort());
    expect(leaks(JSON.stringify(update.payload), privateStrings(SAM_VIEW))).toEqual([]);
  });

  it("once a request has ended, Alex's inbox keeps no details", async () => {
    const h = await setup();
    const id = await h.ask();
    await h.svc.cancel(as(SAM), { actionId: act(), requestId: id });
    const inbox = await h.svc.inbox(as(ALEX));
    expect(inbox.ok && inbox.value).toEqual([
      { token: h.tokenOf(id), status: "Sam withdrew this request.", payload: null },
    ]);
  });
});

describe("what the service holds", () => {
  async function fullDay(h: Harness) {
    const a = await h.ask();
    await h.text("Maybe, I'm not sure");
    await h.yes();
    await h.svc.reportCollection(as(SAM), { actionId: act(), occurrenceId: OCC, collected: true });
    await h.svc.cancel(as(SAM), { actionId: act(), requestId: a, notice: "All fine now, thanks." });
    await h.svc.deliverDue();
  }

  it("after a full day, no original message, private appointment or event title is stored", async () => {
    const h = await setup();
    await fullDay(h);
    expect(leaks(JSON.stringify(h.store.dump()), privateStrings(SAM_VIEW))).toEqual([]);
  });

  it("the phone builds the minimum: the service never receives the owner's view", () => {
    const p = prepareProposal(SAM_VIEW, { recipient: ALEX, recipientName: "Alex" });
    expect(p.ok && Object.keys(p.value).sort()).toEqual(
      [
        "details",
        "householdId",
        "occurrenceId",
        "recipient",
        "replyBy",
        "revision",
        "startsAt",
        "text",
      ].sort(),
    );
    expect(leaks(JSON.stringify(p), privateStrings(SAM_VIEW))).toEqual([]);
  });

  it("the phone warns before the adult's own words reveal the appointment or quote the message", () => {
    const view = SAM_VIEW;
    const appointment = `Hi Alex, I'm at my ${view.ownerOnly.title} then. Could you collect Maya?`;
    expect(
      prepareProposal(view, { recipient: ALEX, recipientName: "Alex", text: appointment }),
    ).toMatchObject({
      ok: false,
      detail: "mentions private appointment",
    });
    const quote = `Hi Alex, school says: ${view.source.text}`;
    expect(
      prepareProposal(view, { recipient: ALEX, recipientName: "Alex", text: quote }),
    ).toMatchObject({
      ok: false,
      detail: "mentions original message",
    });
    // The adult may still choose to share it; then exactly their words are sent.
    const chosen = prepareProposal(view, {
      recipient: ALEX,
      recipientName: "Alex",
      text: appointment,
      confirmPrivate: true,
    });
    expect(chosen.ok && chosen.value.text).toBe(appointment);
    expect(defaultDraft(view, "Alex")).not.toContain(view.ownerOnly.title);
  });
});

describe("who can see what", () => {
  it("a household member who isn't the named recipient can't read or answer Alex's request", async () => {
    const h = await setup();
    await h.ask();
    expect(await h.yes(PRIYA, h.token(ALEX))).toMatchObject({
      ok: false,
      refusal: "not_recipient",
    });
    expect(await h.svc.inbox(as(PRIYA))).toEqual({ ok: true, value: [] });
    expect(await h.svc.adultView(as(PRIYA), H1)).toMatchObject({
      ok: false,
      refusal: "not_authorised",
    });
  });

  it("another guardian sees that the pickup is covered, but not Sam's request, words or Alex's replies", async () => {
    const h = await setup();
    await h.ask();
    await h.text("Yes but I'll be 5 minutes late");
    await h.yes();
    const jordan = await h.view(JORDAN);
    expect(jordan.occurrences[0].coverage?.by).toBe(ALEX);
    expect(jordan.occurrences[0].requests).toEqual([]);
    expect(JSON.stringify(jordan)).not.toContain("5 minutes late");
  });

  it("Alex is a guardian in household 2 and a caregiver in household 1, and each role stays in its household", async () => {
    const h = await setup();
    await h.ask();
    // Alex can't act as a guardian for Maya.
    const asGuardian = await h.svc.propose(as(ALEX), {
      ...h.proposal(JORDAN, "Jordan"),
      actionId: act(),
    });
    expect(asGuardian).toMatchObject({ ok: false, refusal: "not_authorised" });
    expect(await h.svc.adultView(as(ALEX), H1)).toMatchObject({ refusal: "not_authorised" });

    // Robin asks Sam to collect Leo in household 2.
    h.at(ROBIN_VIEW.clock);
    await h.ask(SAM, "Sam", ROBIN, ROBIN_VIEW);
    const [toSam] = h.sentTo(SAM);
    expect(leaks(JSON.stringify(toSam.payload), privateStrings(ROBIN_VIEW))).toEqual([]);
    expect(leaks(JSON.stringify(toSam.payload), privateStrings(SAM_VIEW))).toEqual([]);

    // Alex, a guardian of household 2, sees household 2's pickup but nothing of household 1's.
    const alexH2 = await h.view(ALEX, H2);
    expect(alexH2.occurrences.map((o) => o.id)).toEqual([ROBIN_VIEW.occurrence.coordinationId]);
    expect(JSON.stringify(alexH2)).not.toContain("Maya");
    // Sam's household 1 view has nothing from household 2.
    expect(JSON.stringify(await h.view(SAM, H1))).not.toContain("Leo");
    // Each inbox holds only what was addressed to that person.
    const alexInbox = await h.svc.inbox(as(ALEX));
    expect(alexInbox.ok && alexInbox.value.map((i) => i.payload?.child)).toEqual(["Maya"]);
    const samInbox = await h.svc.inbox(as(SAM));
    expect(samInbox.ok && samInbox.value.map((i) => i.payload?.child)).toEqual(["Leo"]);
  });

  it("a signed-out visitor gets nothing and changes nothing", async () => {
    const h = await setup();
    const id = await h.ask();
    const before = JSON.stringify(h.store.dump());
    const refusals = await Promise.all([
      h.svc.propose(null, { ...h.proposal(), actionId: act() }),
      h.svc.cancel(null, { actionId: act(), requestId: id }),
      h.svc.reassign(null, { actionId: act(), requestId: id, proposal: h.proposal() }),
      h.svc.retry(null, { actionId: act(), requestId: id }),
      h.svc.countYes(null, { actionId: act(), requestId: id }),
      h.svc.sendNotice(null, { actionId: act(), requestId: id, text: "x" }),
      h.svc.reportOccurrenceChange(null, {
        actionId: act(),
        householdId: H1,
        occurrenceId: OCC,
        revision: 3,
        startsAt: "2027-01-12T15:30:00Z",
      }),
      h.svc.designateResponsible(null, { actionId: act(), occurrenceId: OCC, adult: SAM }),
      h.svc.revokeMember(null, { actionId: act(), householdId: H1, personId: ALEX }),
      h.svc.reportCollection(null, { actionId: act(), occurrenceId: OCC, collected: true }),
      h.svc.reply(null, { messageId: msg(), token: h.token(), answer: "yes" }),
      h.svc.inbox(null),
      h.svc.adultView(null, H1),
    ]);
    expect(refusals.every((r) => !r.ok && r.refusal === "not_signed_in")).toBe(true);
    expect(JSON.stringify(h.store.dump())).toBe(before);
  });
});

describe("the backup is never contacted automatically", () => {
  const paths: Array<[string, (h: Harness) => Promise<void>]> = [
    ["decline", async (h) => void (await h.no())],
    ["unclear reply", async (h) => void (await h.text("not sure"))],
    [
      "silence at noon",
      async (h) => {
        h.at("2027-01-12T12:00:00Z");
        await h.svc.expireDue();
      },
    ],
    [
      "failed delivery",
      async (h) => {
        h.channel.failing.add(ALEX);
        await h.ask(JORDAN, "Jordan");
      },
    ],
    [
      "caregiver removed",
      async (h) =>
        void (await h.svc.revokeMember(as(SAM), {
          actionId: act(),
          householdId: H1,
          personId: ALEX,
        })),
    ],
    [
      "time changed",
      async (h) =>
        void (await h.svc.reportOccurrenceChange(as(SAM), {
          actionId: act(),
          householdId: H1,
          occurrenceId: OCC,
          revision: 3,
          startsAt: "2027-01-12T15:30:00Z",
        })),
    ],
  ];

  it.each(paths)("after %s, Priya has no request and no message", async (_, happen) => {
    const h = await setup();
    await h.ask();
    await happen(h);
    await h.svc.expireDue();
    await h.svc.deliverDue();
    expect(h.channel.calls.filter((c) => c.to === PRIYA)).toEqual([]);
    expect(h.requests().filter((r) => r.recipient === PRIYA)).toEqual([]);
  });
});
