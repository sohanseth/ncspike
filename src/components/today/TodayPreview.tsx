/**
 * The Today preview shell (composition A): simulation banner, Today / Week / Activity, the decision card and its
 * sheets. Fixture data only. Buttons save nothing: they move between fixture states or say "Preview: nothing saved."
 */
import { useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowLeft, CalendarDays, History, Sun } from "lucide-react";
import { toast } from "sonner";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FIXTURE_05_CORRECTION, type Action, type ActivityEntry, type SourceRef, type TodayView } from "@/lib/today/contract-v1";
import {
  DEFAULT_STATE,
  EXTRA_KEYS,
  FIXTURE_KEYS,
  PREVIEW_STATES,
  STATE_LABELS,
  activityFor,
  cardCopy,
  dayLabel,
  nextState,
  noticeFor,
  sourceStatus,
  weekFor,
  when,
  type PreviewTab,
} from "@/lib/today/preview";
import { AgendaList, DecisionCard, NextUrgentRow, btnText, label } from "./DecisionCard";
import { CorrectionSheet, DraftSheet, SourceSheet } from "./TodaySheets";

const NOTHING_SAVED = "Preview: nothing saved.";
const BY = { you: "You", message: "Message", app: "App" } as const;
const TABS = [
  { tab: "today", name: "Today", Icon: Sun },
  { tab: "week", name: "Week", Icon: CalendarDays },
  { tab: "activity", name: "Activity", Icon: History },
] as const;

export function previewSearch(state: string, tab: PreviewTab): { state?: string; tab?: string } {
  return { ...(state === DEFAULT_STATE ? {} : { state }), ...(tab === "today" ? {} : { tab }) };
}

function ActivityList({ entries, view, onSource }: { entries: ActivityEntry[]; view: TodayView; onSource: (s: SourceRef) => void }) {
  const lead = view.lead;
  return (
    <ul className="divide-y divide-line">
      {entries.map((e) => (
        <li key={e.id} className="grid grid-cols-[4.75rem_minmax(0,1fr)] gap-2 py-3 text-base">
          <span className="font-semibold tabular-nums">{when(e.at, view)}</span>
          <span className="min-w-0">
            {e.summary}
            <span className="block text-sm text-ink-muted">
              {BY[e.by]}
              {lead && e.occurrenceId === lead.occurrenceId ? (
                <button type="button" className={`${btnText} ml-1`} onClick={() => onSource(lead.source)} aria-label={`Source for: ${e.summary}`}>
                  Source
                </button>
              ) : null}
            </span>
          </span>
        </li>
      ))}
    </ul>
  );
}

export function TodayPreview({
  stateKey,
  tab,
  onState,
  onReset,
}: {
  stateKey: string;
  tab: PreviewTab;
  onState: (state: string) => void;
  onReset: () => void;
}) {
  const view = PREVIEW_STATES[stateKey] ?? PREVIEW_STATES[DEFAULT_STATE]!;
  const [focusId, setFocusId] = useState<string | null>(null);
  const [source, setSource] = useState<SourceRef | null>(null);
  const [sheet, setSheet] = useState<"correction" | "draft" | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const moveFocus = useRef(false);

  useEffect(() => {
    setFocusId(null);
    setSource(null);
    setSheet(null);
  }, [stateKey]);
  useEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    heading.current?.focus();
  }, [stateKey, focusId]);

  const focused = view.alsoUrgent.find((o) => o.occurrenceId === focusId) ?? null;
  const lead = focused ?? view.lead;
  const others = lead && view.lead ? [view.lead, ...view.alsoUrgent].filter((o) => o !== lead) : [];
  const notice = lead ? null : noticeFor(view);
  const agendaLabel = lead ? "Today" : (notice?.agendaLabel ?? null);
  const history = activityFor(view);
  const week = weekFor(view);
  const copy = lead ? cardCopy(lead, view) : null;
  const announce = copy
    ? `${copy.headline}.${lead?.actions.some((a) => a.kind === "undo") ? " Undo available." : ""}`
    : (notice?.headline ?? "");

  function act(action: Action) {
    if (!lead) return;
    if (action.kind === "open_source") return setSource(lead.pending && action === lead.actions.find((a) => a.kind === "open_source") ? lead.source : lead.source);
    if (action.kind === "correct" && lead.occurrenceId === FIXTURE_05_CORRECTION.occurrenceId) return setSheet("correction");
    if (action.kind === "edit_draft" && lead.draft.text) return setSheet("draft");
    const next = nextState(action.kind, lead);
    if (!next) return void toast(NOTHING_SAVED);
    moveFocus.current = true;
    onState(next);
  }

  const agenda =
    agendaLabel && view.agenda.length > 0 ? (
      <section aria-labelledby="agenda-heading">
        <h2 id="agenda-heading" className={label}>
          {agendaLabel}
        </h2>
        <AgendaList rows={view.agenda} />
      </section>
    ) : null;

  const weekBlocks = (blocks: typeof week) => (
    <div className="space-y-3">
      {view.dayState === "disconnected" ? (
        <p className="text-base text-ink-muted">Nothing is connected, so there is no week to show.</p>
      ) : blocks.every((b) => b.kind === "empty") && blocks.length === week.length ? (
        <p className="text-base text-ink-muted">Nothing this week.</p>
      ) : (
        blocks.map((b) =>
          b.kind === "day" ? (
            <section key={b.date} aria-label={dayLabel(b.date)}>
              <h3 className="text-sm font-semibold">
                {dayLabel(b.date)}
                {b.date === view.today ? " · today" : ""}
                {view.dayState === "unknown" ? " · last known" : ""}
              </h3>
              <AgendaList rows={b.rows} />
              {b.offs.map((o) => (
                <p key={o.title} className="py-2 text-base">
                  {o.title}
                </p>
              ))}
            </section>
          ) : (
            <p key={b.from} className="text-sm text-ink-muted">
              {b.from === b.to ? dayLabel(b.from) : `${dayLabel(b.from)} to ${dayLabel(b.to)}`}: nothing
            </p>
          ),
        )
      )}
    </div>
  );

  const historyBlock =
    history.length > 0 ? (
      <details className="group rounded-2xl border border-line bg-canvas px-4">
        <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between text-base font-medium focus-visible:outline-hidden focus-visible:ring-3 focus-visible:ring-action">
          What happened today ({history.length})<span aria-hidden className="text-ink-muted group-open:rotate-90">›</span>
        </summary>
        <ActivityList entries={history} view={view} onSource={setSource} />
      </details>
    ) : null;

  return (
    <div className="min-h-dvh bg-canvas text-ink">
      <a href="#today-main" className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 focus:rounded-lg focus:bg-action focus:px-3 focus:py-2 focus:text-action-foreground">
        Skip to today
      </a>

      <nav
        aria-label="Sections"
        className="fixed inset-x-0 bottom-0 z-30 flex border-t border-line bg-canvas pb-[env(safe-area-inset-bottom)] md:inset-y-0 md:left-0 md:right-auto md:w-[72px] md:flex-col md:justify-start md:gap-2 md:border-r md:border-t-0 md:pt-16"
      >
        {TABS.map(({ tab: t, name, Icon }) => (
          <Link
            key={t}
            to="/preview/today"
            search={previewSearch(stateKey, t)}
            aria-current={tab === t ? "page" : undefined}
            className={`flex min-h-16 flex-1 flex-col items-center justify-center gap-1 text-xs font-medium focus-visible:outline-hidden focus-visible:ring-3 focus-visible:ring-inset focus-visible:ring-action md:flex-none ${tab === t ? "text-action" : "text-ink-muted hover:text-ink"}`}
          >
            <Icon className="size-5" aria-hidden />
            <span className={tab === t ? "underline decoration-2 underline-offset-4" : ""}>{name}</span>
          </Link>
        ))}
      </nav>

      <div className="md:pl-[72px]">
        <aside aria-label="Preview controls" className="border-b border-line bg-stale-surface">
          <div className="mx-auto flex max-w-[1200px] flex-wrap items-center gap-x-3 gap-y-1 px-3 py-1.5 text-sm min-[390px]:px-4 md:px-6 lg:px-8">
            <p className="font-medium text-stale">Simulation · made-up data</p>
            <div className="ml-auto flex min-w-0 flex-wrap items-center justify-end gap-1">
              <Select value={stateKey} onValueChange={onState}>
                <SelectTrigger aria-label="Preview scenario" className="h-11 w-[11.5rem] max-w-full border-line bg-canvas text-ink">
                  <SelectValue>{STATE_LABELS[stateKey] ?? stateKey}</SelectValue>
                </SelectTrigger>
                <SelectContent className="border-line bg-canvas text-ink">
                  <SelectGroup>
                    <SelectLabel>Fixture 05</SelectLabel>
                    {FIXTURE_KEYS.map((k) => (
                      <SelectItem key={k} value={k}>
                        {STATE_LABELS[k] ?? k}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                  <SelectGroup>
                    <SelectLabel>Requested, not in the fixture</SelectLabel>
                    {EXTRA_KEYS.map((k) => (
                      <SelectItem key={k} value={k}>
                        {STATE_LABELS[k] ?? k}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
              <button type="button" className={btnText} onClick={onReset}>
                Reset
              </button>
            </div>
          </div>
        </aside>

        <main id="today-main" className="mx-auto max-w-[640px] px-3 pb-28 min-[390px]:px-4 md:px-6 md:pb-12 lg:max-w-[1200px] lg:px-8">
          <header className="flex min-h-14 flex-wrap items-center justify-between gap-x-3 py-2">
            <p className="font-display text-lg font-semibold">{dayLabel(view.today)}</p>
            <p className="text-sm text-ink-muted">{sourceStatus(view)}</p>
          </header>
          <p className="sr-only" aria-live="polite">
            {tab === "today" ? announce : ""}
          </p>

          {tab === "today" ? (
            <div className="grid gap-4 lg:grid-cols-12 lg:gap-8">
              <div className="space-y-3 lg:col-span-7">
                {lead ? (
                  <DecisionCard
                    lead={lead}
                    zone={view}
                    headingRef={heading}
                    onAction={act}
                    back={
                      focused && view.lead ? (
                        <button
                          type="button"
                          className={`${btnText} -ml-2 mb-2 gap-1`}
                          onClick={() => {
                            moveFocus.current = true;
                            setFocusId(null);
                          }}
                        >
                          <ArrowLeft className="size-4" aria-hidden /> Back to {view.lead.title}
                        </button>
                      ) : null
                    }
                  />
                ) : notice ? (
                  <section
                    className={`rounded-2xl border p-4 min-[390px]:p-5 ${notice.tone === "stale" ? "border-line bg-stale-surface" : "border-line bg-canvas shadow-soft"}`}
                  >
                    <h1 className="font-display text-[22px] font-semibold leading-7 text-balance min-[390px]:text-[26px] min-[390px]:leading-8 lg:text-[32px] lg:leading-[38px]">
                      {notice.headline}
                    </h1>
                    <div className={`mt-2 space-y-1 text-base ${notice.tone === "stale" ? "text-stale" : "text-ink-muted"}`}>
                      {notice.lines.map((line) => (
                        <p key={line}>{line}</p>
                      ))}
                    </div>
                  </section>
                ) : null}
                {others.map((o) => (
                  <NextUrgentRow
                    key={o.occurrenceId}
                    item={o}
                    onOpen={() => {
                      moveFocus.current = true;
                      setFocusId(o === view.lead ? null : o.occurrenceId);
                    }}
                  />
                ))}
                <div className="lg:hidden">{agenda}</div>
                <div className="lg:hidden">{historyBlock}</div>
              </div>
              <div className="hidden space-y-6 lg:col-span-5 lg:block lg:self-start lg:sticky lg:top-6">
                {agenda}
                <section aria-labelledby="week-peek">
                  <h2 id="week-peek" className={`${label} mb-2`}>
                    Rest of the week
                  </h2>
                  {weekBlocks(week.filter((b) => !(b.kind === "day" && b.date === view.today)))}
                </section>
                {historyBlock}
              </div>
            </div>
          ) : tab === "week" ? (
            <section className="max-w-[640px]">
              <h1 className="mb-4 font-display text-[26px] font-semibold leading-8">Week</h1>
              {weekBlocks(week)}
            </section>
          ) : (
            <section className="max-w-[640px]">
              <h1 className="mb-2 font-display text-[26px] font-semibold leading-8">Activity</h1>
              {history.length > 0 ? (
                <ActivityList entries={history} view={view} onSource={setSource} />
              ) : (
                <p className="text-base text-ink-muted">Nothing has happened yet. Things you add or decide will appear here.</p>
              )}
            </section>
          )}
        </main>
      </div>

      <SourceSheet
        source={source}
        zone={view}
        why={lead ? `This message is why ${lead.title.replace(/^Your /, "your ")} appears today.` : "This message is shown because you added it."}
        onClose={() => setSource(null)}
      />
      <CorrectionSheet
        view={FIXTURE_05_CORRECTION}
        open={sheet === "correction"}
        onClose={() => setSheet(null)}
        onSave={() => {
          setSheet(null);
          toast(NOTHING_SAVED);
        }}
      />
      {lead ? <DraftSheet lead={lead} open={sheet === "draft"} onClose={() => setSheet(null)} onAction={act} /> : null}
    </div>
  );
}
