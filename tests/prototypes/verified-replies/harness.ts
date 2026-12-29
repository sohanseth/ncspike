/** Test harness for the verified-replies prototype. Made-up data only. */
import { SimulatedChannel, type Sent } from "../../../prototypes/verified-replies/channel";
import { prepareProposal, type PrepareChoice } from "../../../prototypes/verified-replies/device";
import {
  ALEX,
  MEMBERSHIPS,
  SAM,
  SAM_VIEW,
  type OwnerView,
} from "../../../prototypes/verified-replies/fixtures";
import type { RequestPayload } from "../../../prototypes/verified-replies/payload";
import {
  CoordinationService,
  type AdultView,
  type ProposeInput,
} from "../../../prototypes/verified-replies/service";
import type { AdultStatus } from "../../../prototypes/verified-replies/status";
import { MemoryStore } from "../../../prototypes/verified-replies/store";
import type {
  OccurrenceCoordination,
  PickupRequest,
} from "../../../prototypes/verified-replies/types";

export const as = (personId: string) => ({ personId });

let n = 0;
export const act = () => `action-${++n}`;
export const msg = () => `message-${++n}`;

/** Briefs/05's later notice: the same pickup moves to 3:30 pm. */
export const SAM_VIEW_330: OwnerView = {
  ...SAM_VIEW,
  clock: "2027-01-12T10:30:00Z",
  occurrence: { ...SAM_VIEW.occurrence, revision: 3, after: "2027-01-12T15:30:00Z" },
};

export const OCC = SAM_VIEW.occurrence.coordinationId;

export async function setup() {
  const clock = { now: SAM_VIEW.clock };
  const store = new MemoryStore();
  const channel = new SimulatedChannel();
  const svc = new CoordinationService({ store, channel, now: () => clock.now });
  await svc.seedMemberships(MEMBERSHIPS);

  function at(iso: string) {
    clock.now = iso;
  }
  function proposal(
    recipient = ALEX,
    name = "Alex",
    view: OwnerView = SAM_VIEW,
    extra: Partial<PrepareChoice> = {},
  ): ProposeInput {
    const p = prepareProposal(view, { recipient, recipientName: name, ...extra });
    if (!p.ok) throw new Error(`prepare refused: ${p.refusal}`);
    return p.value;
  }
  /** An adult approves and the worker sends it. Returns the request id. */
  async function ask(recipient = ALEX, name = "Alex", by = SAM, view: OwnerView = SAM_VIEW) {
    const r = await svc.propose(as(by), { ...proposal(recipient, name, view), actionId: act() });
    if (!r.ok) throw new Error(`propose refused: ${r.refusal}`);
    await svc.deliverDue();
    return r.value.requestId;
  }
  function req(id: string): PickupRequest {
    return store.dump().requests[id] as PickupRequest;
  }
  function occ(id = OCC): OccurrenceCoordination {
    return store.dump().occurrences[id] as OccurrenceCoordination;
  }
  /** All requests the service holds. */
  function requests(): PickupRequest[] {
    return Object.values(store.dump().requests ?? {}) as PickupRequest[];
  }
  /** The token from the newest request payload that reached this person. */
  function token(person = ALEX): string {
    const p = channel.inboxOf(person).filter((x) => x.kind === "pickup_request");
    if (!p.length) throw new Error(`nothing reached ${person}`);
    return (p[p.length - 1] as RequestPayload).token;
  }
  function tokenOf(requestId: string): string {
    return req(requestId).replyToken;
  }
  function yes(person = ALEX, t = token(person)) {
    return svc.reply(as(person), { messageId: msg(), token: t, answer: "yes" });
  }
  function no(person = ALEX, t = token(person)) {
    return svc.reply(as(person), { messageId: msg(), token: t, answer: "no" });
  }
  function text(words: string, person = ALEX, t = token(person)) {
    return svc.reply(as(person), { messageId: msg(), token: t, text: words });
  }
  async function view(person = SAM, household = SAM_VIEW.householdId): Promise<AdultView> {
    const v = await svc.adultView(as(person), household);
    if (!v.ok) throw new Error(`view refused: ${v.refusal}`);
    return v.value;
  }
  async function statusOf(requestId: string, person = SAM): Promise<AdultStatus> {
    const v = await view(person);
    for (const o of v.occurrences) {
      const r = o.requests.find((x) => x.id === requestId);
      if (r) return r.status;
    }
    throw new Error("request not visible");
  }
  function sentTo(person: string): Sent[] {
    return channel.outbox.filter((s) => s.to === person);
  }
  const h = {
    clock,
    store,
    channel,
    svc,
    at,
    proposal,
    ask,
    req,
    occ,
    requests,
    token,
    tokenOf,
    yes,
    no,
    text,
    view,
    statusOf,
    sentTo,
  };
  return h;
}

export type Harness = Awaited<ReturnType<typeof setup>>;
