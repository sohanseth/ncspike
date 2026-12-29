/**
 * The trusted coordination service, in memory. In a connected release this logic runs on the server
 * (see docs/35, "Moving to Supabase"); clients only call it.
 *
 * Rules every operation follows:
 * - The actor comes from `Auth`, and their membership is reread inside the same atomic step.
 * - Every change to a request also writes its occurrence record, so changes for one occurrence are
 *   serialised by that record's version. A version clash reruns the whole step from fresh reads.
 * - Every operation carries an action id. The same actor and id always return the first result.
 * - State changes go through `machine.next`; anything not in that table is refused.
 * - Nothing here contacts anyone except `deliverDue`, and only for requests and notices an
 *   authorised adult approved. Nothing ever creates a request on its own, so a backup is never
 *   contacted automatically.
 */
import type { DeliveryChannel } from "./channel";
import { next, type MachineEvent } from "./machine";
import { noticePayload, requestPayload, type Payload, type RequestPayload } from "./payload";
import { adultStatus, recipientStatus, type AdultStatus } from "./status";
import type { CoordinationStore, StoreTx, Versioned } from "./store";
import { VersionConflict } from "./store";
import { at, londonParts } from "./time";
import {
  ENDED_STATES,
  OPEN_STATES,
  type Answer,
  type ApprovedDetails,
  type Auth,
  type BlockReason,
  type IsoTime,
  type Membership,
  type OccurrenceCoordination,
  type PersonId,
  type PickupRequest,
  type Refusal,
  type Reply,
  type RequestState,
  type Result,
} from "./types";

export interface ProposeInput {
  householdId: string;
  occurrenceId: string;
  revision: number;
  startsAt: IsoTime;
  recipient: PersonId;
  text: string;
  details: ApprovedDetails;
  replyBy: IsoTime;
}

/** Offline intents carry the occurrence version the adult last saw. A stale one is refused. */
interface Expectation {
  expectedVersion?: number | null;
}

export interface ServiceOptions {
  store: CoordinationStore;
  channel: DeliveryChannel;
  now: () => IsoTime;
  /** Retries after a version clash before giving up with "busy". */
  maxAttempts?: number;
}

export type AttentionItem =
  /** Nobody has said yes to the current revision and nobody is still being asked. `backups` are
   *  suggestions for the adult; nothing contacts them. */
  | { kind: "uncovered"; occurrenceId: string; because: RequestState; backups: PersonId[] }
  | { kind: "unclear_reply"; requestId: string; text: string | null }
  | { kind: "tell_recipient"; requestId: string; recipient: PersonId }
  | { kind: "late_yes"; requestId: string }
  | { kind: "no_responsible_adult"; occurrenceId: string };

export interface AdultRequestView {
  id: string;
  recipient: PersonId;
  revision: number;
  state: RequestState;
  status: AdultStatus;
  replies: PickupRequest["replies"];
  text: string;
}

export interface AdultOccurrenceView {
  id: string;
  /** Send this back as `expectedVersion` with offline intents. */
  version: number;
  revision: number;
  startsAt: IsoTime;
  responsibleAdult: PersonId;
  coverage: OccurrenceCoordination["coverage"];
  collection: OccurrenceCoordination["collection"];
  /** Only requests this adult made or is responsible for. Others see coverage, not requests. */
  requests: AdultRequestView[];
}

export interface AdultView {
  occurrences: AdultOccurrenceView[];
  attention: AttentionItem[];
}

/** A recipient's view of one request. The details are gone once the request has ended. */
export interface InboxItem {
  token: string;
  status: string;
  payload: RequestPayload | null;
}
const ok = <T>(value: T): Result<T> => ({ ok: true, value });
const no = <T>(refusal: Refusal, detail?: string): Result<T> => ({ ok: false, refusal, detail });

const memberKey = (householdId: string, personId: string) => `${householdId}:${personId}`;

/** Free text counts only when it is plainly yes or plainly no. Everything else is unclear. */
const YES = new Set(["yes", "y", "yep", "yes i can", "i can"]);
const NO = new Set(["no", "n", "nope", "no sorry", "sorry no", "i cant", "i cannot", "cant"]);
export function classify(text: string): Answer {
  const t = text
    .toLowerCase()
    .replace(/[’']/g, "")
    .replace(/[.,!]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (YES.has(t)) return "yes";
  if (NO.has(t)) return "no";
  return "unclear";
}

export class CoordinationService {
  private readonly store: CoordinationStore;
  private readonly channel: DeliveryChannel;
  private readonly now: () => IsoTime;
  private readonly maxAttempts: number;
  private counter = 0;

  constructor(o: ServiceOptions) {
    this.store = o.store;
    this.channel = o.channel;
    this.now = o.now;
    this.maxAttempts = o.maxAttempts ?? 8;
  }

  private id(prefix: string): string {
    this.counter += 1;
    return `${prefix}-${this.counter}`;
  }

  // ---------- plumbing ----------

  /** One atomic step, rerun from fresh reads after a version clash, idempotent on the action id. */
  private async step<T>(
    actor: PersonId | null,
    actionId: string | null,
    work: (tx: StoreTx) => Promise<Result<T>>,
  ): Promise<Result<T>> {
    const key = actor && actionId ? `${actor}:${actionId}` : null;
    for (let i = 0; i < this.maxAttempts; i++) {
      try {
        return await this.store.run(async (tx) => {
          if (key) {
            const earlier = await tx.get<{ result: Result<T> }>("actions", key);
            if (earlier) return earlier.value.result;
          }
          const result = await work(tx);
          if (key) tx.put("actions", key, { result, at: this.now() }, null);
          return result;
        });
      } catch (e) {
        if (e instanceof VersionConflict) continue;
        throw e;
      }
    }
    return no("busy");
  }

  private async member(tx: StoreTx, householdId: string, personId: PersonId) {
    const m = await tx.get<Membership>("memberships", memberKey(householdId, personId));
    return m && m.value.status === "active" ? m.value : null;
  }

  private async guardian(tx: StoreTx, householdId: string, personId: PersonId) {
    const m = await this.member(tx, householdId, personId);
    return m && m.role === "guardian" ? m : null;
  }

  /** The requester, or the responsible adult, or any guardian when the responsible adult has gone. */
  private async mayManage(
    tx: StoreTx,
    actor: PersonId,
    r: PickupRequest,
    occ: OccurrenceCoordination,
  ) {
    if (!(await this.guardian(tx, r.householdId, actor))) return false;
    if (r.approval.by === actor || occ.responsibleAdult === actor) return true;
    return !(await this.guardian(tx, r.householdId, occ.responsibleAdult));
  }

  private async load(tx: StoreTx, requestId: string) {
    const r = await tx.get<PickupRequest>("requests", requestId);
    if (!r) return null;
    const o = await tx.get<OccurrenceCoordination>("occurrences", r.value.occurrenceId);
    if (!o) return null;
    return { r, o };
  }

  /** Applies one machine event, keeping coverage in step. Returns null when the table refuses. */
  private apply(
    r: PickupRequest,
    occ: OccurrenceCoordination,
    event: MachineEvent,
  ): { r: PickupRequest; occ: OccurrenceCoordination } | null {
    const to = next(r.state, event);
    if (!to) return null;
    const now = this.now();
    const nr: PickupRequest = { ...r, state: to, updatedAt: now };
    let nocc: OccurrenceCoordination = { ...occ };
    const held = occ.coverage?.requestId === r.id;
    if (to === "accepted") {
      nocc = {
        ...nocc,
        coverage: { requestId: r.id, by: r.recipient, revision: r.revision, at: now },
      };
    } else if (held && to !== r.state) {
      nocc = { ...nocc, coverage: null };
    }
    return { r: nr, occ: nocc };
  }

  private write(
    tx: StoreTx,
    r: Versioned<PickupRequest>,
    nr: PickupRequest,
    o: Versioned<OccurrenceCoordination>,
    nocc: OccurrenceCoordination,
  ) {
    tx.put("requests", nr.id, nr, r.version);
    tx.put("occurrences", nocc.id, nocc, o.version);
  }

  private stale(o: Versioned<OccurrenceCoordination> | null, e: Expectation): boolean {
    if (e.expectedVersion === undefined) return false;
    return (o ? o.version : null) !== e.expectedVersion;
  }

  // ---------- development setup ----------

  async seedMemberships(list: Membership[]): Promise<void> {
    await this.store.run(async (tx) => {
      for (const m of list) tx.put("memberships", memberKey(m.householdId, m.personId), m, null);
    });
  }

  // ---------- adult operations ----------

  private async checkProposal(
    tx: StoreTx,
    actor: PersonId,
    p: ProposeInput,
    e: Expectation,
    releasing: string | null,
  ): Promise<Result<Versioned<OccurrenceCoordination> | null>> {
    if (!(await this.guardian(tx, p.householdId, actor))) return no("not_authorised");
    if (p.recipient === actor || !(await this.member(tx, p.householdId, p.recipient))) {
      return no("recipient_not_allowed");
    }
    const text = p.text.trim();
    if (!text || text.length > 600) return no("bad_text");
    const local = londonParts(p.startsAt);
    if (local.date !== p.details.date || local.time !== p.details.time) {
      return no("revision_mismatch", "details do not match the occurrence time");
    }
    if (at(p.replyBy) <= at(this.now()) || at(p.replyBy) > at(p.startsAt)) return no("bad_expiry");
    const o = await tx.get<OccurrenceCoordination>("occurrences", p.occurrenceId);
    if (this.stale(o, e)) return no("conflict");
    if (!o) return ok(null);
    const occ = o.value;
    if (occ.householdId !== p.householdId) return no("not_authorised");
    if (occ.revision !== p.revision || occ.startsAt !== p.startsAt) return no("revision_mismatch");
    if (
      occ.coverage &&
      occ.coverage.requestId !== releasing &&
      occ.coverage.revision === occ.revision
    ) {
      return no("already_covered");
    }
    for (const rid of occ.requestIds) {
      if (rid === releasing) continue;
      const r = await tx.get<PickupRequest>("requests", rid);
      if (
        r &&
        r.value.recipient === p.recipient &&
        r.value.revision === occ.revision &&
        [...OPEN_STATES, "not_delivered"].includes(r.value.state)
      ) {
        return no("already_asked");
      }
    }
    return ok(o);
  }

  private newRequest(actor: PersonId, p: ProposeInput): PickupRequest {
    const now = this.now();
    return {
      id: this.id("req"),
      householdId: p.householdId,
      occurrenceId: p.occurrenceId,
      revision: p.revision,
      recipient: p.recipient,
      approval: { by: actor, at: now, text: p.text.trim(), details: { ...p.details } },
      replyBy: p.replyBy,
      replyToken: this.id("tok"),
      state: "queued",
      blockReason: null,
      replacedBy: null,
      attempts: [],
      delivered: false,
      replies: [],
      notice: null,
      createdAt: now,
      updatedAt: now,
    };
  }

  /** An authorised adult approves a request to one named person. Nothing is sent until `deliverDue`. */
  propose(auth: Auth | null, p: ProposeInput & Expectation & { actionId: string }) {
    if (!auth) return Promise.resolve(no<{ requestId: string }>("not_signed_in"));
    return this.step<{ requestId: string }>(auth.personId, p.actionId, async (tx) => {
      const checked = await this.checkProposal(tx, auth.personId, p, p, null);
      if (!checked.ok) return checked;
      const o = checked.value;
      const r = this.newRequest(auth.personId, p);
      const occ: OccurrenceCoordination = o
        ? { ...o.value, requestIds: [...o.value.requestIds, r.id] }
        : {
            id: p.occurrenceId,
            householdId: p.householdId,
            revision: p.revision,
            startsAt: p.startsAt,
            responsibleAdult: auth.personId,
            coverage: null,
            collection: null,
            requestIds: [r.id],
          };
      tx.put("requests", r.id, r, null);
      tx.put("occurrences", occ.id, occ, o ? o.version : null);
      return ok({ requestId: r.id });
    });
  }

  /** Ends one request and approves another for the same occurrence, in one step. */
  reassign(
    auth: Auth | null,
    a: { actionId: string; requestId: string; proposal: ProposeInput } & Expectation,
  ) {
    if (!auth) return Promise.resolve(no<{ requestId: string }>("not_signed_in"));
    return this.step<{ requestId: string }>(auth.personId, a.actionId, async (tx) => {
      const l = await this.load(tx, a.requestId);
      if (!l) return no("not_found");
      if (!(await this.mayManage(tx, auth.personId, l.r.value, l.o.value)))
        return no("not_authorised");
      if (a.proposal.occurrenceId !== l.r.value.occurrenceId) return no("revision_mismatch");
      if (this.stale(l.o, a)) return no("conflict");
      const checked = await this.checkProposal(tx, auth.personId, a.proposal, {}, l.r.value.id);
      if (!checked.ok) return checked;
      const moved = this.apply(l.r.value, l.o.value, "reassign");
      if (!moved) return no("not_allowed_in_state");
      const fresh = this.newRequest(auth.personId, a.proposal);
      moved.r.replacedBy = fresh.id;
      moved.occ.requestIds = [...moved.occ.requestIds, fresh.id];
      this.write(tx, l.r, moved.r, l.o, moved.occ);
      tx.put("requests", fresh.id, fresh, null);
      return ok({ requestId: fresh.id });
    });
  }

  /** Cancels a request. With `notice`, an approved message tells the recipient, if they ever got it. */
  cancel(
    auth: Auth | null,
    a: { actionId: string; requestId: string; notice?: string } & Expectation,
  ) {
    if (!auth) return Promise.resolve(no<{ state: RequestState }>("not_signed_in"));
    return this.step<{ state: RequestState }>(auth.personId, a.actionId, async (tx) => {
      const l = await this.load(tx, a.requestId);
      if (!l) return no("not_found");
      if (!(await this.mayManage(tx, auth.personId, l.r.value, l.o.value)))
        return no("not_authorised");
      if (this.stale(l.o, a)) return no("conflict");
      const moved = this.apply(l.r.value, l.o.value, "cancel");
      if (!moved) return no("not_allowed_in_state");
      if (a.notice?.trim() && (l.r.value.delivered || l.r.value.state === "sending")) {
        moved.r.notice = this.notice(auth.personId, a.notice, moved.r);
      }
      this.write(tx, l.r, moved.r, l.o, moved.occ);
      return ok({ state: moved.r.state });
    });
  }

  private notice(by: PersonId, text: string, r: PickupRequest): PickupRequest["notice"] {
    // A new key for each notice, so resending after a failure is a new send, not a repeat.
    return {
      text: text.trim(),
      by,
      at: this.now(),
      state: "queued",
      key: `${r.id}#${this.id("notice")}`,
    };
  }

  /** Lets a recipient know a request they received has ended or isn't needed. Approved text only. */
  sendNotice(auth: Auth | null, a: { actionId: string; requestId: string; text: string }) {
    if (!auth) return Promise.resolve(no<null>("not_signed_in"));
    return this.step<null>(auth.personId, a.actionId, async (tx) => {
      const l = await this.load(tx, a.requestId);
      if (!l) return no("not_found");
      const r = l.r.value;
      if (!(await this.mayManage(tx, auth.personId, r, l.o.value))) return no("not_authorised");
      const allowed =
        [...ENDED_STATES, "accepted_not_needed"].includes(r.state) && r.state !== "revoked";
      const canSend = r.notice === null || r.notice.state === "failed";
      if (!allowed || !r.delivered || !canSend || !a.text.trim()) return no("not_allowed_in_state");
      const nr = { ...r, notice: this.notice(auth.personId, a.text, r), updatedAt: this.now() };
      this.write(tx, l.r, nr, l.o, { ...l.o.value });
      return ok(null);
    });
  }

  /** Tries a failed delivery again. Authority is checked again when it is sent. */
  retry(auth: Auth | null, a: { actionId: string; requestId: string }) {
    if (!auth) return Promise.resolve(no<null>("not_signed_in"));
    return this.step<null>(auth.personId, a.actionId, async (tx) => {
      const l = await this.load(tx, a.requestId);
      if (!l) return no("not_found");
      if (!(await this.mayManage(tx, auth.personId, l.r.value, l.o.value)))
        return no("not_authorised");
      if (at(this.now()) >= at(l.r.value.replyBy)) return no("expired");
      const moved = this.apply(l.r.value, l.o.value, "retry");
      if (!moved) return no("not_allowed_in_state");
      this.write(tx, l.r, moved.r, l.o, moved.occ);
      return ok(null);
    });
  }

  /**
   * Counts a recipient's own yes that arrived after the deadline or after someone else's yes.
   * Only an adult can do this, only while nobody covers the current revision, and only if the
   * recipient's latest reply is still yes.
   */
  countYes(auth: Auth | null, a: { actionId: string; requestId: string }) {
    if (!auth) return Promise.resolve(no<null>("not_signed_in"));
    return this.step<null>(auth.personId, a.actionId, async (tx) => {
      const l = await this.load(tx, a.requestId);
      if (!l) return no("not_found");
      const r = l.r.value;
      const occ = l.o.value;
      if (!(await this.mayManage(tx, auth.personId, r, occ))) return no("not_authorised");
      if (!(await this.member(tx, r.householdId, r.recipient))) return no("recipient_not_allowed");
      if (r.revision !== occ.revision) return no("revision_mismatch");
      if (occ.coverage) return no("already_covered");
      if (at(this.now()) >= at(occ.startsAt)) return no("expired");
      if (r.replies[r.replies.length - 1]?.answer !== "yes") return no("not_allowed_in_state");
      const moved = this.apply(r, occ, "count_yes");
      if (!moved) return no("not_allowed_in_state");
      this.write(tx, l.r, moved.r, l.o, moved.occ);
      return ok(null);
    });
  }

  /** The adult's phone read a change. Every request for an older revision stops counting. */
  reportOccurrenceChange(
    auth: Auth | null,
    a: {
      actionId: string;
      householdId: string;
      occurrenceId: string;
      revision: number;
      startsAt: IsoTime;
    } & Expectation,
  ) {
    if (!auth) return Promise.resolve(no<{ outdated: string[] }>("not_signed_in"));
    return this.step<{ outdated: string[] }>(auth.personId, a.actionId, async (tx) => {
      if (!(await this.guardian(tx, a.householdId, auth.personId))) return no("not_authorised");
      const o = await tx.get<OccurrenceCoordination>("occurrences", a.occurrenceId);
      if (this.stale(o, a)) return no("conflict");
      if (!o) return ok({ outdated: [] });
      if (o.value.householdId !== a.householdId) return no("not_authorised");
      if (a.revision === o.value.revision && a.startsAt === o.value.startsAt)
        return ok({ outdated: [] });
      if (a.revision <= o.value.revision) return no("revision_mismatch");
      let occ: OccurrenceCoordination = {
        ...o.value,
        revision: a.revision,
        startsAt: a.startsAt,
        coverage: null,
      };
      const outdated: string[] = [];
      for (const rid of o.value.requestIds) {
        const r = await tx.get<PickupRequest>("requests", rid);
        if (!r) continue;
        const moved = this.apply(r.value, occ, "occurrence_changed");
        if (!moved) continue;
        occ = moved.occ;
        tx.put("requests", rid, moved.r, r.version);
        outdated.push(rid);
      }
      tx.put("occurrences", occ.id, occ, o.version);
      return ok({ outdated });
    });
  }

  /** Names the adult who sees unresolved requests for this occurrence. */
  designateResponsible(
    auth: Auth | null,
    a: { actionId: string; occurrenceId: string; adult: PersonId } & Expectation,
  ) {
    if (!auth) return Promise.resolve(no<null>("not_signed_in"));
    return this.step<null>(auth.personId, a.actionId, async (tx) => {
      const o = await tx.get<OccurrenceCoordination>("occurrences", a.occurrenceId);
      if (!o) return no("not_found");
      if (!(await this.guardian(tx, o.value.householdId, auth.personId)))
        return no("not_authorised");
      if (!(await this.guardian(tx, o.value.householdId, a.adult)))
        return no("recipient_not_allowed");
      if (this.stale(o, a)) return no("conflict");
      tx.put("occurrences", o.value.id, { ...o.value, responsibleAdult: a.adult }, o.version);
      return ok(null);
    });
  }

  /** Removes a member. Their requests stop counting at once; nothing more is sent to them. */
  revokeMember(
    auth: Auth | null,
    a: { actionId: string; householdId: string; personId: PersonId },
  ) {
    if (!auth) return Promise.resolve(no<{ affected: string[] }>("not_signed_in"));
    return this.step<{ affected: string[] }>(auth.personId, a.actionId, async (tx) => {
      if (!(await this.guardian(tx, a.householdId, auth.personId))) return no("not_authorised");
      if (a.personId === auth.personId) return no("not_allowed_in_state", "cannot remove yourself");
      const m = await tx.get<Membership>("memberships", memberKey(a.householdId, a.personId));
      if (!m) return no("not_found");
      if (m.value.status === "revoked") return ok({ affected: [] });
      tx.put(
        "memberships",
        memberKey(a.householdId, a.personId),
        { ...m.value, status: "revoked" },
        m.version,
      );
      const affected: string[] = [];
      const occs = await tx.list<OccurrenceCoordination>(
        "occurrences",
        (o) => o.householdId === a.householdId,
      );
      for (const o of occs) {
        let occ = o.value;
        let touched = false;
        for (const rid of occ.requestIds) {
          const r = await tx.get<PickupRequest>("requests", rid);
          if (!r || r.value.recipient !== a.personId) continue;
          const moved = this.apply(r.value, occ, "recipient_revoked");
          if (!moved) continue;
          if (moved.r.state === "blocked") moved.r.blockReason = "recipient_not_active";
          if (moved.r.notice?.state === "queued")
            moved.r.notice = { ...moved.r.notice, state: "not_sent" };
          occ = moved.occ;
          touched = true;
          tx.put("requests", rid, moved.r, r.version);
          affected.push(rid);
        }
        if (touched) tx.put("occurrences", occ.id, occ, o.version);
      }
      return ok({ affected });
    });
  }

  /**
   * Records what an adult, or the person who said yes, reports about collection. A yes alone never
   * sets this.
   */
  reportCollection(
    auth: Auth | null,
    a: { actionId: string; occurrenceId: string; collected: boolean },
  ) {
    if (!auth) return Promise.resolve(no<null>("not_signed_in"));
    return this.step<null>(auth.personId, a.actionId, async (tx) => {
      const o = await tx.get<OccurrenceCoordination>("occurrences", a.occurrenceId);
      if (!o) return no("not_found");
      const occ = o.value;
      const isGuardian = !!(await this.guardian(tx, occ.householdId, auth.personId));
      const isCover =
        occ.coverage?.by === auth.personId &&
        occ.coverage.revision === occ.revision &&
        !!(await this.member(tx, occ.householdId, auth.personId));
      if (!isGuardian && !isCover) return no("not_authorised");
      const collection = {
        status: a.collected ? ("collected" as const) : ("not_collected" as const),
        by: auth.personId,
        at: this.now(),
        revision: occ.revision,
      };
      tx.put("occurrences", occ.id, { ...occ, collection }, o.version);
      return ok(null);
    });
  }

  // ---------- recipient ----------

  /**
   * A reply from the signed-in recipient. Counts only if it comes from the named recipient, for the
   * current revision, before the deadline, while the request is open. Anything else is kept as a
   * late reply that changes nothing.
   */
  reply(
    auth: Auth | null,
    a: { messageId: string; token: string; answer?: "yes" | "no"; text?: string },
  ): Promise<Result<{ counted: boolean; state: RequestState }>> {
    if (!auth) return Promise.resolve(no("not_signed_in"));
    return this.step(auth.personId, `reply:${a.messageId}`, async (tx) => {
      const found = await tx.list<PickupRequest>("requests", (r) => r.replyToken === a.token);
      if (found.length !== 1) return no("not_found");
      const rv = found[0];
      const o = await tx.get<OccurrenceCoordination>("occurrences", rv.value.occurrenceId);
      if (!o) return no("not_found");
      if (rv.value.recipient !== auth.personId) return no("not_recipient");
      if (!(await this.member(tx, rv.value.householdId, auth.personId)))
        return no("not_authorised");

      const answer: Answer = a.answer ?? classify(a.text ?? "");
      const now = this.now();
      let r = rv.value;
      let occ = o.value;

      // The deadline is enforced here too, whether or not expiry has run yet.
      if (at(now) >= at(r.replyBy) && ["waiting", "unclear"].includes(r.state)) {
        const moved = this.apply(r, occ, "deadline");
        if (moved) ({ r, occ } = moved);
      }

      const current = r.revision === occ.revision && at(now) < at(r.replyBy);
      let event: MachineEvent | null = null;
      if (current && ["sending", "waiting", "unclear"].includes(r.state)) {
        event = answer === "yes" ? (occ.coverage ? "yes_when_covered" : "yes") : answer;
      } else if (current && r.state === "declined" && answer === "yes") {
        event = occ.coverage ? "yes_when_covered" : "yes";
      } else if (
        r.revision === occ.revision &&
        r.state === "accepted" &&
        answer === "no" &&
        at(now) < at(occ.startsAt)
      ) {
        event = "no";
      }

      let counted = false;
      if (event) {
        const moved = this.apply(r, occ, event);
        if (moved) {
          ({ r, occ } = moved);
          counted = true;
        }
      }
      const repeat =
        !counted &&
        ((r.state === "accepted" && answer === "yes") ||
          (r.state === "declined" && answer === "no"));
      const replyRecord: Reply = {
        messageId: a.messageId,
        at: now,
        answer,
        text: a.text ?? null,
        effect: counted ? "counted" : repeat ? "repeat" : "not_counted",
      };
      r = { ...r, replies: [...r.replies, replyRecord], delivered: true, updatedAt: now };
      this.write(tx, rv, r, o, occ);
      return ok({ counted, state: r.state });
    });
  }

  /** What a signed-in person sees as a recipient. Details disappear once a request has ended. */
  async inbox(auth: Auth | null): Promise<Result<InboxItem[]>> {
    if (!auth) return no("not_signed_in");
    return this.store.run(async (tx) => {
      const mine = await tx.list<PickupRequest>("requests", (r) => r.recipient === auth.personId);
      const out: InboxItem[] = [];
      for (const { value: r } of mine.sort((x, y) =>
        x.value.createdAt.localeCompare(y.value.createdAt),
      )) {
        if (!(await this.member(tx, r.householdId, auth.personId))) continue;
        if (!r.delivered) continue;
        const from =
          (await tx.get<Membership>("memberships", memberKey(r.householdId, r.approval.by)))?.value
            .displayName ?? "";
        const status = recipientStatus(r, from);
        const ended = ENDED_STATES.includes(r.state);
        out.push({ token: r.replyToken, status, payload: ended ? null : requestPayload(r, from) });
      }
      return ok(out);
    });
  }

  // ---------- system ----------

  /** Moves requests past their deadline. Never contacts anyone. */
  async expireDue(): Promise<string[]> {
    const due = await this.store.run((tx) =>
      tx.list<PickupRequest>(
        "requests",
        (r) =>
          ["queued", "waiting", "unclear"].includes(r.state) && at(r.replyBy) <= at(this.now()),
      ),
    );
    const moved: string[] = [];
    for (const d of due) {
      const res = await this.step<boolean>(null, null, async (tx) => {
        const l = await this.load(tx, d.id);
        if (!l || at(l.r.value.replyBy) > at(this.now())) return ok(false);
        const m = this.apply(l.r.value, l.o.value, "deadline");
        if (!m) return ok(false);
        if (m.r.state === "blocked") m.r.blockReason = "expired";
        this.write(tx, l.r, m.r, l.o, m.occ);
        return ok(true);
      });
      if (res.ok && res.value) moved.push(d.id);
    }
    return moved;
  }

  /**
   * Sends approved requests and notices. Authority, revision, expiry and coverage are checked again in
   * the same atomic step that claims the request; the channel is called only after that commits.
   */
  async deliverDue(): Promise<void> {
    const queued = await this.store.run((tx) =>
      tx.list<PickupRequest>(
        "requests",
        (r) => r.state === "queued" || r.notice?.state === "queued",
      ),
    );
    for (const q of queued) {
      if (q.value.state === "queued") await this.deliverRequest(q.id);
      if (q.value.notice?.state === "queued") await this.deliverNotice(q.id);
    }
  }

  private async deliverRequest(id: string): Promise<void> {
    const claim = await this.step<{ key: string; to: PersonId; payload: Payload } | null>(
      null,
      null,
      async (tx) => {
        const l = await this.load(tx, id);
        if (!l || l.r.value.state !== "queued") return ok(null);
        const r = l.r.value;
        const occ = l.o.value;
        const block = (reason: BlockReason, event: MachineEvent = "claim_blocked") => {
          const m = this.apply(r, occ, event);
          if (!m) return ok(null);
          if (m.r.state === "blocked") m.r.blockReason = reason;
          this.write(tx, l.r, m.r, l.o, m.occ);
          return ok(null);
        };
        const requester = await this.guardian(tx, r.householdId, r.approval.by);
        if (!requester) return block("requester_not_authorised");
        if (!(await this.member(tx, r.householdId, r.recipient)))
          return block("recipient_not_active");
        if (at(this.now()) >= at(r.replyBy)) return block("expired", "deadline");
        if (r.revision !== occ.revision) {
          const m = this.apply(r, occ, "occurrence_changed");
          if (m) this.write(tx, l.r, m.r, l.o, m.occ);
          return ok(null);
        }
        if (occ.coverage && occ.coverage.revision === occ.revision) return block("already_covered");
        const m = this.apply(r, occ, "claim");
        if (!m) return ok(null);
        const attempt = r.attempts.length + 1;
        const key = `${r.id}#${attempt}`;
        m.r.attempts = [...r.attempts, { key, attempt, claimedAt: this.now(), outcome: "pending" }];
        this.write(tx, l.r, m.r, l.o, m.occ);
        return ok({ key, to: r.recipient, payload: requestPayload(r, requester.displayName) });
      },
    );
    if (!claim.ok || !claim.value) return;
    const { key, to, payload } = claim.value;
    const outcome = await this.channel.send(key, to, payload);
    await this.step<null>(null, null, async (tx) => {
      const l = await this.load(tx, id);
      if (!l) return ok(null);
      let r: PickupRequest = {
        ...l.r.value,
        attempts: l.r.value.attempts.map((x) => (x.key === key ? { ...x, outcome } : x)),
        delivered: l.r.value.delivered || outcome === "delivered",
      };
      let occ = l.o.value;
      // If the request was cancelled or answered meanwhile, only the attempt is recorded.
      if (r.state === "sending") {
        const m = this.apply(r, occ, outcome === "delivered" ? "delivered" : "delivery_failed");
        if (m) ({ r, occ } = m);
      }
      this.write(tx, l.r, r, l.o, occ);
      return ok(null);
    });
  }

  private async deliverNotice(id: string): Promise<void> {
    const claim = await this.step<{ key: string; to: PersonId; payload: Payload } | null>(
      null,
      null,
      async (tx) => {
        const l = await this.load(tx, id);
        const r = l?.r.value;
        if (!l || !r || !r.notice || r.notice.state !== "queued") return ok(null);
        const approver = await this.guardian(tx, r.householdId, r.notice.by);
        const recipientActive = await this.member(tx, r.householdId, r.recipient);
        if (!approver || !recipientActive) {
          this.write(tx, l.r, { ...r, notice: { ...r.notice, state: "not_sent" } }, l.o, {
            ...l.o.value,
          });
          return ok(null);
        }
        return ok({
          key: r.notice.key,
          to: r.recipient,
          payload: noticePayload(r, approver.displayName, r.notice.text),
        });
      },
    );
    if (!claim.ok || !claim.value) return;
    const { key, to, payload } = claim.value;
    const outcome = await this.channel.send(key, to, payload);
    await this.step<null>(null, null, async (tx) => {
      const l = await this.load(tx, id);
      if (!l || !l.r.value.notice) return ok(null);
      const r = { ...l.r.value, notice: { ...l.r.value.notice, state: outcome } };
      this.write(tx, l.r, r, l.o, { ...l.o.value });
      return ok(null);
    });
  }

  // ---------- views ----------

  async adultView(auth: Auth | null, householdId: string): Promise<Result<AdultView>> {
    if (!auth) return no("not_signed_in");
    return this.store.run(async (tx) => {
      if (!(await this.guardian(tx, householdId, auth.personId)))
        return no<AdultView>("not_authorised");
      const members = await tx.list<Membership>(
        "memberships",
        (m) => m.householdId === householdId,
      );
      const name = (p: PersonId) =>
        members.find((m) => m.value.personId === p)?.value.displayName ?? "Someone";
      const activeGuardians = new Set(
        members
          .filter((m) => m.value.status === "active" && m.value.role === "guardian")
          .map((m) => m.value.personId),
      );
      const occs = await tx.list<OccurrenceCoordination>(
        "occurrences",
        (o) => o.householdId === householdId,
      );
      const view: AdultView = { occurrences: [], attention: [] };
      for (const o of occs) {
        const occ = o.value;
        const responsibleActive = activeGuardians.has(occ.responsibleAdult);
        const mineToHandle = responsibleActive ? occ.responsibleAdult === auth.personId : true;
        const all: PickupRequest[] = [];
        for (const rid of occ.requestIds) {
          const r = await tx.get<PickupRequest>("requests", rid);
          if (r) all.push(r.value);
        }
        const visible = all.filter(
          (r) =>
            r.approval.by === auth.personId ||
            occ.responsibleAdult === auth.personId ||
            !responsibleActive,
        );
        view.occurrences.push({
          id: occ.id,
          version: o.version,
          revision: occ.revision,
          startsAt: occ.startsAt,
          responsibleAdult: occ.responsibleAdult,
          coverage: occ.coverage,
          collection: occ.collection,
          requests: visible.map((r) => ({
            id: r.id,
            recipient: r.recipient,
            revision: r.revision,
            state: r.state,
            status: adultStatus(r, occ, name),
            replies: r.replies,
            text: r.approval.text,
          })),
        });
        if (!mineToHandle) continue;
        if (!responsibleActive)
          view.attention.push({ kind: "no_responsible_adult", occurrenceId: occ.id });
        view.attention.push(
          ...attentionFor(
            occ,
            all,
            members.map((m) => m.value),
          ),
        );
      }
      return ok(view);
    });
  }
}

function attentionFor(
  occ: OccurrenceCoordination,
  all: PickupRequest[],
  members: Membership[],
): AttentionItem[] {
  const items: AttentionItem[] = [];
  const covered = !!occ.coverage && occ.coverage.revision === occ.revision;
  const current = all.filter((r) => r.revision === occ.revision);
  const stillAsking = current.some((r) => ["queued", "sending", "waiting"].includes(r.state));
  if (!covered && !stillAsking && all.length) {
    const latest = [...all].sort((x, y) => x.createdAt.localeCompare(y.createdAt)).pop()!;
    const asked = new Set(current.map((r) => r.recipient));
    const backups = members
      .filter((m) => m.backup && m.status === "active" && !asked.has(m.personId))
      .map((m) => m.personId);
    items.push({
      kind: "uncovered",
      occurrenceId: occ.id,
      because: latest.state,
      backups,
    });
  }
  for (const r of all) {
    const last = r.replies[r.replies.length - 1];
    if (r.state === "unclear")
      items.push({ kind: "unclear_reply", requestId: r.id, text: last?.text ?? null });
    if (["no_reply", "declined"].includes(r.state) && last?.answer === "yes" && !covered)
      items.push({ kind: "late_yes", requestId: r.id });
    const toldOrMoot = (r.notice !== null && r.notice.state !== "failed") || r.state === "revoked";
    if (
      r.delivered &&
      !toldOrMoot &&
      ["cancelled", "replaced", "outdated", "accepted_not_needed"].includes(r.state)
    ) {
      items.push({ kind: "tell_recipient", requestId: r.id, recipient: r.recipient });
    }
  }
  return items;
}
