/**
 * The Today preview shell (composition A): simulation banner, Today / Week / Activity, the decision card and its
 * sheets. Fixture data only. Buttons save nothing: they move between fixture states or say "Preview: nothing saved."
 */
import { useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowLeft, CalendarDays, Check, CircleHelp, FileX, History, Info, SearchX, Sun, Unplug, WifiOff } from "lucide-react";
import { toast } from "sonner";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FIXTURE_05, FIXTURE_05_CORRECTION, type Action, type ActivityEntry, type DayState, type SourceRef, type TodayView } from "@/lib/today/contract-v1";
import {
  DEFAULT_STATE,
  FIXTURE_KEYS,
  OFFLINE_REFERENCE,
  PREVIEW_ONLY_KEYS,
  PREVIEW_STATES,
  READ_NOTES,
  STATE_LABELS,
  activityFor,
  activityTabFor,
  cardCopy,
  clock,
  deadlineReminderText,
  dueText,
  dayLabel,
  nextState,
  noticeFor,
  overlayOf,
  sourceStatus,
  weekFor,
  when,
  type PreviewTab,
} from "@/lib/today/preview";
import { AgendaList, DecisionCard, NextUrgentRow, PersonChip, UncertainChip, btnPrimary, btnSecondary, btnText, headline, label } from "./DecisionCard";
import { DEFAULT_RECIPIENT, HANDOFF_KEYS, HANDOFF_STEPS, handoffActivity, handoffFor, handoffStatus, handoffWeekLine, nextHandoffStep, type HandoffAction } from "@/lib/today/handoff-preview";
import { AskSheet, HandoffEntries, HandoffPanel, RecipientSheet } from "./HandoffPreview";
import { AddMessageSheet, CorrectionSheet, DraftSheet, ManualAlternative, SourceSheet, SourcesSheet } from "./TodaySheets";

const NOTHING_SAVED = "Preview: nothing saved.";
const EXAMPLE = { text: FIXTURE_05.urgent.lead?.source.quote ?? "", from: FIXTURE_05.urgent.lead?.source.label ?? "" };
/** Each day state has its own icon and words, so they are never told apart by colour alone. */
const STATE_ICON: Record<DayState, typeof Check> = {
  decision: Sun,
  quiet: Check,
  manual: Info,
  nothing_on: Check,
  unknown: CircleHelp,
  disconnected: Unplug,
  loading: Info,
  error: CircleHelp,
};
const panelBox = "rounded-2xl border border-line p-4 min-[390px]:p-5";
const BY = { you: "You", message: "Message", app: "App" } as const;
const TABS = [
  { tab: "today", name: "Today", Icon: Sun },
  { tab: "week", name: "Week", Icon: CalendarDays },
  { tab: "activity", name: "Activity", Icon: History },
] as const;

export function previewSearch(state: string, tab: PreviewTab, handoff: string | null = null): { state?: string; tab?: string; handoff?: string } {
  return { ...(state === DEFAULT_STATE ? {} : { state }), ...(tab === "today" ? {} : { tab }), ...(handoff ? { handoff } : {}) };
}

function ActivityList({ entries, view, onSource }: { entries: ActivityEntry[]; view: TodayView; onSource: (s: SourceRef) => void }) {
  const lead = view.lead;
  return (
    <ul className="divide-y divide-line">
      {entries.map((e) => (
        <li key={e.id} className="flex flex-wrap gap-x-2 py-3 text-base">
          <span className="w-[4.75rem] shrink-0 font-semibold tabular-nums">{when(e.at, view)}</span>
          <span className="min-w-0 flex-1 basis-40 [overflow-wrap:anywhere]">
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
  handoffKey = null,
  onState,
  onHandoff,
  onReset,
}: {
  stateKey: string;
  tab: PreviewTab;
  /** The v1.0 handoff prototype: null is off, otherwise the step being shown. Preview only. */
  handoffKey?: string | null;
  /** Switches the prototype or moves it to a step. With `view`, the made-up day changes to the one that step is drawn on. */
  onHandoff?: (key: string | null, view?: string) => void;
  onState: (state: string) => void;
  onReset: () => void;
}) {
  const view = PREVIEW_STATES[stateKey] ?? PREVIEW_STATES[DEFAULT_STATE]!;
  const [focusId, setFocusId] = useState<string | null>(null);
  const [source, setSource] = useState<SourceRef | null>(null);
  const [sheet, setSheet] = useState<"correction" | "draft" | "add" | "sources" | null>(null);
  const [handled, setHandled] = useState<string[]>([]);
  const [said, setSaid] = useState("");
  const overlay = overlayOf(stateKey);
  const heading = useRef<HTMLHeadingElement>(null);
  const moveFocus = useRef(false);
  const [who, setWho] = useState<string>(DEFAULT_RECIPIENT);
  const [previous, setPrevious] = useState<string | null>(null);
  const [ask, setAsk] = useState<{ mode: "ask" | "tell"; fixedWho: string | null; exclude: string | null; previous?: boolean } | null>(null);
  const [recipientOpen, setRecipientOpen] = useState(false);
  const focusHandoff = useRef(false);

  useEffect(() => {
    setFocusId(null);
    setSource(null);
    setSheet(null);
    setHandled([]);
    setSaid("");
  }, [stateKey]);
  useEffect(() => {
    setAsk(null);
    setRecipientOpen(false);
    if (handoffKey === null || handoffKey === "ready") {
      setWho(DEFAULT_RECIPIENT);
      setPrevious(null);
    }
    if (focusHandoff.current) {
      // The button that was pressed may be gone: put focus on the request's new status.
      focusHandoff.current = false;
      document.getElementById("handoff-heading")?.focus();
    }
  }, [handoffKey]);
  useEffect(() => {
    // After a row is added or skipped its buttons are gone: put focus on the list's heading, or the page if it emptied.
    if (handled.length > 0) (document.getElementById("review-heading") ?? document.getElementById("today-main"))?.focus();
  }, [handled]);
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
  const activity = activityTabFor(view);
  const readNote = overlay === "unreadable" || overlay === "nothingFound" || overlay === "modelUnavailable" ? READ_NOTES[overlay] : null;
  const review = view.review.filter((r) => !handled.includes(r.proposalId));
  const canCorrect = !!lead && lead.occurrenceId === FIXTURE_05_CORRECTION.occurrenceId && lead.actions.some((a) => a.kind === "correct" && !a.disabledReason);
  const NoticeIcon = STATE_ICON[view.dayState];
  const week = weekFor(view);
  const copy = lead ? cardCopy(lead, view) : null;
  const announce =
    overlay === "offline"
      ? OFFLINE_REFERENCE.headline
      : overlay === "firstUse"
        ? "Start with one message."
        : `${readNote ? `${readNote.headline}. ` : ""}${
            copy ? `${copy.headline}.${lead?.actions.some((a) => a.kind === "undo") ? " Undo available." : ""}` : (notice?.headline ?? "")
          }${others.length > 0 ? ` ${others.length} more ${others.length === 1 ? "thing needs" : "things need"} you today.` : ""}`;

  const handoff = overlay === null && !focused ? handoffFor(view, handoffKey, who) : null;
  const handoffLine = handoff ? handoffWeekLine(handoff, view) : null;
  const handoffEntries = handoff ? handoffActivity(handoff, view) : [];
  const goHandoff = (next: string | null) => {
    if (!next) return void toast(NOTHING_SAVED);
    focusHandoff.current = true;
    if (next === handoffKey) document.getElementById("handoff-heading")?.focus();
    onHandoff?.(next);
  };
  function handoffAct(a: HandoffAction) {
    const r = handoff?.request ?? null;
    if (a.kind === "ask") return setAsk({ mode: "ask", fixedWho: r?.state === "outdated" ? r.who : null, exclude: null });
    if (a.kind === "reassign") return setAsk({ mode: "ask", fixedWho: null, exclude: r?.who ?? null });
    if (a.kind === "tell") return setAsk({ mode: "tell", fixedWho: r?.who ?? null, exclude: null });
    goHandoff(nextHandoffStep(a.kind, r));
  }
  function sendHandoff(to: string) {
    const r = handoff?.request ?? null;
    const sheet = ask;
    setAsk(null);
    if (!sheet) return;
    if (sheet.previous) {
      setPrevious(null);
      return void toast(`Simulation: ${to} would get your message. Nothing was sent.`);
    }
    if (sheet.mode === "tell") return goHandoff(nextHandoffStep("tell", r));
    if (sheet.exclude && r?.reachedInbox) setPrevious(sheet.exclude);
    setWho(to);
    toast(`Simulation: nothing was sent to ${to}.`);
    goHandoff(nextHandoffStep("ask", r));
  }

  function act(action: Action) {
    if (!lead) return;
    if (action.kind === "open_source") return setSource(lead.pending ? lead.pending.source : lead.source);
    if (action.kind === "correct" && lead.occurrenceId === FIXTURE_05_CORRECTION.occurrenceId) return setSheet("correction");
    // Share… opens the message preview first; "Open the share sheet" inside it carries on from there.
    if (action.kind === "share_draft" && lead.draft.text && sheet !== "draft") return setSheet("draft");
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
        <p className="text-base text-ink-muted">{view.sources.length === 0 ? "No messages added yet, so there is nothing to show for this week." : "Nothing is connected, so there is no week to show."}</p>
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
              {b.date === view.today && handoffLine ? <p className="py-2 text-sm text-ink-muted [overflow-wrap:anywhere]">{handoffLine} <span className="text-stale">Simulated.</span></p> : null}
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
            search={previewSearch(stateKey, t, handoffKey)}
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
                    <SelectLabel>Preview only, not in the contract</SelectLabel>
                    {PREVIEW_ONLY_KEYS.map((k) => (
                      <SelectItem key={k} value={k}>
                        {STATE_LABELS[k] ?? k}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
              {onHandoff ? (
                <label className="flex min-h-11 items-center gap-2 px-1 text-sm text-stale">
                  <input
                    type="checkbox"
                    role="switch"
                    checked={handoffKey !== null}
                    onChange={(e) => onHandoff(e.target.checked ? "ready" : null, e.target.checked ? HANDOFF_STEPS["ready"]?.view : undefined)}
                    aria-label="Handoff prototype, version 1.0"
                    className="size-5 shrink-0 accent-action focus-visible:outline-hidden focus-visible:ring-3 focus-visible:ring-action"
                  />
                  Handoff v1.0
                </label>
              ) : null}
              {onHandoff && handoffKey !== null ? (
                <Select value={handoffKey} onValueChange={(k) => onHandoff(k, HANDOFF_STEPS[k]?.view)}>
                  <SelectTrigger aria-label="Handoff step" className="h-11 w-[13.5rem] max-w-full border-line bg-canvas text-ink">
                    <SelectValue>{HANDOFF_STEPS[handoffKey]?.label ?? handoffKey}</SelectValue>
                  </SelectTrigger>
                  <SelectContent className="border-line bg-canvas text-ink">
                    <SelectGroup>
                      <SelectLabel>Made-up replies, not in the contract</SelectLabel>
                      {HANDOFF_KEYS.map((k) => (
                        <SelectItem key={k} value={k}>
                          {HANDOFF_STEPS[k]?.label ?? k}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              ) : null}
              <button type="button" className={btnText} onClick={onReset}>
                Reset
              </button>
            </div>
            {handoffKey !== null && !handoff ? <p className="w-full text-sm text-stale">Handoff is on, but this day has no changed pickup to ask anyone about, so it adds nothing.</p> : null}
          </div>
        </aside>

        <main id="today-main" tabIndex={-1} className="mx-auto max-w-[640px] px-3 pb-28 min-[390px]:px-4 md:px-6 md:pb-12 lg:max-w-[1200px] lg:px-8">
          <header className="flex min-h-14 flex-wrap items-center justify-between gap-x-3 py-2">
            <p className="font-display text-lg font-semibold">{dayLabel(view.today)}</p>
            {overlay === "offline" || overlay === "firstUse" ? null : (
              <button type="button" className="-mr-2 inline-flex min-h-11 items-center rounded-lg px-2 text-left text-sm text-ink-muted underline decoration-line underline-offset-4 hover:text-ink focus-visible:outline-hidden focus-visible:ring-3 focus-visible:ring-action" onClick={() => setSheet("sources")} aria-label={`Sources: ${sourceStatus(view)}`}>
                {sourceStatus(view)}
              </button>
            )}
          </header>
          <p className="sr-only" aria-live="polite">
            {tab === "today" ? announce : ""}
          </p>
          <p className="sr-only" role="status">
            {said}
          </p>
          <p className="sr-only" aria-live="polite">
            {tab === "today" && handoff?.request ? `Handoff: ${handoffStatus(handoff, view).label}.` : ""}
          </p>

          {overlay === "offline" ? (
            <section aria-labelledby="offline-heading" className="mx-auto max-w-[640px]">
              <p className={`${label} mb-2`}>Reference only: the iPhone app's own screen, shown before the page can load</p>
              <div className={`${panelBox} bg-stale-surface text-center [overflow-wrap:anywhere]`}>
                <WifiOff className="mx-auto size-8 text-stale" aria-hidden />
                <h1 id="offline-heading" ref={heading} tabIndex={-1} className={`mt-3 outline-hidden ${headline}`}>
                  {OFFLINE_REFERENCE.headline}
                </h1>
                <p className="mt-2 text-base text-stale">{OFFLINE_REFERENCE.body}</p>
                <button type="button" className={`${btnSecondary} mt-4`} onClick={() => toast("Preview: still offline here. Reset to leave this screen.")}>
                  {OFFLINE_REFERENCE.action}
                </button>
              </div>
              <p className="mt-3 text-sm text-ink-muted">This is different from a quiet day or a source that has gone quiet: here nothing can be shown at all, and nothing is claimed.</p>
            </section>
          ) : tab === "today" && overlay === "firstUse" ? (
            <section aria-labelledby="first-heading" className="max-w-[640px] space-y-4">
              <div>
                <h1 id="first-heading" ref={heading} tabIndex={-1} className={`outline-hidden ${headline}`}>
                  See what one message changes today
                </h1>
                <p className="mt-2 text-base text-ink-muted">Give me a message from school or a club and I'll show the new time, the reason and what you can do. No account or connection is needed.</p>
              </div>
              <ul className="space-y-3">
                <li className={`${panelBox} bg-canvas shadow-soft`}>
                  <h2 className="text-base font-semibold">Try a made-up example</h2>
                  <p className="mt-1 text-sm text-ink-muted">A school cancels drama club, so pickup moves earlier. Nothing real is used.</p>
                  <button
                    type="button"
                    className={`${btnPrimary} mt-3`}
                    onClick={() => {
                      moveFocus.current = true;
                      onState(DEFAULT_STATE);
                    }}
                  >
                    Show the example
                  </button>
                </li>
                <li className={`${panelBox} bg-canvas shadow-soft`}>
                  <h2 className="text-base font-semibold">Paste a message</h2>
                  <p className="mt-1 text-sm text-ink-muted">Copy the text, then paste it here. I read only what you paste.</p>
                  <button type="button" className={`${btnSecondary} mt-3`} onClick={() => setSheet("add")}>
                    Paste a message
                  </button>
                </li>
                <li className={`${panelBox} bg-stale-surface`}>
                  <h2 className="text-base font-semibold">Share from another app</h2>
                  <p className="mt-1 text-sm text-stale">On your iPhone: select the text in Messages or Mail, tap Share, then choose NeuralConnexions. Only that text is passed across.</p>
                </li>
              </ul>
              <p className="text-sm text-ink-muted">Prefer to type it? <ManualAlternative className={btnText} /></p>
            </section>
          ) : tab === "today" ? (
            <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-12 lg:gap-8">
              <div className="min-w-0 space-y-3 lg:col-span-7">
                {readNote ? (
                  <section aria-labelledby="read-note" className={`${panelBox} border-dashed bg-stale-surface`}>
                    <h2 id="read-note" className="flex items-start gap-2 text-base font-semibold">
                      {overlay === "unreadable" ? <FileX className="mt-0.5 size-5 shrink-0" aria-hidden /> : overlay === "nothingFound" ? <SearchX className="mt-0.5 size-5 shrink-0" aria-hidden /> : <Info className="mt-0.5 size-5 shrink-0" aria-hidden />}
                      <span className="min-w-0">{readNote.headline}</span>
                    </h2>
                    <div className="mt-1 space-y-1 text-sm text-stale">
                      {readNote.lines.map((line) => (
                        <p key={line}>{line}</p>
                      ))}
                    </div>
                    {readNote.blocking ? (
                      <div className="mt-3 grid grid-cols-[minmax(0,1fr)] gap-2 sm:grid-cols-2">
                        <button type="button" className={btnPrimary} onClick={() => setSheet("add")}>
                          {overlay === "unreadable" ? "Paste the text instead" : "Add another message"}
                        </button>
                        <ManualAlternative />
                      </div>
                    ) : lead ? (
                      <button type="button" className={`${btnText} -ml-2 mt-1`} onClick={() => setSource(lead.source)}>
                        Compare with the message
                      </button>
                    ) : null}
                  </section>
                ) : null}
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
                    <h1 ref={heading} tabIndex={-1} className={`flex items-start gap-2 outline-hidden ${headline} lg:text-[2rem] lg:leading-[2.375rem]`}>
                      <NoticeIcon className={`mt-1 size-6 shrink-0 ${view.dayState === "quiet" ? "text-confirmed" : notice.tone === "stale" ? "text-stale" : "text-ink-muted"}`} aria-hidden />
                      <span className="min-w-0">{notice.headline}</span>
                    </h1>
                    <div className={`mt-2 space-y-1 text-base ${notice.tone === "stale" ? "text-stale" : "text-ink-muted"}`}>
                      {notice.lines.map((line) => (
                        <p key={line}>{line}</p>
                      ))}
                    </div>
                  </section>
                ) : null}
                {handoff ? (
                  <HandoffPanel
                    handoff={handoff}
                    zone={view}
                    previous={previous}
                    onAction={handoffAct}
                    onRecipientView={() => setRecipientOpen(true)}
                    onTellPrevious={() => setAsk({ mode: "tell", fixedWho: previous, exclude: null, previous: true })}
                  />
                ) : null}
                {others.length > 0 ? (
                  <section aria-label={`Also needs you today (${others.length})`} className="space-y-3">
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
                  </section>
                ) : null}
                {view.pageActions.length > 0 ? (
                  <div className="grid grid-cols-[minmax(0,1fr)] gap-2 sm:grid-cols-2">
                    {view.pageActions.includes("add_message") && !readNote?.blocking ? (
                      <button type="button" className={lead ? btnSecondary : btnPrimary} onClick={() => setSheet("add")}>
                        Add a message
                      </button>
                    ) : null}
                    {view.pageActions.includes("open_connections") ? (
                      <button type="button" className={btnSecondary} onClick={() => setSheet("sources")}>
                        Check your sources
                      </button>
                    ) : null}
                  </div>
                ) : null}
                {review.length > 0 ? (
                  <section aria-labelledby="review-heading">
                    <h2 id="review-heading" tabIndex={-1} className={`${label} outline-hidden`}>
                      To check ({review.length})
                    </h2>
                    <ul className="divide-y divide-line">
                      {review.map((r) => {
                        const done = (word: string) => {
                          setHandled((prev) => [...prev, r.proposalId]);
                          setSaid(`${word} ${r.title}. ${NOTHING_SAVED}`);
                          toast(`${word}. ${NOTHING_SAVED}`);
                        };
                        return (
                          <li key={r.proposalId} className="py-3 text-base [overflow-wrap:anywhere]">
                            <p className="font-medium">{r.title}</p>
                            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink-muted">
                              {r.personLabel ? <PersonChip name={r.personLabel} /> : null}
                              {r.uncertain.date ? <UncertainChip field="date" /> : <span>{`${dayLabel(r.slot.date)}${r.slot.time ? `, ${clock(r.slot.time)}` : ""}`}</span>}
                            </p>
                            {Object.values(r.uncertain).map((x) => (
                              <p key={x.why} className="text-sm text-uncertain">
                                {x.why}
                              </p>
                            ))}
                            {r.actions.includes("add") ? null : <p className="text-sm text-ink-muted">It can't be added until it has a date.</p>}
                            <div className="-ml-2 flex flex-wrap gap-x-1">
                              {r.actions.includes("add") ? (
                                <button type="button" className={btnText} aria-label={`Add ${r.title}`} onClick={() => done("Added")}>
                                  Add
                                </button>
                              ) : null}
                              {r.actions.includes("skip") ? (
                                <button type="button" className={btnText} aria-label={`Skip ${r.title}`} onClick={() => done("Skipped")}>
                                  Skip
                                </button>
                              ) : null}
                              <button type="button" className={btnText} aria-label={`Source for ${r.title}`} onClick={() => setSource(r.source)}>
                                Source
                              </button>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                ) : null}
                {view.deadlines.length > 0 ? (
                  <section aria-labelledby="deadlines-heading">
                    <h2 id="deadlines-heading" className={label}>
                      Coming up
                    </h2>
                    <ul className="divide-y divide-line">
                      {view.deadlines.map((d) => (
                        <li key={d.occurrenceId} className="py-3 text-base [overflow-wrap:anywhere]">
                          <p className="font-medium">{d.title}</p>
                          <p className="text-sm text-ink-muted">
                            Due {dueText(d)}
                            {d.personLabel ? ` · ${d.personLabel}` : ""}
                          </p>
                          <p className={`text-sm ${d.reminder.state === "scheduled" ? "text-ink-muted" : "text-stale"}`}>{deadlineReminderText(d, view)}</p>
                        </li>
                      ))}
                    </ul>
                  </section>
                ) : null}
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
              <h1 className={`mb-4 ${headline}`}>Week</h1>
              {weekBlocks(week)}
            </section>
          ) : (
            <section className="max-w-[640px]">
              <h1 className={`mb-2 ${headline}`}>Activity</h1>
              {handoff?.request && handoffEntries.length > 0 ? (
                <section aria-labelledby="handoff-activity" className="mb-4">
                  <h2 id="handoff-activity" className={label}>
                    Request to {handoff.request.who} · simulated
                  </h2>
                  <HandoffEntries entries={handoffEntries} who={handoff.request.who} zone={view} />
                  {activity.length > 0 ? <h2 className={`${label} mt-4`}>Everything else today</h2> : null}
                </section>
              ) : null}
              {activity.length > 0 ? (
                <ActivityList entries={activity} view={view} onSource={setSource} />
              ) : handoffEntries.length > 0 ? null : (
                <p className="text-base text-ink-muted">Nothing has happened yet. Things you add or decide will appear here.</p>
              )}
            </section>
          )}
        </main>
      </div>

      <SourceSheet
        source={source}
        zone={view}
        why={
          source && view.review.some((r) => r.source === source)
            ? "Something in this message might belong in your week. It's waiting for you to check."
            : lead
              ? `This message is why ${lead.title.replace(/^Your /, "your ")} appears today.`
              : "This message is shown because you added it."
        }
        onClose={() => setSource(null)}
        {...(canCorrect && lead && source === lead.source
          ? {
              onCorrect: () => {
                setSource(null);
                setSheet("correction");
              },
            }
          : {})}
      />
      <SourcesSheet sources={view.sources} zone={view} open={sheet === "sources"} onClose={() => setSheet(null)} />
      <AddMessageSheet
        open={sheet === "add"}
        example={EXAMPLE}
        onClose={() => setSheet(null)}
        onReadExample={() => {
          setSheet(null);
          moveFocus.current = true;
          if (stateKey === DEFAULT_STATE) toast("You've already added this message. Nothing changed.");
          else onState(DEFAULT_STATE);
        }}
      />
      <CorrectionSheet
        view={FIXTURE_05_CORRECTION}
        open={sheet === "correction"}
        onClose={() => setSheet(null)}
        onSave={() => {
          setSheet(null);
          toast(NOTHING_SAVED);
        }}
        onNotReal={() => {
          setSheet(null);
          toast(NOTHING_SAVED);
        }}
      />
      {handoff ? (
        <>
          <AskSheet open={ask !== null} mode={ask?.mode ?? "ask"} handoff={handoff} zone={view} fixedWho={ask?.fixedWho ?? null} exclude={ask?.exclude ?? null} onClose={() => setAsk(null)} onSend={sendHandoff} />
          <RecipientSheet open={recipientOpen} handoff={handoff} zone={view} onClose={() => setRecipientOpen(false)} />
        </>
      ) : null}
      {lead ? <DraftSheet lead={lead} open={sheet === "draft"} onClose={() => setSheet(null)} onAction={act} /> : null}
    </div>
  );
}
