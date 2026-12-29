/**
 * What a recipient may receive. Built field by field from the approval, never by copying or
 * filtering a larger object, so nothing new can leak in when other records grow.
 */
import type { PickupRequest } from "./types";

export interface RequestPayload {
  kind: "pickup_request";
  /** Opaque. Lets the recipient's reply name this request and revision, and nothing else. */
  token: string;
  /** The requester's first name as shown in the household. */
  from: string;
  /** The approved text, exactly. */
  text: string;
  child: string;
  date: string;
  time: string;
  place: string;
  replyBy: string;
  replies: ["yes", "no"];
}

export interface NoticePayload {
  kind: "update";
  token: string;
  from: string;
  /** The approved notice text, exactly. */
  text: string;
}

export type Payload = RequestPayload | NoticePayload;

export const REQUEST_PAYLOAD_FIELDS = [
  "kind",
  "token",
  "from",
  "text",
  "child",
  "date",
  "time",
  "place",
  "replyBy",
  "replies",
] as const;

export const NOTICE_PAYLOAD_FIELDS = ["kind", "token", "from", "text"] as const;

export function requestPayload(r: PickupRequest, fromName: string): RequestPayload {
  return {
    kind: "pickup_request",
    token: r.replyToken,
    from: fromName,
    text: r.approval.text,
    child: r.approval.details.child,
    date: r.approval.details.date,
    time: r.approval.details.time,
    place: r.approval.details.place,
    replyBy: r.replyBy,
    replies: ["yes", "no"],
  };
}

export function noticePayload(r: PickupRequest, fromName: string, text: string): NoticePayload {
  return { kind: "update", token: r.replyToken, from: fromName, text };
}
