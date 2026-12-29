/**
 * Verified caregiver replies: development prototype for assignment 14.
 *
 * Local only. Nothing here is imported by the app, talks to a network or stores anything outside
 * memory. See README.md in this folder and docs/35-verified-replies-prototype.md.
 */

export type PersonId = string;
export type HouseholdId = string;
export type RequestId = string;
export type OccurrenceId = string;
export type IsoTime = string;

/** A verified session. The service takes the actor only from here, never from a request body. */
export interface Auth {
  personId: PersonId;
}

// ---------- Roles ----------

/**
 * guardian: an authorised adult for the household's children. May ask, cancel, reassign, revoke,
 *   designate who is responsible and report collection.
 * caregiver: an approved contact. May read and answer only requests addressed to them.
 * A caregiver marked `backup` is listed for the adult's own use. Nothing ever contacts a backup
 * automatically.
 */
export type Role = "guardian" | "caregiver";

export interface Membership {
  householdId: HouseholdId;
  personId: PersonId;
  role: Role;
  status: "active" | "revoked";
  backup: boolean;
  /** Shown to other members: a first name only. */
  displayName: string;
}

// ---------- Requests ----------

export type RequestState =
  | "queued"
  | "sending"
  | "waiting"
  | "unclear"
  | "not_delivered"
  | "accepted"
  | "accepted_not_needed"
  | "declined"
  | "no_reply"
  | "blocked"
  | "cancelled"
  | "replaced"
  | "outdated"
  | "revoked";

/** States a request never leaves. */
export const ENDED_STATES: readonly RequestState[] = [
  "cancelled",
  "replaced",
  "outdated",
  "revoked",
];

/** States in which the recipient is still being asked. */
export const OPEN_STATES: readonly RequestState[] = ["queued", "sending", "waiting", "unclear"];

export type BlockReason =
  "recipient_not_active" | "requester_not_authorised" | "expired" | "already_covered";

/** The handoff details the adult approved, copied once at approval and never edited. */
export interface ApprovedDetails {
  child: string;
  /** Local date, YYYY-MM-DD, Europe/London. */
  date: string;
  /** Local time, HH:MM, Europe/London. */
  time: string;
  place: string;
}

export interface Approval {
  by: PersonId;
  at: IsoTime;
  text: string;
  details: ApprovedDetails;
}

export type Answer = "yes" | "no" | "unclear";

export interface Reply {
  messageId: string;
  at: IsoTime;
  answer: Answer;
  /** Free text exactly as received. Shown to the requester and the responsible adult only. */
  text: string | null;
  /**
   * counted: it changed the request. repeat: the same answer again. not_counted: the request had
   * ended, the deadline had passed, it was for an old revision, or it came after someone else's yes.
   */
  effect: "counted" | "repeat" | "not_counted";
}

export interface DeliveryAttempt {
  key: string;
  attempt: number;
  claimedAt: IsoTime;
  outcome: "pending" | "delivered" | "failed";
}

export interface Notice {
  text: string;
  by: PersonId;
  at: IsoTime;
  state: "queued" | "delivered" | "failed" | "not_sent";
  key: string;
}

export interface PickupRequest {
  id: RequestId;
  householdId: HouseholdId;
  occurrenceId: OccurrenceId;
  /** The occurrence revision this request is for. A reply to another revision never counts. */
  revision: number;
  recipient: PersonId;
  approval: Approval;
  replyBy: IsoTime;
  /** Opaque token the recipient's reply carries. Bound to this request and revision. */
  replyToken: string;
  state: RequestState;
  blockReason: BlockReason | null;
  /** The request that replaced this one, after a reassignment. */
  replacedBy: RequestId | null;
  attempts: DeliveryAttempt[];
  /** True once any attempt reached the recipient. Used to tell whether they need telling. */
  delivered: boolean;
  replies: Reply[];
  notice: Notice | null;
  createdAt: IsoTime;
  updatedAt: IsoTime;
}

// ---------- Occurrence coordination ----------

/** "Someone said yes" and "the child was collected" are separate facts, recorded separately. */
export interface Coverage {
  requestId: RequestId;
  by: PersonId;
  revision: number;
  at: IsoTime;
}

export interface CollectionReport {
  status: "collected" | "not_collected";
  by: PersonId;
  at: IsoTime;
  revision: number;
}

/**
 * One record per occurrence: the single authoritative version. Every change to a request for this
 * occurrence also writes this record, so all changes for one occurrence are serialised by its version.
 */
export interface OccurrenceCoordination {
  id: OccurrenceId;
  householdId: HouseholdId;
  revision: number;
  /** Local pickup time of the current revision, for checking expiry. ISO in UTC. */
  startsAt: IsoTime;
  responsibleAdult: PersonId;
  coverage: Coverage | null;
  /** Unknown until an adult, or the person who said yes, reports it. Never set by an acceptance. */
  collection: CollectionReport | null;
  requestIds: RequestId[];
}

// ---------- Results ----------

export type Refusal =
  | "not_signed_in"
  | "not_authorised"
  | "not_found"
  | "recipient_not_allowed"
  | "revision_mismatch"
  | "already_covered"
  | "already_asked"
  | "bad_expiry"
  | "bad_text"
  | "conflict"
  | "not_allowed_in_state"
  | "expired"
  | "not_recipient"
  | "busy";

export type Result<T> = { ok: true; value: T } | { ok: false; refusal: Refusal; detail?: string };
