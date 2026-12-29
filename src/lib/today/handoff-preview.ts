/**
 * Preview-only model of the v1.0 verified handoff, for /preview/today behind the "handoff" switch (assignment 15).
 * Made-up data only: nothing is sent, saved or fetched, and no inbox exists. The states, the fields a recipient may
 * get and the facts each label may claim follow the state table in docs/35; the words are Lovable's.
 * Not part of contract today/1 and not used by /today. Delete this file, HandoffPreview.tsx and the switch to roll back.
 */
import type { IsoInstant, LocalDate, LocalTime, OccurrenceView, TodayView } from "./contract-v1";
import { FIXTURE_05 } from "./contract-v1";
import { clock, dayLabel, when } from "./preview";

// ------------------------------------------------------------------------------------------------ shapes
export const REQUEST_STATES = [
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
] as const;
export type RequestState = (typeof REQUEST_STATES)[number];
export const ENDED: readonly RequestState[] = ["cancelled", "replaced", "outdated", "revoked"];
export type BlockReason = "recipient_not_active" | "requester_not_authorised" | "expired" | "already_covered";

export interface HandoffReply {
  at: IsoInstant;
  answer: "yes" | "no" | "unclear";
  /** Free text exactly as received; null for a tap on Yes or No. */
  text: string | null;
  /** False when it came after the request closed: kept and shown, but it changed nothing. */
  counted: boolean;
}
/** What the adult approved to share. Nothing else about the pickup ever reaches the recipient. */
export interface ApprovedDetails {
  child: string;
  date: LocalDate;
  time: LocalTime;
  place: string;
}
export interface HandoffRequest {
  state: RequestState;
  blockReason: BlockReason | null;
  who: string;
  approvedAt: IsoInstant;
  /** True once the channel says it reached the recipient's inbox. Says nothing about it being opened. */
  reachedInbox: boolean;
  replyBy: IsoInstant;
  /** The pickup time this request was for. A reply for an older time never counts. */
  forTime: LocalTime;
  replies: HandoffReply[];
  /** When the request ended or closed (cancelled, time changed, deadline passed). */
  closedAt: IsoInstant | null;
  /** The follow-up message to the recipient after a request ended. */
  notice: "none" | "sending" | "sent" | "failed";
  /** Only ever a person's own report, never set by a yes. */
  collection: { status: "collected" | "not_collected"; at: IsoInstant } | null;
}

// ------------------------------------------------------------------------------------------------ made-up people
/** The adult's own first name as the recipient sees it, and the people they have added. Alphabetical; none is suggested. */
export const REQUESTER = "Sam";
export const PEOPLE = [
  { name: "Alex", role: "Caregiver" },
  { name: "Jordan", role: "Parent" },
  { name: "Priya", role: "Caregiver, listed by you as a backup" },
] as const;
export const DEFAULT_RECIPIENT = "Alex";
/** The place the adult approved for sharing. Contract today/1 has only the message's own words, which name the school. */
const SHARE_PLACE = "Main gate";
const DAY = "2027-01-12";
const T = (hhmm: string): IsoInstant => `${DAY}T${hhmm}:00Z`; // January in London is UTC
const REPLY_BY = T("12:00");

// ------------------------------------------------------------------------------------------------ steps
const asked = (who: string): HandoffRequest => ({
  state: "waiting",
  blockReason: null,
  who,
  approvedAt: T("08:21"),
  reachedInbox: true,
  replyBy: REPLY_BY,
  forTime: "15:15",
  replies: [],
  closedAt: null,
  notice: "none",
  collection: null,
});
const reply = (hhmm: string, answer: HandoffReply["answer"], text: string | null = null, counted = true): HandoffReply => ({ at: T(hhmm), answer, text, counted });

export interface HandoffStep {
  label: string;
  /** The fixture day this step is drawn on. */
  view: string;
  request: (who: string) => HandoffRequest | null;
}
export const HANDOFF_STEPS: Record<string, HandoffStep> = {
  ready: { label: "Nothing asked yet", view: "urgent", request: () => null },
  queued: { label: "Not sent yet", view: "urgent", request: (w) => ({ ...asked(w), state: "queued", reachedInbox: false }) },
  deliveryUnknown: { label: "Delivery unknown", view: "urgent", request: (w) => ({ ...asked(w), state: "sending", reachedInbox: false }) },
  waiting: { label: "Waiting for a reply", view: "urgent", request: asked },
  unclear: { label: "Unclear reply", view: "urgent", request: (w) => ({ ...asked(w), state: "unclear", replies: [reply("09:02", "unclear", "yes but I'll be late")] }) },
  accepted: { label: "Said yes", view: "urgent", request: (w) => ({ ...asked(w), state: "accepted", replies: [reply("09:02", "yes")] }) },
  reported: {
    label: "Said yes, pickup reported by you",
    view: "urgent",
    request: (w) => ({ ...asked(w), state: "accepted", replies: [reply("09:02", "yes")], collection: { status: "collected", at: T("15:22") } }),
  },
  declined: { label: "Said no", view: "urgent", request: (w) => ({ ...asked(w), state: "declined", replies: [reply("09:02", "no")] }) },
  expired: { label: "No reply by noon", view: "urgent", request: (w) => ({ ...asked(w), state: "no_reply", closedAt: REPLY_BY }) },
  lateYes: {
    label: "Late yes, after noon",
    view: "urgent",
    request: (w) => ({ ...asked(w), state: "no_reply", closedAt: REPLY_BY, replies: [reply("12:10", "yes", null, false)] }),
  },
  failed: { label: "Couldn't be sent", view: "urgent", request: (w) => ({ ...asked(w), state: "not_delivered", reachedInbox: false }) },
  cancelled: { label: "Cancelled by you", view: "urgent", request: (w) => ({ ...asked(w), state: "cancelled", closedAt: T("09:30") }) },
  cancelledTold: { label: "Cancelled, and told", view: "urgent", request: (w) => ({ ...asked(w), state: "cancelled", closedAt: T("09:30"), notice: "sent" }) },
  timeChanged: {
    label: "New notice after a yes",
    view: "changedAgain",
    request: (w) => ({ ...asked(w), state: "outdated", replies: [reply("09:02", "yes")], closedAt: T("09:41") }),
  },
  timeChangedTold: {
    label: "New notice, and told",
    view: "changedAgain",
    request: (w) => ({ ...asked(w), state: "outdated", replies: [reply("09:02", "yes")], closedAt: T("09:41"), notice: "sent" }),
  },
  manualNote: { label: "Your own note, no reply", view: "manuallyChecked", request: (w) => ({ ...asked(w), state: "no_reply", closedAt: REPLY_BY }) },
};
export const HANDOFF_KEYS = Object.keys(HANDOFF_STEPS);
export function handoffKeyOf(value: unknown): string | null {
  return typeof value === "string" && Object.hasOwn(HANDOFF_STEPS, value) ? value : null;
}

const MAYA = FIXTURE_05.urgent.lead?.occurrenceId;
export interface Handoff {
  /** null: nothing has been asked yet. */
  request: HandoffRequest | null;
  details: ApprovedDetails;
  lead: OccurrenceView;
}
/**
 * What the handoff feature shows for a day. null means it shows nothing at all: the switch is off, the day has no
 * pickup that changed (a quiet day stays quiet), or the adult is collecting and never asked anyone.
 * Choosing to collect yourself while a request is still live cancels it, so the two can never disagree.
 */
export function handoffFor(view: TodayView, stepKey: string | null, who: string = DEFAULT_RECIPIENT): Handoff | null {
  const step = stepKey ? HANDOFF_STEPS[stepKey] : undefined;
  const lead = view.lead;
  if (!step || !lead || lead.occurrenceId !== MAYA || lead.kind !== "event" || !lead.change) return null;
  const time = lead.pending?.change.after?.time ?? lead.slot.time;
  const child = lead.shareName ?? lead.personLabel;
  if (!time || !child) return null;
  const details: ApprovedDetails = { child, date: lead.slot.date, time, place: SHARE_PLACE };
  let request = step.request(who);
  // A live request is for the current time. One that ended at a new notice keeps the time it was sent for.
  if (request) request = { ...request, forTime: ENDED.includes(request.state) ? (lead.slot.time ?? time) : time };
  if (lead.resolution.choice === "self") {
    if (!request) return null;
    if (!ENDED.includes(request.state)) request = { ...request, state: "cancelled", closedAt: lead.resolution.at ?? request.approvedAt, collection: null };
  }
  return { request, details, lead };
}

// ------------------------------------------------------------------------------------------------ words
type Zone = { timeZone: string; today: LocalDate };
/** "12 noon" for the reply deadline, otherwise the usual clock. */
export function replyByText(iso: IsoInstant, zone: Zone): string {
  const t = when(iso, zone);
  return t === "12:00 pm" ? "12 noon" : t;
}

/** The exact message, built only from the approved details. The adult can't reword it in this preview. */
export function requestText(who: string, d: ApprovedDetails, zone: Zone): string {
  const day = d.date === zone.today ? "today" : `on ${dayLabel(d.date)}`;
  return `Hi ${who}, could you collect ${d.child} from the ${d.place.toLowerCase()} at ${clock(d.time)} ${day}?`;
}
/** The follow-up after a request ended. It never carries the reason, the source or the new time. */
export function noticeText(who: string, timeChanged: boolean, d: ApprovedDetails): string {
  return timeChanged
    ? `Hi ${who}, the pickup time for ${d.child} has changed, so please ignore my earlier request. I'll ask again if I need you.`
    : `Hi ${who}, I no longer need you to collect ${d.child} today. Thank you.`;
}

/** Everything the recipient is given, field by field. There is no other route for a detail to reach them. */
export interface RecipientPayload {
  from: string;
  text: string;
  child: string;
  date: LocalDate;
  time: LocalTime;
  place: string;
  replyBy: IsoInstant;
}
export function recipientPayload(who: string, d: ApprovedDetails, zone: Zone, replyBy: IsoInstant = REPLY_BY): RecipientPayload {
  return { from: REQUESTER, text: requestText(who, d, zone), child: d.child, date: d.date, time: d.time, place: d.place, replyBy };
}
/** Said plainly before sending, so the adult knows what stays on the phone. */
export const NEVER_SHARED = [
  "the school's message, or who sent it",
  "the club's name and the old time",
  "your calendar, or that you're busy",
  "anyone else you've added",
] as const;
export const CHANNEL = {
  name: "In the app",
  detail: (who: string) => `${who} gets it in their own inbox in this app, signed in as themselves. Not a text, an email or WhatsApp.`,
  simulated: "Simulation: no inbox exists yet, and nothing is sent.",
} as const;
export function fallbackText(who: string, d: ApprovedDetails, replyBy: IsoInstant, zone: Zone): string[] {
  const by = replyByText(replyBy, zone);
  return [
    `${who} can answer until ${by}. Then the request closes and I show it here as needing you.`,
    `Nobody else is asked for you. A yes after ${by} is kept, but it only counts if you accept it.`,
    `${by === "12 noon" ? "Noon" : by} leaves you time to arrange something else before ${clock(d.time)}.`,
  ];
}

/** What the recipient's inbox says for each state. It never names anyone else or says why a request ended. */
export function recipientStatus(r: HandoffRequest, zone: Zone): string {
  const by = replyByText(r.replyBy, zone);
  switch (r.state) {
    case "queued":
    case "not_delivered":
    case "blocked":
    case "revoked":
      return "";
    case "sending":
    case "waiting":
      return `${REQUESTER} asked you · reply by ${by}`;
    case "unclear":
      return `${REQUESTER} can see your message. Tap Yes or No to answer.`;
    case "accepted":
      return `You said yes. ${REQUESTER} can see it.`;
    case "accepted_not_needed":
      return `You said yes, but ${REQUESTER} has already arranged this.`;
    case "declined":
      return `You said no. ${REQUESTER} can see it.`;
    case "no_reply":
      return `This request closed at ${by}. ${REQUESTER} will get a reply you send now, but it won't count unless ${REQUESTER} accepts it.`;
    case "cancelled":
    case "replaced":
    case "outdated":
      return `${REQUESTER} withdrew this request.`;
  }
}

export type Evidence = { kind: "signed_in"; text: string } | { kind: "your_note"; text: string };
export type HandoffTone = "waiting" | "yes" | "needs_you" | "ended";
export interface HandoffStatus {
  label: string;
  lines: string[];
  needsYou: boolean;
  tone: HandoffTone;
  /** How each fact is known: a reply from the signed-in recipient, or the adult's own note. Never merged. */
  evidence: Evidence[];
}

const lastReply = (r: HandoffRequest) => r.replies[r.replies.length - 1];
const ANSWER = { yes: "Yes", no: "No", unclear: "Not a clear yes or no" } as const;

export function handoffStatus(h: Handoff, zone: Zone): HandoffStatus {
  const r = h.request;
  const child = h.details.child;
  const note = h.lead.manualCheck;
  const evidence: Evidence[] = [];
  if (!r) return { label: `Nobody has been asked to collect ${child}`, lines: ["You choose who to ask. I never pick or suggest a person."], needsYou: false, tone: "waiting", evidence };
  const who = r.who;
  const by = replyByText(r.replyBy, zone);
  const last = lastReply(r);
  if (last) {
    evidence.push({
      kind: "signed_in",
      text: `${ANSWER[last.answer]}, from ${who} signed in, ${when(last.at, zone)}${last.counted ? "" : ` (after ${by}, not counted)`}`,
    });
  }
  if (note && !note.stale) evidence.push({ kind: "your_note", text: `Your note at ${when(note.at, zone)}, not a reply from ${note.helperLabel ?? who}` });
  if (r.collection) evidence.push({ kind: "your_note", text: `Your report at ${when(r.collection.at, zone)}, not something I can check` });
  const told =
    r.notice === "sent"
      ? `${who} was sent your message.`
      : r.notice === "sending"
        ? `Sending your message to ${who}.`
        : r.notice === "failed"
          ? `Your message to ${who} couldn't be sent.`
          : r.reachedInbox
            ? `${who} hasn't been told.`
            : null;
  const needsTelling = r.reachedInbox && (r.notice === "none" || r.notice === "failed");
  const nobody = "Nobody else has been asked.";
  const s = (label: string, lines: (string | null)[], needsYou: boolean, tone: HandoffTone): HandoffStatus => ({
    label,
    lines: lines.filter((x): x is string => !!x),
    needsYou,
    tone,
    evidence,
  });
  const lateYes = last?.answer === "yes" && !last.counted ? `${who} said yes at ${when(last.at, zone)}, after the request closed. It doesn't count unless you accept it.` : null;
  const yourNote = note && !note.stale ? "Your own note stands beside this. It isn't a reply from the app." : null;
  switch (r.state) {
    case "queued":
      return s("Not sent yet", [`Approved at ${when(r.approvedAt, zone)}. It hasn't gone to ${who}.`], false, "waiting");
    case "sending":
      return s("Delivery unknown", [`Sent at ${when(r.approvedAt, zone)}. I can't tell yet whether it reached ${who}.`, `Reply by ${by}.`], false, "waiting");
    case "waiting":
      return s(`Asked ${who}`, [`Reply by ${by}.`, `It reached ${who}'s inbox. I can't tell whether ${who} has opened it.`], false, "waiting");
    case "unclear":
      return s(
        `${who} replied, but not with a clear yes or no`,
        [last?.text ? `${who} wrote: “${last.text}”` : null, `I don't guess what a reply means. ${who} has been asked to tap Yes or No by ${by}.`],
        true,
        "needs_you",
      );
    case "not_delivered":
      return s(`Couldn't reach ${who}`, ["The request didn't go through. I don't try again by myself.", nobody], true, "needs_you");
    case "accepted":
      return s(
        `${who} said yes`,
        r.collection
          ? [r.collection.status === "collected" ? "You say the pickup happened." : "You say the pickup didn't happen."]
          : ["Collection not confirmed.", `A yes is ${who}'s word for ${clock(r.forTime)}. I can't tell whether ${child} is picked up.`],
        false,
        "yes",
      );
    case "accepted_not_needed":
      return s(`${who} said yes after someone else`, [r.notice === "none" ? `${who} doesn't know they aren't needed.` : told], r.notice === "none" || r.notice === "failed", "needs_you");
    case "declined":
      return s(`${who} said no`, [lateYes ?? nobody], true, "needs_you");
    case "no_reply":
      return s(`No reply from ${who} by ${by}`, ["The request has closed.", lateYes ?? nobody, yourNote], !yourNote, yourNote ? "ended" : "needs_you");
    case "blocked": {
      const why = {
        recipient_not_active: `${who} can no longer be asked.`,
        requester_not_authorised: "The person who asked can no longer ask.",
        expired: `It wasn't sent before ${by}.`,
        already_covered: "Someone had already said yes.",
      }[r.blockReason ?? "expired"];
      return s("Not sent", [why], r.blockReason !== "already_covered", "needs_you");
    }
    case "cancelled":
      return s(
        h.lead.resolution.choice === "self" ? `Cancelled: you're collecting ${child}` : "Cancelled",
        [told, last?.answer === "yes" ? `${who}'s yes no longer counts.` : null],
        needsTelling,
        needsTelling ? "needs_you" : "ended",
      );
    case "replaced":
      return s("Replaced by a new request", [told], needsTelling, needsTelling ? "needs_you" : "ended");
    case "outdated":
      return s(
        r.reachedInbox ? `The time changed after ${who} was asked` : "The time changed before this was sent",
        [
          r.reachedInbox ? `${who}'s ${last?.answer === "yes" ? "yes" : "request"} was for ${clock(r.forTime)} and no longer counts.` : null,
          h.details.time !== r.forTime ? `The pickup is now ${clock(h.details.time)}. Nothing has been sent again.` : "Nothing has been sent again.",
          told,
        ],
        true,
        "needs_you",
      );
    case "revoked":
      return s(`${who} can no longer be asked`, ["Their reply no longer counts.", nobody], true, "needs_you");
  }
}

// ------------------------------------------------------------------------------------------------ actions
export type HandoffActionKind = "ask" | "retry" | "cancel" | "reassign" | "count_yes" | "tell" | "report_collected" | "report_not_collected";
export interface HandoffAction {
  kind: HandoffActionKind;
  label: string;
  primary: boolean;
}
const OPEN: readonly RequestState[] = ["queued", "sending", "waiting", "unclear"];

/** The ways out of each state. Every one is a step the state table in docs/35 allows; nothing is offered that it refuses. */
export function handoffActions(h: Handoff, now: LocalTime | null = null): HandoffAction[] {
  const r = h.request;
  const a = (kind: HandoffActionKind, label: string, primary = false): HandoffAction => ({ kind, label, primary });
  if (!r) return [a("ask", `Ask someone to collect ${h.details.child}`)];
  const self = h.lead.resolution.choice === "self";
  const noted = !!h.lead.manualCheck && !h.lead.manualCheck.stale;
  const last = lastReply(r);
  const out: HandoffAction[] = [];
  const canTell = r.reachedInbox && (r.notice === "none" || r.notice === "failed");
  const again = h.details.time !== r.forTime ? `Ask ${r.who} again for ${clock(h.details.time)}` : `Ask ${r.who} again`;
  if (ENDED.includes(r.state)) {
    if (canTell) out.push(a("tell", `Tell ${r.who}`, true));
    if (!self && r.state !== "revoked") out.push(a("ask", r.state === "outdated" ? again : "Ask someone", !canTell && r.state === "outdated"));
    return out;
  }
  if (r.state === "not_delivered") out.push(a("retry", "Try again", true));
  if ((r.state === "no_reply" || r.state === "declined") && last?.answer === "yes" && !last.counted) out.push(a("count_yes", `Accept ${r.who}'s yes`, true));
  if (r.state === "accepted" && !r.collection && now !== null && now >= r.forTime) {
    out.push(a("report_collected", "The pickup happened"), a("report_not_collected", "It didn't happen"));
  }
  if (r.state !== "accepted" && !noted) out.push(a("reassign", "Ask someone else", r.state === "declined" || (r.state === "no_reply" && out.length === 0)));
  if (OPEN.includes(r.state) || r.state === "accepted") out.push(a("cancel", "Cancel the request"));
  return out;
}

/** Where each action leads in the preview. null: the step stays and the screen says nothing was saved. */
export function nextHandoffStep(kind: HandoffActionKind, r: HandoffRequest | null): string | null {
  switch (kind) {
    case "ask":
    case "reassign":
    case "retry":
      return "deliveryUnknown";
    case "cancel":
      return "cancelled";
    case "count_yes":
      return "accepted";
    case "tell":
      return r?.state === "outdated" ? "timeChangedTold" : r?.state === "cancelled" ? "cancelledTold" : null;
    case "report_collected":
      return "reported";
    case "report_not_collected":
      return null;
  }
}

// ------------------------------------------------------------------------------------------------ Week and Activity
/** One line under today in Week. Built from the same status as Today, so the two always agree. */
export function handoffWeekLine(h: Handoff, zone: Zone): string | null {
  if (!h.request) return null;
  const st = handoffStatus(h, zone);
  const second = st.lines[0];
  return `${h.lead.title}: ${st.label}.${second ? ` ${second}` : ""}`;
}

export interface HandoffEntry {
  id: string;
  at: IsoInstant;
  summary: string;
  /** reply: from the signed-in recipient. note: the adult's own statement. */
  by: "you" | "reply" | "note" | "app";
}
export const ENTRY_BY = {
  you: () => "You",
  reply: (who: string) => `${who}, signed in`,
  note: () => "Your note",
  app: () => "App",
} as const;

/** The request's history for Activity and for Today's disclosure: one list, so they never disagree. */
export function handoffActivity(h: Handoff, zone: Zone): HandoffEntry[] {
  const r = h.request;
  if (!r) return [];
  const who = r.who;
  const by = replyByText(r.replyBy, zone);
  const out: HandoffEntry[] = [{ id: "approved", at: r.approvedAt, summary: `You approved a request to ${who} for ${clock(r.forTime)}`, by: "you" }];
  if (r.state === "not_delivered") out.push({ id: "failed", at: r.approvedAt, summary: `The request couldn't reach ${who}. Not tried again`, by: "app" });
  else if (r.state === "sending") out.push({ id: "sent", at: r.approvedAt, summary: `Sent. Whether it reached ${who} is unknown`, by: "app" });
  else if (r.reachedInbox) out.push({ id: "reached", at: r.approvedAt, summary: `The request reached ${who}'s inbox`, by: "app" });
  const closed = r.closedAt;
  const closing: HandoffEntry | null = !closed
    ? null
    : r.state === "no_reply"
      ? { id: "closed", at: closed, summary: `No reply by ${by}. The request closed; nobody else was asked`, by: "app" }
      : r.state === "outdated"
        ? { id: "closed", at: closed, summary: `A new notice changed the time. ${who}'s reply for ${clock(r.forTime)} no longer counts`, by: "app" }
        : r.state === "cancelled"
          ? { id: "closed", at: closed, summary: `You cancelled the request to ${who}`, by: "you" }
          : null;
  const replies = r.replies.map((x, i): HandoffEntry => ({
    id: `reply-${i}`,
    at: x.at,
    summary:
      x.answer === "unclear"
        ? `${who} replied, but not with a clear yes or no`
        : `${who} said ${x.answer}${x.counted ? "" : `, after ${by}. Not counted`}`,
    by: "reply",
  }));
  out.push(...replies);
  if (closing) out.push(closing);
  if (r.notice === "sent" && closed) out.push({ id: "told", at: closed, summary: `Your message telling ${who} was sent`, by: "you" });
  const note = h.lead.manualCheck;
  if (note && !note.stale) out.push({ id: "note", at: note.at, summary: `You noted that ${note.helperLabel ?? who} agreed. Not a reply from the app`, by: "note" });
  if (r.collection) out.push({ id: "collection", at: r.collection.at, summary: r.collection.status === "collected" ? "You reported that the pickup happened" : "You reported that the pickup didn't happen", by: "note" });
  // Newest first, like the rest of Activity. Steps at the same minute keep the order they happened in, reversed.
  return out.map((e, i) => ({ e, i })).sort((x, y) => (x.e.at < y.e.at ? 1 : x.e.at > y.e.at ? -1 : y.i - x.i)).map((x) => x.e);
}
