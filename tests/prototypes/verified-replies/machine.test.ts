/** The transition table and the wording the screens may use. */
import { describe, expect, it } from "vitest";
import { ALEX, H1, SAM } from "../../../prototypes/verified-replies/fixtures";
import { TRANSITIONS, next } from "../../../prototypes/verified-replies/machine";
import {
  adultStatus,
  FORBIDDEN_CLAIMS,
  recipientStatus,
} from "../../../prototypes/verified-replies/status";
import {
  ENDED_STATES,
  type BlockReason,
  type OccurrenceCoordination,
  type PickupRequest,
  type RequestState,
} from "../../../prototypes/verified-replies/types";

const ALL: RequestState[] = [
  "queued",
  "sending",
  "waiting",
  "unclear",
  "not_delivered",
  "accepted",
  "accepted_not_needed",
  "declined",
  "no_reply",
  "blocked",
  "cancelled",
  "replaced",
  "outdated",
  "revoked",
];

describe("transition table", () => {
  it("has one rule per state and event", () => {
    const keys = TRANSITIONS.map((t) => `${t.from}/${t.event}`);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("ended states have no way out", () => {
    for (const s of ENDED_STATES) expect(TRANSITIONS.filter((t) => t.from === s)).toEqual([]);
  });

  it("every state that hasn't ended can be cancelled", () => {
    for (const s of ALL.filter((x) => !ENDED_STATES.includes(x)))
      expect(next(s, "cancel")).toBe("cancelled");
  });

  it("only a yes or an adult counting one reaches accepted", () => {
    const into = TRANSITIONS.filter((t) => t.to === "accepted").map((t) => t.event);
    expect(new Set(into)).toEqual(new Set(["yes", "count_yes"]));
  });

  it("a time change ends every delivered state that hasn't ended", () => {
    for (const s of [
      "sending",
      "waiting",
      "unclear",
      "accepted",
      "accepted_not_needed",
      "declined",
      "no_reply",
    ] as const) {
      expect(next(s, "occurrence_changed")).toBe("outdated");
    }
  });

  it("nothing reaches sending except a claim, so every send passes the authority check", () => {
    expect(TRANSITIONS.filter((t) => t.to === "sending").map((t) => t.event)).toEqual(["claim"]);
  });

  it("every state is reachable from queued", () => {
    const seen = new Set<RequestState>(["queued"]);
    let grew = true;
    while (grew) {
      grew = false;
      for (const t of TRANSITIONS) {
        if (seen.has(t.from) && !seen.has(t.to)) {
          seen.add(t.to);
          grew = true;
        }
      }
    }
    expect([...seen].sort()).toEqual([...ALL].sort());
  });
});

describe("statuses the screens may show", () => {
  const occ: OccurrenceCoordination = {
    id: "o",
    householdId: H1,
    revision: 2,
    startsAt: "2027-01-12T15:15:00Z",
    responsibleAdult: SAM,
    coverage: null,
    collection: null,
    requestIds: ["r"],
  };
  const base: PickupRequest = {
    id: "r",
    householdId: H1,
    occurrenceId: "o",
    revision: 2,
    recipient: ALEX,
    approval: {
      by: SAM,
      at: "2027-01-12T08:20:00Z",
      text: "Hi",
      details: { child: "Maya", date: "2027-01-12", time: "15:15", place: "Main gate" },
    },
    replyBy: "2027-01-12T12:00:00Z",
    replyToken: "t",
    state: "queued",
    blockReason: null,
    replacedBy: null,
    attempts: [],
    delivered: false,
    replies: [],
    notice: null,
    createdAt: "2027-01-12T08:20:00Z",
    updatedAt: "2027-01-12T08:20:00Z",
  };
  const name = (p: string) => (p === ALEX ? "Alex" : "Sam");
  const variants: PickupRequest[] = [];
  for (const state of ALL) {
    for (const delivered of [false, true]) {
      for (const blockReason of [
        null,
        "recipient_not_active",
        "requester_not_authorised",
        "expired",
        "already_covered",
      ] as Array<BlockReason | null>) {
        variants.push({ ...base, state, delivered, blockReason });
      }
    }
  }

  it("no label claims a read, availability, a finished pickup or a collection", () => {
    for (const r of variants) {
      for (const collection of [
        null,
        { status: "collected" as const, by: SAM, at: "x", revision: 2 },
      ]) {
        const s = adultStatus(r, { ...occ, collection }, name);
        for (const text of [s.label, s.detail ?? "", recipientStatus(r, "Sam")]) {
          for (const bad of FORBIDDEN_CLAIMS) expect(text, `${r.state}: ${text}`).not.toMatch(bad);
        }
      }
    }
  });

  it("only accepted and accepted-after-someone-else say yes", () => {
    for (const r of variants) {
      const said = /said yes/.test(adultStatus(r, occ, name).label);
      expect(said, r.state).toBe(r.state === "accepted" || r.state === "accepted_not_needed");
    }
  });

  it("every unresolved state asks for the responsible adult", () => {
    for (const state of [
      "unclear",
      "not_delivered",
      "accepted_not_needed",
      "declined",
      "no_reply",
      "outdated",
      "revoked",
    ] as const) {
      expect(adultStatus({ ...base, state }, occ, name).needsYou, state).toBe(true);
    }
    for (const state of ["queued", "sending", "waiting", "accepted"] as const) {
      expect(adultStatus({ ...base, state }, occ, name).needsYou, state).toBe(false);
    }
  });

  it("collection shows who reported it, and is never inferred from a yes", () => {
    const accepted = { ...base, state: "accepted" as const };
    expect(adultStatus(accepted, occ, name).detail).toBe("Collection not confirmed");
    const reported = {
      ...occ,
      collection: { status: "collected" as const, by: SAM, at: "x", revision: 2 },
    };
    expect(adultStatus(accepted, reported, name).detail).toBe("Sam says the pickup happened");
    const stale = {
      ...occ,
      revision: 3,
      collection: { status: "collected" as const, by: SAM, at: "x", revision: 2 },
    };
    expect(adultStatus(accepted, stale, name).detail).toBe("Collection not confirmed");
  });
});
