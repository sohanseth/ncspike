/**
 * Founder brief: development prototype for assignment 16 (v1.1). Local only: nothing here is imported by the app,
 * touches a network or stores anything outside memory. See README.md in this folder and docs/37.
 */

export type Context = "business" | "household";

/** A source the person can approve: one notes folder or one calendar, in one context. */
export interface Source {
  id: string;
  kind: "notes" | "calendar";
  context: Context;
  label: string;
}

export interface Note {
  id: string;
  sourceId: string;
  /** Local date the note was written, YYYY-MM-DD. */
  date: string;
  text: string;
}

export interface CalendarEntry {
  id: string;
  sourceId: string;
  /** Local start, YYYY-MM-DDTHH:mm. */
  start: string;
  title: string;
  notes: string;
}

export interface Packet {
  sources: Source[];
  notes: Note[];
  calendar: CalendarEntry[];
  /** Names that mark household material: children, partner. Kept on the device; used only to exclude. */
  householdNames: string[];
}

/** One grant per approved source. Checked again at every run. */
export interface Grant {
  sourceId: string;
  grantedAt: string;
  revokedAt: string | null;
}

/** The routine record (Briefs/02): owner, purpose, sources, trigger, network, output, limits, expiry, controls. */
export interface Routine {
  id: string;
  owner: string;
  purpose: string;
  /** Business sources only. A household source is refused when the routine is created. */
  approvedSources: string[];
  trigger: {
    kind: "first_open_weekday";
    /** 0 Monday … 4 Friday. */
    weekdays: number[];
    /** Local times: the brief is offered on the first open inside this window, once a day. */
    from: string;
    until: string;
  };
  network: "none";
  allowedOutput: {
    priorities: 3;
    evidence: "dated_items_from_approved_sources";
    uncertain: true;
    draftActions: "drafts_only_never_sent";
  };
  runtimeLimitMs: number;
  /** How far back notes are read, and how far ahead the calendar. */
  lookbackDays: number;
  lookaheadDays: number;
  createdAt: string;
  /** Local date, YYYY-MM-DD: the routine stops by itself after this day. */
  expires: string;
  /** Local date: the person is asked whether to keep it. */
  reviewOn: string;
  pausedAt: string | null;
  revokedAt: string | null;
}

export interface Evidence {
  itemId: string;
  kind: "note" | "calendar";
  /** The item's own date: when the note was written, or when the meeting starts. */
  date: string;
  /** Up to 140 characters of the item, as written. */
  quote: string;
}

export interface Priority {
  title: string;
  why: string;
  evidence: Evidence[];
  score: number;
}

export interface Uncertain {
  itemId: string;
  date: string;
  question: string;
}

export interface DraftAction {
  /** Always true: drafts are never sent, scheduled or passed to another app by this routine. */
  draftOnly: true;
  text: string;
  forPriority: number;
}

export interface Brief {
  routineId: string;
  /** Local date of the brief. */
  date: string;
  priorities: Priority[];
  uncertain: Uncertain[];
  drafts: DraftAction[];
  /** What was left out and why, as counts only. */
  excluded: { household: number; mentionsFamily: number; notGranted: number; outOfWindow: number };
}

/** What a run leaves behind: counts and timings, never content. */
export interface RunRecord {
  routineId: string;
  at: string;
  outcome: "brief" | "skipped";
  reason: string | null;
  items: number;
  ms: number;
  withinLimit: boolean;
}
