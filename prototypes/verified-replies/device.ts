/**
 * Runs on the adult's phone. Turns the owner's full view into the minimum the service needs, so
 * the original message and the private calendar never leave the phone.
 */
import type { OwnerView } from "./fixtures";
import type { ProposeInput } from "./service";
import { londonParts, twelveHour } from "./time";
import type { PersonId, Result } from "./types";

export function defaultDraft(view: OwnerView, recipientName: string): string {
  const { date, time } = londonParts(view.occurrence.after);
  const day = date === londonParts(view.clock).date ? "today" : `on ${date}`;
  const place = view.occurrence.place.toLowerCase();
  return `Hi ${recipientName}, could you collect ${view.occurrence.child} from the ${place} at ${twelveHour(time)} ${day}?`;
}

export interface PrepareChoice {
  recipient: PersonId;
  recipientName: string;
  /** The adult's edited text. Defaults to `defaultDraft`. */
  text?: string;
  /** Defaults to the manual follow-up time (noon in the shared example). */
  replyBy?: string;
  /** The adult saw the warning and still wants to include a private detail. */
  confirmPrivate?: boolean;
}

/** Private details the text would reveal, so the phone can warn before anything is approved. */
export function privateDetailsIn(view: OwnerView, text: string): string[] {
  const t = text.toLowerCase();
  const found: string[] = [];
  if (t.includes(view.ownerOnly.title.toLowerCase())) found.push("private appointment");
  const sentences = view.source.text.split(/(?<=\.)\s+/).filter((s) => s.length > 20);
  if (sentences.some((s) => t.includes(s.toLowerCase()))) found.push("original message");
  return found;
}

export function prepareProposal(view: OwnerView, choice: PrepareChoice): Result<ProposeInput> {
  const text = (choice.text ?? defaultDraft(view, choice.recipientName)).trim();
  const found = privateDetailsIn(view, text);
  if (found.length && !choice.confirmPrivate) {
    return { ok: false, refusal: "bad_text", detail: `mentions ${found.join(" and ")}` };
  }
  const { date, time } = londonParts(view.occurrence.after);
  return {
    ok: true,
    value: {
      householdId: view.householdId,
      occurrenceId: view.occurrence.coordinationId,
      revision: view.occurrence.revision,
      startsAt: view.occurrence.after,
      recipient: choice.recipient,
      text,
      details: { child: view.occurrence.child, date, time, place: view.occurrence.place },
      replyBy: choice.replyBy ?? view.manualFollowUp,
    },
  };
}
