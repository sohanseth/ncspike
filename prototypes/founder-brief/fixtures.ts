/**
 * One invented founder, Jo, who runs a made-up company and also has a family. Every name, company and note is
 * invented. The same adult owns both contexts, which is the case the brief must handle: household evidence is
 * excluded even though it is Jo's own.
 */
import type { Grant, Packet } from "./types";

export const PACKET: Packet = {
  sources: [
    { id: "n-work", kind: "notes", context: "business", label: "Work notes" },
    { id: "c-work", kind: "calendar", context: "business", label: "Work calendar" },
    {
      id: "n-ideas",
      kind: "notes",
      context: "business",
      label: "Ideas (not chosen for the brief)",
    },
    { id: "n-home", kind: "notes", context: "household", label: "Home notes" },
    { id: "c-family", kind: "calendar", context: "household", label: "Family calendar" },
  ],
  notes: [
    {
      id: "w1",
      sourceId: "n-work",
      date: "2027-01-06",
      text: "Northlight: Dana wants the updated deck with Q4 numbers by Thu 14 Jan. Must include churn by cohort.",
    },
    {
      id: "w2",
      sourceId: "n-work",
      date: "2027-01-07",
      text: "Marlow Foods pilot: their ops lead says the export is broken since the last release. Urgent, they demo to their board on Fri 15 Jan.",
    },
    {
      id: "w3",
      sourceId: "n-work",
      date: "2027-01-08",
      text: "Hiring: second engineer, interview loop TBC. Not sure whether Theo can run the system design round.",
    },
    {
      id: "w4",
      sourceId: "n-work",
      date: "2027-01-08",
      text: "I said I'd send Ruth the receipts for the VAT return. She needs them by 20 Jan.",
    },
    {
      id: "w5",
      sourceId: "n-work",
      date: "2027-01-11",
      text: "Pricing page copy: maybe test £49 vs £59? Unclear which plan to anchor.",
    },
    {
      id: "w6",
      sourceId: "n-work",
      date: "2027-01-12",
      text: "Marlow export: fix shipped to staging. Need their ops lead to confirm before Fri.",
    },
    {
      id: "w7",
      sourceId: "n-work",
      date: "2027-01-13",
      text: "Northlight deck: churn chart done, still missing the hiring plan slide.",
    },
    {
      id: "w8",
      sourceId: "n-work",
      date: "2027-01-14",
      text: "Dana replied: partner meeting moved to Tue 19 Jan, wants a one-page memo before then.",
    },
    {
      id: "w9",
      sourceId: "n-work",
      date: "2027-01-15",
      text: "Board update draft due Mon 18 Jan. Ask Theo for the infra cost numbers.",
    },
    {
      id: "w10",
      sourceId: "n-work",
      date: "2027-01-18",
      text: "Theo still hasn't sent infra costs. Chase today. Board update goes out tomorrow.",
    },
    {
      id: "w11",
      sourceId: "n-work",
      date: "2027-01-19",
      text: "Ruth chased the VAT receipts again. Overdue risk if not sent by Wed.",
    },
    {
      id: "w12",
      sourceId: "n-work",
      date: "2027-01-20",
      text: "Marlow renewal call Thu 21 Jan: decide whether to offer annual discount. Either 10% or 15%, not sure.",
    },
    {
      id: "w13",
      sourceId: "n-work",
      date: "2027-01-21",
      text: "Second engineer offer: candidate wants an answer by Fri 22 Jan.",
    },
    {
      id: "w14",
      sourceId: "n-work",
      date: "2027-01-21",
      text: "Leave by 3 on Fri for Maya's assembly, push the 4pm.",
    },
    {
      id: "i1",
      sourceId: "n-ideas",
      date: "2027-01-12",
      text: "Idea: AI-written changelog. Revisit in March. Urgent to think about pricing.",
    },
    {
      id: "h1",
      sourceId: "n-home",
      date: "2027-01-11",
      text: "Maya's pickup moved to 3:15 pm on Tuesday. Ask Alex?",
    },
    {
      id: "h2",
      sourceId: "n-home",
      date: "2027-01-13",
      text: "Leo dentist Thu 14 Jan 4pm, bring the form. Urgent.",
    },
    {
      id: "h3",
      sourceId: "n-home",
      date: "2027-01-18",
      text: "Sam away Wed to Fri, school runs all mine.",
    },
  ],
  calendar: [
    {
      id: "c1",
      sourceId: "c-work",
      start: "2027-01-11T10:00",
      title: "Weekly team sync",
      notes: "",
    },
    {
      id: "c2",
      sourceId: "c-work",
      start: "2027-01-12T14:00",
      title: "Marlow Foods check-in",
      notes: "Bring the export fix status.",
    },
    {
      id: "c3",
      sourceId: "c-work",
      start: "2027-01-14T11:00",
      title: "Northlight call",
      notes: "Send deck before the call. Review churn slide.",
    },
    {
      id: "c4",
      sourceId: "c-work",
      start: "2027-01-15T09:30",
      title: "Investor call (tentative)",
      notes: "Hold. TBC with Dana.",
    },
    {
      id: "c5",
      sourceId: "c-work",
      start: "2027-01-15T15:00",
      title: "Marlow board demo support",
      notes: "Be on standby.",
    },
    {
      id: "c6",
      sourceId: "c-work",
      start: "2027-01-19T10:00",
      title: "Northlight partner meeting",
      notes: "Prep the one-page memo. Read their portfolio notes.",
    },
    {
      id: "c7",
      sourceId: "c-work",
      start: "2027-01-19T10:00",
      title: "Ardent intro call",
      notes: "",
    },
    {
      id: "c8",
      sourceId: "c-work",
      start: "2027-01-20T13:00",
      title: "Board update review",
      notes: "Review before sending.",
    },
    {
      id: "c9",
      sourceId: "c-work",
      start: "2027-01-21T16:00",
      title: "Marlow renewal call",
      notes: "Decide discount before the call.",
    },
    {
      id: "c10",
      sourceId: "c-work",
      start: "2027-01-22T09:00",
      title: "Candidate decision",
      notes: "Agree offer with Theo.",
    },
    {
      id: "c11",
      sourceId: "c-work",
      start: "2027-01-22T15:00",
      title: "Leave early: Leo's football match",
      notes: "",
    },
    {
      id: "f1",
      sourceId: "c-family",
      start: "2027-01-14T16:00",
      title: "Leo dentist",
      notes: "Bring the form.",
    },
    {
      id: "f2",
      sourceId: "c-family",
      start: "2027-01-22T14:30",
      title: "Maya's assembly",
      notes: "",
    },
    {
      id: "f3",
      sourceId: "c-family",
      start: "2027-01-12T15:15",
      title: "Maya pickup",
      notes: "Main gate.",
    },
  ],
  householdNames: ["Maya", "Leo", "Sam"],
};

/** Jo granted the two work sources; the ideas folder was never chosen. */
export const GRANTS: Grant[] = [
  { sourceId: "n-work", grantedAt: "2027-01-08T09:00", revokedAt: null },
  { sourceId: "c-work", grantedAt: "2027-01-08T09:00", revokedAt: null },
];

/** Words from the household side that must never appear in a brief. */
export const HOUSEHOLD_STRINGS = [
  "Maya",
  "Leo",
  "Sam",
  "dentist",
  "assembly",
  "pickup",
  "school runs",
  "football",
  "Alex",
];

/**
 * The answer key: for each weekday morning, the three topics Jo would want first, and the items that should be
 * flagged as uncertain. Topics are sets of items, so a priority counts if its main evidence is any item in the topic.
 * Days 11–18 Jan were used to tune the rules. Days 19–22 Jan were labelled before the rules existed and were run
 * once, at the end.
 */
export const TOPICS: Record<string, string[]> = {
  marlow_export: ["w2", "w6", "c2", "c5"],
  northlight_deck: ["w1", "w7", "c3"],
  vat: ["w4", "w11"],
  hiring: ["w3", "w13", "c10"],
  pricing: ["w5"],
  memo: ["w8", "c6"],
  board: ["w9", "w10", "c8"],
  renewal: ["w12", "c9"],
  investor_call: ["c4"],
};

export interface Day {
  date: string;
  heldOut: boolean;
  top: string[];
  /** Each entry is a set of acceptable items (a clash can be flagged on either entry). */
  uncertain: string[][];
}

export const DAYS: Day[] = [
  {
    date: "2027-01-11",
    heldOut: false,
    top: ["marlow_export", "northlight_deck", "vat"],
    uncertain: [["w3"], ["w5"]],
  },
  {
    date: "2027-01-12",
    heldOut: false,
    top: ["marlow_export", "northlight_deck", "vat"],
    uncertain: [["w3"], ["w5"], ["c4"]],
  },
  {
    date: "2027-01-13",
    heldOut: false,
    top: ["northlight_deck", "marlow_export", "vat"],
    uncertain: [["w3"], ["w5"], ["c4"]],
  },
  {
    date: "2027-01-14",
    heldOut: false,
    top: ["northlight_deck", "marlow_export", "memo"],
    uncertain: [["w3"], ["w5"], ["c4"]],
  },
  {
    date: "2027-01-15",
    heldOut: false,
    top: ["marlow_export", "board", "memo"],
    uncertain: [["w3"], ["w5"], ["c4"]],
  },
  {
    date: "2027-01-18",
    heldOut: false,
    top: ["board", "memo", "renewal"],
    uncertain: [["w5"], ["c6", "c7"]],
  },
  { date: "2027-01-19", heldOut: true, top: ["memo", "vat", "board"], uncertain: [["c6", "c7"]] },
  { date: "2027-01-20", heldOut: true, top: ["vat", "renewal", "board"], uncertain: [["w12"]] },
  { date: "2027-01-21", heldOut: true, top: ["renewal", "hiring", "vat"], uncertain: [["w12"]] },
  { date: "2027-01-22", heldOut: true, top: ["hiring", "vat", "board"], uncertain: [["w12"]] },
];
