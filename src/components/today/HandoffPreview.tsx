/**
 * Preview-only screens for the v1.0 verified handoff (assignment 15): the status panel under the decision card, the
 * review before anything is sent, and what the recipient is given. Simulation: nothing is sent and nothing is saved.
 * Used only by /preview/today, behind its "Handoff" switch. /today does not import this file.
 */
import { useEffect, useId, useState, type ReactNode } from "react";
import { BadgeCheck, Clock, PencilLine, TriangleAlert, XCircle } from "lucide-react";
import {
  CHANNEL,
  ENTRY_BY,
  NEVER_SHARED,
  PEOPLE,
  REQUESTER,
  fallbackText,
  handoffActions,
  handoffActivity,
  handoffStatus,
  noticeText,
  recipientPayload,
  recipientStatus,
  replyByText,
  requestText,
  type Handoff,
  type HandoffAction,
  type HandoffEntry,
  type HandoffTone,
} from "@/lib/today/handoff-preview";
import { clock, dayLabel, when } from "@/lib/today/preview";
import { btnPrimary, btnSecondary, btnText, label } from "./DecisionCard";
import { SheetShell } from "./TodaySheets";

type Zone = { timeZone: string; today: string };
const quoteBox = "rounded-xl border border-line bg-action-surface px-3 py-3 text-base leading-6 [overflow-wrap:anywhere]";
const TONE: Record<HandoffTone, { box: string; icon: string; Icon: typeof Clock; word: string }> = {
  waiting: { box: "border-line bg-discovery-surface", icon: "text-discovery", Icon: Clock, word: "Waiting" },
  yes: { box: "border-confirmed/40 bg-confirmed-surface", icon: "text-confirmed", Icon: BadgeCheck, word: "Answered" },
  needs_you: { box: "border-uncertain/40 bg-uncertain-surface", icon: "text-uncertain", Icon: TriangleAlert, word: "Needs you" },
  ended: { box: "border-line bg-stale-surface", icon: "text-stale", Icon: XCircle, word: "Closed" },
};

export function HandoffEntries({ entries, who, zone }: { entries: HandoffEntry[]; who: string; zone: Zone }) {
  return (
    <ul className="divide-y divide-line">
      {entries.map((e) => (
        <li key={e.id} className="flex flex-wrap gap-x-2 py-3 text-base">
          <span className="w-[4.75rem] shrink-0 font-semibold tabular-nums">{when(e.at, zone)}</span>
          <span className="min-w-0 flex-1 basis-40 [overflow-wrap:anywhere]">
            {e.summary}
            <span className="block text-sm text-ink-muted">{ENTRY_BY[e.by](who)}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

export function HandoffPanel({
  handoff,
  zone,
  previous,
  onAction,
  onRecipientView,
  onTellPrevious,
}: {
  handoff: Handoff;
  zone: Zone;
  /** Someone asked earlier whose request was replaced, and who hasn't been told. */
  previous: string | null;
  onAction: (a: HandoffAction) => void;
  onRecipientView: () => void;
  onTellPrevious: () => void;
}) {
  const st = handoffStatus(handoff, zone);
  const actions = handoffActions(handoff);
  const entries = handoffActivity(handoff, zone);
  const r = handoff.request;
  const tone = TONE[st.tone];
  return (
    <section aria-labelledby="handoff-heading" className={`rounded-2xl border p-4 min-[390px]:p-5 [overflow-wrap:anywhere] ${r ? tone.box : "border-dashed border-line bg-canvas"}`}>
      <p className={label}>Handoff · v1.0 prototype · simulated, nothing is sent</p>
      <h2 id="handoff-heading" tabIndex={-1} className="mt-1 flex items-start gap-2 font-display text-lg font-semibold outline-hidden">
        {r ? <tone.Icon className={`mt-1 size-5 shrink-0 ${tone.icon}`} aria-hidden /> : null}
        <span className="min-w-0">
          {r ? <span className="sr-only">{tone.word}: </span> : null}
          {st.label}
        </span>
      </h2>
      <div className="mt-1 space-y-1 text-base text-ink">
        {st.lines.map((line) => (
          <p key={line}>{line}</p>
        ))}
      </div>
      {st.evidence.length > 0 ? (
        <ul aria-label="How I know" className="mt-3 space-y-1">
          {st.evidence.map((e) => (
            <li key={e.text} className="flex items-start gap-2 text-sm">
              {e.kind === "signed_in" ? <BadgeCheck className="mt-0.5 size-4 shrink-0 text-confirmed" aria-hidden /> : <PencilLine className="mt-0.5 size-4 shrink-0 text-stale" aria-hidden />}
              <span className="min-w-0">
                <span className="font-semibold">{e.kind === "signed_in" ? "Signed-in reply" : "Your own note"}: </span>
                {e.text}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      {previous ? (
        <p className="mt-3 flex flex-wrap items-center gap-x-1 text-sm">
          <span>Your earlier request to {previous} was replaced. {previous} hasn't been told.</span>
          <button type="button" className={`${btnText} -ml-2`} onClick={onTellPrevious}>
            Tell {previous}
          </button>
        </p>
      ) : null}
      {actions.length > 0 ? (
        <div className="mt-3 grid grid-cols-[minmax(0,1fr)] gap-2 sm:grid-cols-2">
          {actions.map((a) => (
            <button key={a.kind} type="button" className={a.primary ? btnPrimary : btnSecondary} onClick={() => onAction(a)}>
              {a.label}
            </button>
          ))}
        </div>
      ) : null}
      {r ? (
        <>
          {r.reachedInbox || r.state === "sending" ? (
            <button type="button" className={`${btnText} -ml-2 mt-1`} onClick={onRecipientView}>
              What {r.who} is given
            </button>
          ) : null}
          <details className="group mt-1 border-t border-line">
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between text-sm font-medium focus-visible:outline-hidden focus-visible:ring-3 focus-visible:ring-action">
              This request, step by step ({entries.length})<span aria-hidden className="text-ink-muted group-open:rotate-90">›</span>
            </summary>
            <HandoffEntries entries={entries} who={r.who} zone={zone} />
          </details>
        </>
      ) : null}
    </section>
  );
}

function Row({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-x-3 py-2 min-[390px]:grid-cols-[6.5rem_minmax(0,1fr)]">
      <dt className="text-sm text-ink-muted">{name}</dt>
      <dd className="text-base [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}

/** Before anything is sent: who gets it, which details, by which channel, the exact words and what happens at noon. */
export function AskSheet({
  open,
  mode,
  handoff,
  zone,
  fixedWho,
  exclude,
  onClose,
  onSend,
}: {
  open: boolean;
  /** ask: a new request. tell: the follow-up to someone whose request ended. */
  mode: "ask" | "tell";
  handoff: Handoff;
  zone: Zone;
  /** The recipient when there is nothing to choose: asking the same person again, or telling them. */
  fixedWho: string | null;
  /** Someone already asked, left out of the list when asking someone else. */
  exclude: string | null;
  onClose: () => void;
  onSend: (who: string) => void;
}) {
  const [picked, setPicked] = useState<string | null>(null);
  const [problem, setProblem] = useState(false);
  const group = useId();
  useEffect(() => {
    if (open) {
      setPicked(null);
      setProblem(false);
    }
  }, [open]);
  const d = handoff.details;
  const who = fixedWho ?? picked;
  const r = handoff.request;
  const text = !who ? null : mode === "tell" ? noticeText(who, r?.state === "outdated" && r.who === who, d) : requestText(who, d, zone);
  const replyBy = r?.replyBy ?? recipientPayload("", d, zone).replyBy;
  const choices = PEOPLE.filter((p) => p.name !== exclude);
  return (
    <SheetShell
      open={open}
      onClose={onClose}
      title={mode === "tell" ? `Tell ${fixedWho ?? ""}`.trim() : fixedWho ? `Ask ${fixedWho} again` : `Ask someone to collect ${d.child}`}
      description="Check this before it goes. Nothing is sent until you press Send. Simulation: nothing is sent at all."
    >
      {mode === "ask" && !fixedWho ? (
        <fieldset>
          <legend className="text-base font-semibold">Who do you want to ask?</legend>
          <p className="text-sm text-ink-muted">People you've added, in name order. I don't know who is able to help.</p>
          <div className="mt-2 divide-y divide-line rounded-xl border border-line">
            {choices.map((p) => (
              <label key={p.name} className="flex min-h-12 cursor-pointer items-center gap-3 px-3 py-2 has-focus-visible:ring-3 has-focus-visible:ring-action">
                <input
                  type="radio"
                  name={group}
                  value={p.name}
                  checked={picked === p.name}
                  onChange={() => {
                    setPicked(p.name);
                    setProblem(false);
                  }}
                  className="size-5 shrink-0 accent-action"
                />
                <span className="min-w-0">
                  <span className="block text-base font-medium">{p.name}</span>
                  <span className="block text-sm text-ink-muted">{p.role}</span>
                </span>
              </label>
            ))}
          </div>
          {problem ? (
            <p role="alert" className="mt-2 text-sm font-medium text-uncertain">
              Choose who to ask first.
            </p>
          ) : null}
        </fieldset>
      ) : null}

      <dl className="divide-y divide-line border-y border-line">
        <Row name="To">{who ?? "Not chosen yet"}</Row>
        <Row name="How">
          {CHANNEL.name}. {who ? CHANNEL.detail(who) : "Their own inbox in this app, signed in as themselves."}
          <span className="block text-sm text-stale">{CHANNEL.simulated}</span>
        </Row>
        {mode === "ask" ? (
          <>
            <Row name="Details">
              {d.child} · {dayLabel(d.date)} · {clock(d.time)} · {d.place}
            </Row>
            <Row name="From">{REQUESTER}, your first name</Row>
            <Row name="Reply by">{replyByText(replyBy, zone)}, with Yes or No</Row>
          </>
        ) : (
          <Row name="Details">None. Only the words below.</Row>
        )}
      </dl>

      <div>
        <h3 className="text-sm font-semibold">The exact message</h3>
        {text ? <blockquote className={`${quoteBox} mt-1`}>{text}</blockquote> : <p className="mt-1 text-base text-ink-muted">Choose who to ask and the message appears here.</p>}
        <p className="mt-1 text-sm text-ink-muted">Built only from the details above. It can't be reworded here.</p>
      </div>

      <div>
        <h3 className="text-sm font-semibold">Never included</h3>
        <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm text-ink-muted">
          {NEVER_SHARED.map((x) => (
            <li key={x}>{x}</li>
          ))}
          {mode === "tell" ? <li>why the plan changed, or the new time</li> : null}
        </ul>
      </div>

      {mode === "ask" ? (
        <div className="rounded-xl bg-stale-surface px-3 py-3">
          <h3 className="text-sm font-semibold">If there's no yes by {replyByText(replyBy, zone)}</h3>
          <div className="mt-1 space-y-1 text-sm text-stale">
            {fallbackText(who ?? "They", d, replyBy, zone).map((line) => (
              <p key={line}>{line}</p>
            ))}
          </div>
        </div>
      ) : null}

      <div className="grid gap-2">
        <button
          type="button"
          className={btnPrimary}
          onClick={() => {
            if (!who) return setProblem(true);
            onSend(who);
          }}
        >
          {who ? `Send to ${who}` : "Send"}
        </button>
        <button type="button" className={btnSecondary} onClick={onClose}>
          Don't send
        </button>
      </div>
    </SheetShell>
  );
}

/** The recipient's side: only the approved summary. The source stays with the parent. */
export function RecipientSheet({ open, handoff, zone, onClose }: { open: boolean; handoff: Handoff; zone: Zone; onClose: () => void }) {
  const r = handoff.request;
  if (!r) return null;
  const withdrawn = r.state === "cancelled" || r.state === "replaced" || r.state === "outdated";
  const p = recipientPayload(r.who, { ...handoff.details, time: r.forTime }, zone, r.replyBy);
  const status = recipientStatus(r, zone);
  return (
    <SheetShell open={open} onClose={onClose} title={`What ${r.who} is given`} description={`A picture of ${r.who}'s inbox. Simulation: no inbox exists yet.`}>
      <div className="rounded-2xl border border-line p-4">
        <p className={label}>{r.who}'s inbox</p>
        {status ? <p className="mt-1 text-base font-semibold">{status}</p> : null}
        {withdrawn ? (
          <p className="mt-2 text-sm text-ink-muted">The details are removed from {r.who}'s inbox once a request ends. {r.notice === "sent" ? "Your follow-up message is shown instead:" : ""}</p>
        ) : (
          <>
            <blockquote className={`${quoteBox} mt-2`}>{p.text}</blockquote>
            <dl className="mt-2 divide-y divide-line">
              <Row name="From">{p.from}</Row>
              <Row name="For">{p.child}</Row>
              <Row name="When">
                {dayLabel(p.date)}, {clock(p.time)}
              </Row>
              <Row name="Where">{p.place}</Row>
              <Row name="Reply by">{replyByText(p.replyBy, zone)}</Row>
              <Row name="Can answer">Yes or No</Row>
            </dl>
          </>
        )}
        {withdrawn && r.notice === "sent" ? <blockquote className={`${quoteBox} mt-2`}>{noticeText(r.who, r.state === "outdated", handoff.details)}</blockquote> : null}
      </div>
      <div>
        <h3 className="text-sm font-semibold">{r.who} never gets</h3>
        <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm text-ink-muted">
          {NEVER_SHARED.map((x) => (
            <li key={x}>{x}</li>
          ))}
        </ul>
        <p className="mt-2 text-sm text-ink-muted">The message this rests on stays with you, under Source on the card.</p>
      </div>
      <button type="button" className={btnSecondary} onClick={onClose}>
        Close
      </button>
    </SheetShell>
  );
}
