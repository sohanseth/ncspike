/**
 * The request state machine as data. `next()` is the only way the service changes a request's state,
 * so this table is the complete list of allowed transitions. Anything not listed is refused.
 */
import type { RequestState } from "./types";

export type MachineEvent =
  /** Delivery worker: every authority check passed. */
  | "claim"
  /** Delivery worker: a check failed (recipient or requester no longer authorised, already covered). */
  | "claim_blocked"
  | "delivered"
  | "delivery_failed"
  /** An adult retries a failed delivery before the reply deadline. */
  | "retry"
  /** The named recipient says yes to the current revision while nobody else covers it. */
  | "yes"
  /** The same, but another request already covers this occurrence. */
  | "yes_when_covered"
  | "no"
  | "unclear"
  /** The reply deadline passes. */
  | "deadline"
  | "cancel"
  | "reassign"
  | "occurrence_changed"
  | "recipient_revoked"
  /** An adult counts a yes that arrived late or after someone else's yes, once coverage is free. */
  | "count_yes";

export interface Transition {
  from: RequestState;
  event: MachineEvent;
  to: RequestState;
  /** What else happens, in words, for the documentation. */
  effect: string;
}

const COVER = "takes coverage for this revision";
const UNCOVER = "releases coverage if this request held it";
const FLAG = "the responsible adult sees it";

const ends = (from: RequestState, extra = ""): Transition[] => [
  { from, event: "cancel", to: "cancelled", effect: `${UNCOVER}${extra}` },
  {
    from,
    event: "reassign",
    to: "replaced",
    effect: `${UNCOVER}; a new request is created in the same step`,
  },
];

export const TRANSITIONS: readonly Transition[] = [
  // queued: approved, not yet sent
  { from: "queued", event: "claim", to: "sending", effect: "authority rechecked in the same step" },
  { from: "queued", event: "claim_blocked", to: "blocked", effect: `nothing sent; ${FLAG}` },
  { from: "queued", event: "deadline", to: "blocked", effect: `nothing sent (expired); ${FLAG}` },
  { from: "queued", event: "occurrence_changed", to: "outdated", effect: `nothing sent; ${FLAG}` },
  { from: "queued", event: "recipient_revoked", to: "blocked", effect: `nothing sent; ${FLAG}` },
  ...ends("queued"),

  // sending: claimed by the delivery worker
  { from: "sending", event: "delivered", to: "waiting", effect: "" },
  {
    from: "sending",
    event: "delivery_failed",
    to: "not_delivered",
    effect: `no automatic retry; ${FLAG}`,
  },
  { from: "sending", event: "yes", to: "accepted", effect: `a reply proves delivery; ${COVER}` },
  { from: "sending", event: "yes_when_covered", to: "accepted_not_needed", effect: FLAG },
  { from: "sending", event: "no", to: "declined", effect: FLAG },
  { from: "sending", event: "unclear", to: "unclear", effect: FLAG },
  { from: "sending", event: "occurrence_changed", to: "outdated", effect: FLAG },
  { from: "sending", event: "recipient_revoked", to: "revoked", effect: FLAG },
  ...ends("sending"),

  // waiting: delivered, no reply yet
  { from: "waiting", event: "yes", to: "accepted", effect: COVER },
  { from: "waiting", event: "yes_when_covered", to: "accepted_not_needed", effect: FLAG },
  { from: "waiting", event: "no", to: "declined", effect: FLAG },
  { from: "waiting", event: "unclear", to: "unclear", effect: FLAG },
  { from: "waiting", event: "deadline", to: "no_reply", effect: `no backup contacted; ${FLAG}` },
  { from: "waiting", event: "occurrence_changed", to: "outdated", effect: FLAG },
  { from: "waiting", event: "recipient_revoked", to: "revoked", effect: FLAG },
  ...ends("waiting"),

  // unclear: a reply that is not a clear yes or no
  { from: "unclear", event: "yes", to: "accepted", effect: COVER },
  { from: "unclear", event: "yes_when_covered", to: "accepted_not_needed", effect: FLAG },
  { from: "unclear", event: "no", to: "declined", effect: FLAG },
  { from: "unclear", event: "unclear", to: "unclear", effect: "the latest text is shown" },
  { from: "unclear", event: "deadline", to: "no_reply", effect: FLAG },
  { from: "unclear", event: "occurrence_changed", to: "outdated", effect: FLAG },
  { from: "unclear", event: "recipient_revoked", to: "revoked", effect: FLAG },
  ...ends("unclear"),

  // not_delivered: the channel failed
  {
    from: "not_delivered",
    event: "retry",
    to: "queued",
    effect: "authority rechecked again at delivery",
  },
  { from: "not_delivered", event: "occurrence_changed", to: "outdated", effect: FLAG },
  { from: "not_delivered", event: "recipient_revoked", to: "blocked", effect: FLAG },
  ...ends("not_delivered"),

  // accepted: holds coverage. Collection is still unknown.
  { from: "accepted", event: "no", to: "declined", effect: `withdrawn yes; ${UNCOVER}; ${FLAG}` },
  { from: "accepted", event: "occurrence_changed", to: "outdated", effect: `${UNCOVER}; ${FLAG}` },
  { from: "accepted", event: "recipient_revoked", to: "revoked", effect: `${UNCOVER}; ${FLAG}` },
  ...ends("accepted"),

  // accepted_not_needed: said yes after someone else
  {
    from: "accepted_not_needed",
    event: "count_yes",
    to: "accepted",
    effect: `only if coverage is free; ${COVER}`,
  },
  { from: "accepted_not_needed", event: "occurrence_changed", to: "outdated", effect: FLAG },
  { from: "accepted_not_needed", event: "recipient_revoked", to: "revoked", effect: FLAG },
  ...ends("accepted_not_needed"),

  // declined: a yes before the deadline still counts while the request is current; a yes after it
  // is kept and needs an adult to count it.
  {
    from: "declined",
    event: "yes",
    to: "accepted",
    effect: `changed their mind before the deadline; ${COVER}`,
  },
  {
    from: "declined",
    event: "count_yes",
    to: "accepted",
    effect: `only with a later yes and free coverage; ${COVER}`,
  },
  { from: "declined", event: "yes_when_covered", to: "accepted_not_needed", effect: FLAG },
  { from: "declined", event: "occurrence_changed", to: "outdated", effect: "" },
  { from: "declined", event: "recipient_revoked", to: "revoked", effect: "" },
  ...ends("declined"),

  // no_reply: the deadline passed. A later yes is recorded and needs an adult to count it.
  {
    from: "no_reply",
    event: "count_yes",
    to: "accepted",
    effect: `only with a late yes and free coverage; ${COVER}`,
  },
  { from: "no_reply", event: "occurrence_changed", to: "outdated", effect: "" },
  { from: "no_reply", event: "recipient_revoked", to: "revoked", effect: "" },
  ...ends("no_reply"),

  // blocked: never sent
  ...ends("blocked"),
];

export function next(from: RequestState, event: MachineEvent): RequestState | null {
  const t = TRANSITIONS.find((x) => x.from === from && x.event === event);
  return t ? t.to : null;
}
