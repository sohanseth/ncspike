/**
 * The routine record and its controls: create, check before every run, pause, resume, revoke and delete.
 * Grants are read again at every run; nothing is cached between runs except the last brief's date.
 */
import type { Grant, Packet, Routine } from "./types";

export const DAY_MS = 864e5;

export function addDays(date: string, n: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
}

/** 0 Monday … 6 Sunday. */
export function weekdayOf(date: string): number {
  return (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7;
}

export type CreateRefusal = "household_source" | "unknown_source" | "no_sources";

/** A four-week routine. Household sources are refused outright, whoever owns them. */
export function createRoutine(
  packet: Packet,
  input: { id: string; owner: string; sources: string[]; startDate: string; createdAt: string },
): { ok: true; routine: Routine } | { ok: false; refusal: CreateRefusal } {
  if (!input.sources.length) return { ok: false, refusal: "no_sources" };
  for (const id of input.sources) {
    const src = packet.sources.find((s) => s.id === id);
    if (!src) return { ok: false, refusal: "unknown_source" };
    if (src.context !== "business") return { ok: false, refusal: "household_source" };
  }
  return {
    ok: true,
    routine: {
      id: input.id,
      owner: input.owner,
      purpose: "A short brief on weekday mornings from the work notes and calendar you chose",
      approvedSources: [...input.sources],
      trigger: {
        kind: "first_open_weekday",
        weekdays: [0, 1, 2, 3, 4],
        from: "06:00",
        until: "12:00",
      },
      network: "none",
      allowedOutput: {
        priorities: 3,
        evidence: "dated_items_from_approved_sources",
        uncertain: true,
        draftActions: "drafts_only_never_sent",
      },
      runtimeLimitMs: 2000,
      lookbackDays: 7,
      lookaheadDays: 3,
      createdAt: input.createdAt,
      expires: addDays(input.startDate, 27),
      reviewOn: addDays(input.startDate, 13),
      pausedAt: null,
      revokedAt: null,
    },
  };
}

export type SkipReason =
  | "revoked"
  | "paused"
  | "expired"
  | "not_a_weekday"
  | "outside_window"
  | "already_shown_today"
  | "no_sources_granted";

/**
 * Whether the brief may run now, and from which sources. Called at every open. A source counts only if the routine
 * approved it, it is business, and its grant is present and not revoked at this moment.
 */
export function checkRun(
  routine: Routine,
  grants: Grant[],
  packet: Packet,
  now: { date: string; time: string },
  lastShown: string | null,
): { ok: true; sources: string[] } | { ok: false; reason: SkipReason } {
  if (routine.revokedAt) return { ok: false, reason: "revoked" };
  if (routine.pausedAt) return { ok: false, reason: "paused" };
  if (now.date > routine.expires) return { ok: false, reason: "expired" };
  if (!routine.trigger.weekdays.includes(weekdayOf(now.date)))
    return { ok: false, reason: "not_a_weekday" };
  if (now.time < routine.trigger.from || now.time >= routine.trigger.until)
    return { ok: false, reason: "outside_window" };
  if (lastShown === now.date) return { ok: false, reason: "already_shown_today" };
  const sources = routine.approvedSources.filter((id) => {
    const src = packet.sources.find((s) => s.id === id);
    const grant = grants.find((g) => g.sourceId === id);
    return src?.context === "business" && !!grant && grant.revokedAt === null;
  });
  if (!sources.length) return { ok: false, reason: "no_sources_granted" };
  return { ok: true, sources };
}

export const pause = (r: Routine, at: string): Routine => ({ ...r, pausedAt: at });
export const resume = (r: Routine): Routine => ({ ...r, pausedAt: null });
export const revoke = (r: Routine, at: string): Routine => ({ ...r, revokedAt: at });
