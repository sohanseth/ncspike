/**
 * The decision card and the rows around it, for the Today preview. Reads the Today contract only: it shows the
 * actions the contract lists and nothing else, and it never composes a message or says anything was delivered.
 */
import type { ReactNode, Ref } from "react";
import { AlertTriangle, CalendarClock, Check, ChevronRight, CircleHelp } from "lucide-react";
import type { Action, AgendaRow as Row, OccurrenceView } from "@/lib/today/contract-v1";
import {
  FIELD_WORD,
  actionLabel,
  agendaText,
  busyLine,
  calendarScopeLine,
  calendarStaleLine,
  cardCopy,
  changeHeadline,
  clock,
  dayLabel,
  primaryAction,
  shownActions,
  when,
} from "@/lib/today/preview";

const focus =
  "focus-visible:outline-hidden focus-visible:ring-3 focus-visible:ring-action focus-visible:ring-offset-2 focus-visible:ring-offset-canvas";
export const btnPrimary = `inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-action px-4 py-2 text-center text-base font-semibold text-action-foreground transition-colors hover:bg-action/90 ${focus}`;
export const btnSecondary = `inline-flex min-h-12 w-full items-center justify-center rounded-xl border border-line bg-canvas px-4 py-2 text-center text-base font-medium text-ink transition-colors hover:bg-action-surface ${focus}`;
export const btnText = `inline-flex min-h-11 items-center rounded-lg px-2 text-sm font-semibold text-action underline-offset-4 hover:underline ${focus}`;
const btnDisabled = `inline-flex min-h-12 w-full cursor-not-allowed items-center justify-center rounded-xl border border-dashed border-line bg-stale-surface px-4 py-2 text-center text-base font-medium text-stale ${focus}`;
export const label = "font-mono text-[0.6875rem] uppercase tracking-wider text-ink-muted";
/** Headline sizes in rem, so they grow with the reader's text size. Long words break rather than push the page wide. */
export const headline =
  "font-display text-[1.375rem] font-semibold leading-[1.75rem] text-balance [overflow-wrap:anywhere] min-[390px]:text-[1.625rem] min-[390px]:leading-8";

type Zone = { timeZone: string; today: string };

export function UncertainChip({ field }: { field: keyof typeof FIELD_WORD }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-uncertain/40 bg-uncertain-surface px-2 py-0.5 text-xs font-semibold text-uncertain">
      <CircleHelp className="size-3.5" aria-hidden />
      {FIELD_WORD[field]} uncertain
    </span>
  );
}

export function PersonChip({ name }: { name: string }) {
  return (
    <span className="inline-flex min-w-0 items-center gap-2 text-sm font-medium [overflow-wrap:anywhere]">
      <span aria-hidden className="grid size-7 shrink-0 place-items-center rounded-full bg-action-surface font-display text-sm font-semibold text-action">
        {name.slice(0, 1)}
      </span>
      {name}
    </span>
  );
}

export function DecisionCard({
  lead,
  zone,
  headingRef,
  onAction,
  back,
}: {
  lead: OccurrenceView;
  zone: Zone;
  headingRef?: Ref<HTMLHeadingElement>;
  onAction: (action: Action) => void;
  back?: ReactNode;
}) {
  const copy = cardCopy(lead, zone);
  const primary = primaryAction(lead);
  const inlineKinds = ["open_source", "correct"];
  const actions = shownActions(lead);
  const inline = inlineKinds.flatMap((kind) => actions.filter((a) => a.kind === kind && a !== primary));
  const dismiss = actions.filter((a) => a.kind === "dismiss");
  const rest = actions.filter((a) => a !== primary && !inlineKinds.includes(a.kind) && a.kind !== "dismiss");
  const scope = calendarScopeLine(lead, zone);
  const busy = busyLine(lead);
  const staleCalendar = calendarStaleLine(lead, zone);
  const u = lead.uncertain;
  const whys = Object.values(u).map((x) => x.why);
  const time = lead.slot.time ? clock(lead.slot.time) : null;
  const showTime = time && (copy.kind !== "change" || u.time);
  const before = lead.change?.before?.time;
  const lastCorrection = lead.corrections[lead.corrections.length - 1];

  return (
    <section
      aria-labelledby="decision-heading"
      className={`rounded-2xl border bg-canvas p-4 shadow-soft min-[390px]:p-5 ${copy.confirmed ? "border-confirmed/40" : "border-line"}`}
    >
      {back}
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink-muted">
        {lead.personLabel ? <PersonChip name={lead.personLabel} /> : null}
        {u.person ? <UncertainChip field="person" /> : null}
        {lead.personLabel ? <span aria-hidden>·</span> : null}
        <span>{lead.slot.date === zone.today ? "Today" : dayLabel(lead.slot.date)}</span>
        {u.date ? <UncertainChip field="date" /> : null}
        {showTime ? (
          <>
            <span aria-hidden>·</span>
            <span>{time}</span>
          </>
        ) : null}
        {u.time ? <UncertainChip field="time" /> : null}
      </div>

      <h1
        id="decision-heading"
        ref={headingRef}
        tabIndex={-1}
        className={`mt-3 flex items-start gap-2 outline-hidden ${headline} lg:text-[2rem] lg:leading-[2.375rem]`}
      >
        {copy.confirmed ? <Check className="mt-1 size-6 shrink-0 text-confirmed" aria-hidden /> : null}
        <span className="min-w-0">{copy.headline}</span>
      </h1>
      {before && copy.kind !== "pending" ? (
        <p className="mt-1 text-base text-ink-muted">
          <span aria-hidden>was {clock(before)}</span>
          <span className="sr-only">previously {clock(before)}</span>
        </p>
      ) : null}
      {u.title ? <UncertainChip field="title" /> : null}

      <div className={`mt-3 space-y-1 text-base leading-6 ${copy.confirmed ? "text-confirmed" : ""}`}>
        {copy.lines.map((line) => (
          <p key={line}>{line}</p>
        ))}
        {whys.map((why) => (
          <p key={why} className="text-uncertain">
            {why}
          </p>
        ))}
      </div>

      {lead.draft.state === "prepared" && lead.draft.text ? (
        <blockquote className="mt-3 rounded-xl border border-line bg-action-surface px-3 py-2 text-base leading-6 [overflow-wrap:anywhere]">{lead.draft.text}</blockquote>
      ) : null}

      {lead.place ? (
        <p className="mt-3 flex flex-wrap items-center gap-2 text-sm text-ink-muted">
          <span className="min-w-0 [overflow-wrap:anywhere]">{lead.place}</span>
          {u.place ? <UncertainChip field="place" /> : null}
        </p>
      ) : null}

      <div className="mt-1 flex flex-wrap items-center gap-x-2 text-sm text-ink-muted">
        <span className="min-w-0 [overflow-wrap:anywhere]">{lead.source.label}</span>
        {lead.source.receivedAt ? (
          <>
            <span aria-hidden>·</span>
            <span>{when(lead.source.receivedAt, zone)}</span>
          </>
        ) : null}
        <span className="-ml-2 flex flex-wrap">
          {inline.map((a) => (
            <button key={a.kind} type="button" className={btnText} onClick={() => onAction(a)}>
              {actionLabel(a, lead)}
            </button>
          ))}
        </span>
      </div>

      {lastCorrection ? (
        <p className="mt-1 text-sm text-ink-muted">
          Changed by you at {when(lastCorrection.at, zone)}: {FIELD_WORD[lastCorrection.field]},{" "}
          {lastCorrection.scope === "occurrence" ? "only today" : "every week"}.
        </p>
      ) : null}

      {busy ? (
        <p
          className={`mt-3 flex items-start gap-2 rounded-xl px-3 py-2 text-sm font-medium ${busy.overlap ? "bg-uncertain-surface text-uncertain" : "bg-stale-surface text-stale"}`}
        >
          {busy.overlap ? <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden /> : <CalendarClock className="mt-0.5 size-4 shrink-0" aria-hidden />}
          <span>
            {busy.overlap ? <span className="sr-only">Overlap warning: </span> : null}
            {busy.text}
          </span>
        </p>
      ) : null}
      {staleCalendar ? (
        <p className="mt-3 flex items-start gap-2 rounded-xl bg-stale-surface px-3 py-2 text-sm text-stale">
          <CalendarClock className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>{staleCalendar}</span>
        </p>
      ) : null}

      {scope ? <p className="mt-2 text-sm text-ink-muted">{scope}</p> : null}

      {lead.reminders.length > 0 ? (
        <ul className="mt-3 space-y-1 text-sm text-ink-muted">
          {lead.reminders.map((r) => (
            <li key={`${r.kind}-${r.label}`}>
              {r.state === "scheduled" && r.at?.time
                ? `Reminder set for ${clock(r.at.time)}: ${r.label}`
                : r.state === "cancelled"
                  ? `Reminder cancelled: ${r.label}`
                  : `No reminder: ${r.label}`}
            </li>
          ))}
        </ul>
      ) : null}

      {primary || rest.length > 0 || dismiss.length > 0 ? (
        <div className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-2 sm:grid-cols-2">
          {primary ? (
            <button type="button" className={`${btnPrimary} sm:col-span-2`} onClick={() => onAction(primary)}>
              {actionLabel(primary, lead, true)}
            </button>
          ) : null}
          {rest.map((a) =>
            a.disabledReason ? (
              // Stays focusable so the reason can be reached by keyboard and screen reader; it does nothing when pressed.
              <button key={a.kind} type="button" aria-disabled="true" className={btnDisabled} aria-label={`${actionLabel(a, lead)} unavailable: ${a.disabledReason}`}>
                {a.disabledReason}
              </button>
            ) : (
              <button key={a.kind} type="button" className={btnSecondary} onClick={() => onAction(a)}>
                {actionLabel(a, lead)}
              </button>
            ),
          )}
          {dismiss.map((a) => (
            <button key={a.kind} type="button" className={`${btnText} justify-self-start`} onClick={() => onAction(a)}>
              {actionLabel(a, lead)}
            </button>
          ))}
        </div>
      ) : null}
    </section>
  );
}

export function NextUrgentRow({ item, onOpen }: { item: OccurrenceView; onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className={`grid min-h-14 w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-2xl border border-line bg-canvas px-4 py-2 text-left text-base shadow-soft hover:bg-action-surface ${focus}`}
    >
      <span className="min-w-0 [overflow-wrap:anywhere]">
        <span className="font-semibold">Also today: </span>
        {changeHeadline(item)}
      </span>
      <ChevronRight className="size-5 shrink-0 text-ink-muted" aria-hidden />
    </button>
  );
}

export function AgendaList({ rows }: { rows: Row[] }) {
  return (
    <ul className="divide-y divide-line">
      {rows.map((row) => {
        const time = row.slot.time ? clock(row.slot.time) : "All day";
        const text = agendaText(row).slice(time.length + 1);
        return (
          <li key={row.occurrenceId} className="flex flex-wrap gap-x-2 py-3 text-base">
            <span className="w-[4.75rem] shrink-0 font-semibold tabular-nums">{time}</span>
            <span className="min-w-0 flex-1 basis-40 [overflow-wrap:anywhere]">
              {text}
              {row.resolved ? (
                <span className="ml-2 inline-flex items-center gap-1 text-sm font-medium text-confirmed">
                  <Check className="size-4" aria-hidden /> decided by you
                </span>
              ) : null}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
