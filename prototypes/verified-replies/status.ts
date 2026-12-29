/**
 * The only wording a screen may show for a request. Lovable owns the final words; these are the
 * facts each label is allowed to claim.
 *
 * Never claimed anywhere: that a message was read or seen, that a person is free or available, that a
 * pickup is "sorted", "done" or "confirmed", or that a child was collected because someone said yes.
 * "Delivered" is avoided too: the channel knows a message reached an inbox, not that anyone opened it.
 */
import { londonParts } from "./time";
import type { OccurrenceCoordination, PersonId, PickupRequest } from "./types";

export interface AdultStatus {
  label: string;
  /** A second line, when there is something the adult should know. */
  detail: string | null;
  needsYou: boolean;
}

const hhmm = (iso: string) => londonParts(iso).time;

export function adultStatus(
  r: PickupRequest,
  occ: OccurrenceCoordination,
  name: (p: PersonId) => string,
): AdultStatus {
  const who = name(r.recipient);
  const by = hhmm(r.replyBy);
  // The recipient got the request and hasn't been told it changed, or the message telling them failed.
  const needsTelling = r.delivered && (r.notice === null || r.notice.state === "failed");
  const noticeLine =
    r.notice &&
    {
      queued: `Sending your message to ${who}`,
      delivered: `${who} was sent your message`,
      failed: `Couldn't send your message to ${who}`,
      not_sent: `Your message to ${who} wasn't sent`,
    }[r.notice.state];
  const told = noticeLine ?? (r.delivered ? `${who} hasn't been told` : null);
  const s = (label: string, detail: string | null, needsYou: boolean): AdultStatus => ({
    label,
    detail,
    needsYou,
  });
  switch (r.state) {
    case "queued":
      return s("Not sent yet", null, false);
    case "sending":
      return s(`Sending to ${who}`, null, false);
    case "waiting":
      return s(`Asked ${who}`, `Reply by ${by}`, false);
    case "unclear":
      return s(`${who} replied, but not with a clear yes or no`, `Reply by ${by}`, true);
    case "not_delivered":
      return s(`Couldn't reach ${who}`, "Nobody else has been asked", true);
    case "accepted":
      return s(`${who} said yes`, collectionLine(occ, name), false);
    case "accepted_not_needed":
      return s(
        `${who} said yes after someone else`,
        noticeLine ?? `${who} doesn't know they aren't needed`,
        r.notice === null || r.notice.state === "failed",
      );
    case "declined": {
      // A yes after a no only stays a yes-in-waiting when it came after the deadline.
      const lateYes = r.replies[r.replies.length - 1]?.answer === "yes";
      return s(
        `${who} said no`,
        lateYes ? `${who} said yes after ${by}` : "Nobody else has been asked",
        true,
      );
    }
    case "no_reply": {
      const lateYes = r.replies[r.replies.length - 1]?.answer === "yes";
      return s(
        `No reply from ${who} by ${by}`,
        lateYes ? `${who} said yes after ${by}` : "Nobody else has been asked",
        true,
      );
    }
    case "blocked": {
      const why = {
        recipient_not_active: `${who} can no longer be asked`,
        requester_not_authorised: "The person who asked can no longer ask",
        expired: `It wasn't sent before ${by}`,
        already_covered: "Someone had already said yes",
      }[r.blockReason ?? "expired"];
      return s("Not sent", why, r.blockReason !== "already_covered");
    }
    case "cancelled":
      return s("Cancelled", told, needsTelling);
    case "replaced":
      return s("Replaced by a new request", told, needsTelling);
    case "outdated":
      return s(
        r.delivered
          ? `The time changed after ${who} was asked`
          : "The time changed before this was sent",
        noticeLine ?? (r.delivered ? `${who}'s reply no longer counts` : null),
        true,
      );
    case "revoked":
      return s(`${who} can no longer be asked`, "Their reply no longer counts", true);
  }
}

/** Collection is only ever what a person reported, with who reported it. */
export function collectionLine(occ: OccurrenceCoordination, name: (p: PersonId) => string): string {
  const c = occ.collection;
  if (!c || c.revision !== occ.revision) return "Collection not confirmed";
  return c.status === "collected"
    ? `${name(c.by)} says the pickup happened`
    : `${name(c.by)} says the pickup didn't happen`;
}

/** What the recipient sees in their inbox. Never names anyone else or says why a request ended. */
export function recipientStatus(r: PickupRequest, from: string): string {
  const by = hhmm(r.replyBy);
  switch (r.state) {
    case "sending":
    case "waiting":
      return `${from} asked you · reply by ${by}`;
    case "unclear":
      return `${from} can see your message. Tap Yes or No to answer.`;
    case "accepted":
      return `You said yes. ${from} can see it.`;
    case "accepted_not_needed":
      return `You said yes, but ${from} has already arranged this.`;
    case "declined":
      return `You said no. ${from} can see it.`;
    case "no_reply":
      return `This request closed at ${by}. ${from} will see a reply, but it won't count unless ${from} accepts it.`;
    case "cancelled":
    case "replaced":
    case "outdated":
      return `${from} withdrew this request.`;
    default:
      return "";
  }
}

/** Words no status may contain, checked against every label and detail in the tests. */
export const FORBIDDEN_CLAIMS = [
  /\bread\b/i,
  /\bseen\b/i,
  /\bavailable\b/i,
  /\bfree\b/i,
  /\bsorted\b/i,
  /\bdone\b/i,
  /\bdelivered\b/i,
  /\bcollected\b/i,
];
