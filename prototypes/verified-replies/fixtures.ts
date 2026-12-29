/**
 * Two made-up households. Every name, place and message is invented for development and tests.
 *
 * Household 1 is Briefs/05's shared example (notice 73, Maya, Alex, noon follow-up), plus a second
 * guardian and a backup. Household 2 is a neighbouring family where Alex is a guardian and Sam
 * helps out, so one person holds different roles in two households.
 *
 *            Household 1 (Maya)        Household 2 (Leo)
 *   Sam      guardian                  caregiver
 *   Jordan   guardian                  -
 *   Alex     caregiver                 guardian
 *   Priya    caregiver, backup         -
 *   Robin    -                         guardian
 */
import { londonParts, twelveHour } from "./time";
import type { Membership } from "./types";

export const H1 = "hh-1";
export const H2 = "hh-2";

export const SAM = "p-sam";
export const JORDAN = "p-jordan";
export const ALEX = "p-alex";
export const PRIYA = "p-priya";
export const ROBIN = "p-robin";

const m = (
  householdId: string,
  personId: string,
  displayName: string,
  role: Membership["role"],
  backup = false,
): Membership => ({ householdId, personId, displayName, role, backup, status: "active" });

export const MEMBERSHIPS: Membership[] = [
  m(H1, SAM, "Sam", "guardian"),
  m(H1, JORDAN, "Jordan", "guardian"),
  m(H1, ALEX, "Alex", "caregiver"),
  m(H1, PRIYA, "Priya", "caregiver", true),
  m(H2, ROBIN, "Robin", "guardian"),
  m(H2, ALEX, "Alex", "guardian"),
  m(H2, SAM, "Sam", "caregiver"),
];

/**
 * What the adult's own phone knows. Only `device.ts` reads this; the service never receives it.
 * `source` is the original message and `ownerOnly` is the adult's private calendar.
 */
export interface OwnerView {
  fixture: string;
  clock: string;
  householdId: string;
  source: { id: string; received: string; sender: string; text: string };
  occurrence: {
    /** The phone's own id. Can carry names ("maya-drama-…"), so it never leaves the phone. */
    id: string;
    /** A random id the phone made for sharing this occurrence. The only id the service sees. */
    coordinationId: string;
    revision: number;
    label: string;
    child: string;
    place: string;
    before: string;
    after: string;
  };
  ownerOnly: { title: string; busyFrom: string; busyUntil: string; checked: string };
  selectedContact: string;
  manualFollowUp: string;
}

/** Briefs/05, "school-change-private-owner", with an invented title for the private appointment. */
export const SAM_VIEW: OwnerView = {
  fixture: "school-change-private-owner",
  clock: "2027-01-12T08:20:00Z",
  householdId: H1,
  source: {
    id: "notice-73",
    received: "2027-01-12T08:12:00Z",
    sender: "Oakfield Primary",
    text: "Drama club is cancelled today. Please collect children at the main gate at 3:15 pm instead of 4:00 pm. Next week is unchanged.",
  },
  occurrence: {
    id: "maya-drama-2027-01-12",
    coordinationId: "occ-5f1c9e",
    revision: 2,
    label: "Drama club",
    child: "Maya",
    place: "Main gate",
    before: "2027-01-12T16:00:00Z",
    after: "2027-01-12T15:15:00Z",
  },
  ownerOnly: {
    title: "Consultant appointment, Elm Street Clinic",
    busyFrom: "2027-01-12T14:30:00Z",
    busyUntil: "2027-01-12T15:45:00Z",
    checked: "2027-01-12T08:19:00Z",
  },
  selectedContact: ALEX,
  manualFollowUp: "2027-01-12T12:00:00Z",
};

/** The same day in household 2: Robin asks Sam to collect Leo. */
export const ROBIN_VIEW: OwnerView = {
  fixture: "household-2-football",
  clock: "2027-01-12T08:30:00Z",
  householdId: H2,
  source: {
    id: "notice-12",
    received: "2027-01-12T08:25:00Z",
    sender: "Riverside Juniors",
    text: "Football training moves to 3:30 pm today because of the pitch inspection.",
  },
  occurrence: {
    id: "leo-football-2027-01-12",
    coordinationId: "occ-a24d07",
    revision: 1,
    label: "Football",
    child: "Leo",
    place: "Side gate",
    before: "2027-01-12T16:30:00Z",
    after: "2027-01-12T15:30:00Z",
  },
  ownerOnly: {
    title: "Interview at Northgate Bank",
    busyFrom: "2027-01-12T14:00:00Z",
    busyUntil: "2027-01-12T16:00:00Z",
    checked: "2027-01-12T08:29:00Z",
  },
  selectedContact: SAM,
  manualFollowUp: "2027-01-12T12:00:00Z",
};

/**
 * Every string from the owner side that must never reach a recipient or the service by default:
 * the original message and each of its sentences, who sent it, the phone's own occurrence id, the
 * event's own title, the old time, and the private appointment with its times in both forms.
 */
export function privateStrings(v: OwnerView): string[] {
  const clock = (iso: string) => {
    const t = londonParts(iso).time;
    return [iso, t, twelveHour(t)];
  };
  return [
    v.source.text,
    ...v.source.text.split(/(?<=\.)\s+/),
    v.source.id,
    v.source.sender,
    v.source.received,
    v.occurrence.id,
    v.occurrence.label,
    ...clock(v.occurrence.before),
    v.ownerOnly.title,
    ...clock(v.ownerOnly.busyFrom),
    ...clock(v.ownerOnly.busyUntil),
    v.ownerOnly.checked,
  ];
}
