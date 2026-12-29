/**
 * /today: the single-adult pilot (assignment 06, Claude Code). The Today, Week and Activity journey from Lovable's
 * preview (composition A), with live data: Lovable's DecisionCard, rows and source sheet are used as they are; the
 * state, intents, views, reminders and vault are Claude Code's (src/lib/today/pilot*.ts). Nothing here goes to a server:
 * messages stay in this phone's protected vault, and sharing happens only through the system share sheet.
 * Roll back: delete this file, src/components/today-live and src/lib/today/pilot*.ts, then regenerate the route tree.
 */
import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CalendarDays, History, Sun } from "lucide-react";
import { toast } from "sonner";
import {
  AgendaList,
  DecisionCard,
  NextUrgentRow,
  btnSecondary,
  btnText,
  label,
} from "@/components/today/DecisionCard";
import { SourceSheet } from "@/components/today/TodaySheets";
import {
  AddMessageSheet,
  CheckSheet,
  LiveCorrectionSheet,
  ShareSheet,
} from "@/components/today-live/LiveSheets";
import { useAuth } from "@/lib/auth-context";
import { findInMessage, type ModelCall } from "@/lib/reader/family-engine";
import { appleModel, nativePlugins, type NativePlugins } from "@/lib/reader/phone-reader";
import { familyPlugins, type FamilyPlugins } from "@/lib/family/native";
import { loadFamily, startMinutes } from "@/lib/family/store";
import type {
  Action,
  ActivityEntry,
  Field,
  ManualCheck,
  OccurrenceView,
  SourceRef,
} from "@/lib/today/contract-v1";
import { dayLabel, noticeFor, sourceStatus, when } from "@/lib/today/preview";
import {
  EXAMPLE_CORRECTION,
  EXAMPLE_NOTICE,
  addMessage,
  applyIntent,
  contextFor,
  deleteEverything,
  deleteSource,
  reviewItem,
  seriesFromYourWeek,
  todayOf,
  withExample,
  withSeries,
  type Ctx,
  type PilotState,
  whoLabel,
} from "@/lib/today/pilot";
import {
  activityView,
  correctionView,
  todayView,
  weekView,
  NO_CALENDAR,
  type CalendarSnapshot,
} from "@/lib/today/pilot-views";
import {
  eraseSpace,
  openSpace,
  saveSpace,
  switchSpace,
  todayDevice,
  type TodayDevice,
} from "@/lib/today/pilot-device";

type Tab = "today" | "week" | "activity";
export const Route = createFileRoute("/today")({
  validateSearch: (search: Record<string, unknown>): { tab?: Tab } =>
    search["tab"] === "week" || search["tab"] === "activity" ? { tab: search["tab"] } : {},
  head: () => ({
    meta: [{ title: "Today — NeuralConnexions" }, { name: "robots", content: "noindex, nofollow" }],
  }),
  component: TodayLive,
});

const TABS = [
  { tab: "today", name: "Today", Icon: Sun },
  { tab: "week", name: "Week", Icon: CalendarDays },
  { tab: "activity", name: "Activity", Icon: History },
] as const;
const BY = { you: "You", message: "Message", app: "App" } as const;
const REFUSED = {
  stale_revision: "This changed since you opened it. Look again.",
  not_permitted: "That isn't available now.",
  invalid: "Check what you entered.",
  duplicate: "",
} as const;
const zoneHere = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "Europe/London";
  } catch {
    return "Europe/London";
  }
};
let seq = 0;
const actionId = () => `ui-${Date.now().toString(36)}-${++seq}`;

function ActivityList({
  entries,
  zone,
}: {
  entries: ActivityEntry[];
  zone: { timeZone: string; today: string };
}) {
  return (
    <ul className="divide-y divide-line">
      {entries.map((e) => (
        <li key={e.id} className="grid grid-cols-[4.75rem_minmax(0,1fr)] gap-2 py-3 text-base">
          <span className="font-semibold tabular-nums">{when(e.at, zone)}</span>
          <span className="min-w-0">
            {e.summary}
            <span className="block text-sm text-ink-muted">{BY[e.by]}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

function TodayLive() {
  const { tab = "today" } = Route.useSearch();
  const { user, loading: authLoading } = useAuth();
  const context = contextFor(user?.id);
  const [device, setDevice] = useState<TodayDevice | null>(null);
  const [state, setState] = useState<PilotState | null>(null);
  const [error, setError] = useState("");
  const [allowed, setAllowed] = useState(false);
  const [calendar, setCalendar] = useState<CalendarSnapshot>(NO_CALENDAR);
  const [model, setModel] = useState<ModelCall | null>(null);
  const [plugins, setPlugins] = useState<NativePlugins>({});
  const [own, setOwn] = useState<FamilyPlugins>({});
  const [clock, setClock] = useState(() => new Date().toISOString());
  const [sheet, setSheet] = useState<"add" | "correct" | "share" | "check" | null>(null);
  const [source, setSource] = useState<SourceRef | null>(null);
  const [focusId, setFocusId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const opened = useRef<string | null>(null);
  const latest = useRef<PilotState | null>(null);

  const ctx = useCallback(
    (): Ctx => ({ now: new Date().toISOString(), timeZone: zoneHere(), remindersAllowed: allowed }),
    [allowed],
  );

  /** The parent's children and weekly things from Your week, read fresh each time. */
  const withYourWeek = useCallback((s: PilotState): PilotState => {
    const f = loadFamily();
    return withSeries(
      s,
      f.children.map((c) => c.name),
      seriesFromYourWeek(f.things, f.children, startMinutes),
    );
  }, []);

  const commit = useCallback(
    async (next: PilotState) => {
      latest.current = next;
      setState(next);
      setClock(new Date().toISOString());
      if (device) {
        const r = await saveSpace(device, next);
        if (!r.ok) setError("This change couldn't be saved on this phone. Is it unlocked?");
      }
    },
    [device],
  );

  const readCalendar = useCallback(async (p: FamilyPlugins) => {
    const cal = p.FamilyCalendar;
    if (!cal) return setCalendar({ access: "unavailable", checkedAt: null, busy: [] });
    try {
      const status = (await cal.status()).status;
      if (status !== "full")
        return setCalendar({
          access: status === "denied" ? "denied" : "not_asked",
          checkedAt: null,
          busy: [],
        });
      const t = new Date();
      const start = `${t.toISOString().slice(0, 10)}T00:00`;
      const end = new Date(t.getTime() + 7 * 864e5).toISOString().slice(0, 10) + "T23:59";
      const events = (await cal.eventsBetween({ start, end })).events.filter((e) => !e.allDay);
      setCalendar({
        access: "granted",
        checkedAt: new Date().toISOString(),
        busy: events.map((e) => ({
          date: e.start.slice(0, 10),
          from: e.start.slice(11, 16),
          until: e.end.slice(11, 16),
        })), // no titles kept
      });
    } catch {
      setCalendar({ access: "unavailable", checkedAt: null, busy: [] });
    }
  }, []);

  // Open the space for whoever is signed in (or the phone's own), and switch when that changes.
  useEffect(() => {
    if (authLoading) return;
    let alive = true;
    void (async () => {
      const d = device ?? (await todayDevice());
      if (!alive) return;
      if (!device) setDevice(d);
      const first = opened.current === null;
      const r = first ? await openSpace(d, context) : await switchSpace(d, context);
      if (!alive) return;
      opened.current = context;
      const s = withYourWeek(r.state);
      latest.current = s;
      setState(s);
      setError(r.error);
      setFocusId(null);
      setSheet(null);
      if (first) {
        const [p, fp] = [await nativePlugins(), await familyPlugins()];
        setPlugins(p);
        setOwn(fp);
        const m = await appleModel(p);
        setModel(() => m.model);
        const ok = fp.HeadsUp ? (await fp.HeadsUp.status()).status === "allowed" : false;
        setAllowed(ok);
        await readCalendar(fp);
      }
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [context, authLoading]);

  // Keep the clock moving so "today" and reminders stay right while the page is open.
  useEffect(() => {
    const t = window.setInterval(() => setClock(new Date().toISOString()), 60_000);
    return () => window.clearInterval(t);
  }, []);

  const c = useMemo<Ctx>(
    () => ({ now: clock, timeZone: zoneHere(), remindersAllowed: allowed }),
    [clock, allowed],
  );
  const view = useMemo(() => (state ? todayView(state, c, calendar) : null), [state, c, calendar]);
  const week = useMemo(() => (state ? weekView(state, c) : null), [state, c]);
  const activity = useMemo(() => (state ? activityView(state, c) : null), [state, c]);

  if (!state || !view || !week || !activity)
    return (
      <main className="min-h-dvh bg-canvas p-6 text-ink">
        <p className="font-display text-lg font-semibold">Checking today…</p>
        {error ? <p className="mt-2 text-base text-stale">{error}</p> : null}
      </main>
    );

  const zone = { timeZone: view.timeZone, today: view.today };
  const focused = view.alsoUrgent.find((o) => o.occurrenceId === focusId) ?? null;
  const lead: OccurrenceView | null = focused ?? view.lead;
  const others =
    lead && view.lead
      ? [view.lead, ...view.alsoUrgent].filter((o) => o.occurrenceId !== lead.occurrenceId)
      : [];
  const notice = lead ? null : noticeFor(view);
  const example = state.series.some((x) => x.origin === "example");

  async function send(
    a: Action,
    extra: Partial<Parameters<typeof applyIntent>[1]> = {},
  ): Promise<boolean> {
    const s = latest.current;
    if (!s || !lead) return false;
    const r = applyIntent(
      s,
      {
        actionId: actionId(),
        kind: a.kind,
        occurrenceId: lead.occurrenceId,
        expectedRevision: a.expectedRevision,
        ...extra,
      },
      ctx(),
    );
    if (!r.result.ok) {
      if (REFUSED[r.result.reason]) toast(REFUSED[r.result.reason]);
      return false;
    }
    await commit(r.state);
    return true;
  }

  function act(a: Action) {
    if (!lead) return;
    if (a.kind === "open_source")
      return setSource(lead.pending ? lead.pending.source : lead.source);
    if (a.kind === "correct") return setSheet("correct");
    if (a.kind === "share_draft") return setSheet("share");
    if (a.kind === "record_check") return setSheet("check");
    void send(a);
  }

  async function read(text: string, from: string, kind: "pasted" | "shared" | "example") {
    const s = latest.current;
    if (!s) return;
    setBusy(true);
    try {
      const now = ctx();
      const found = await findInMessage(text, { today: todayOf(now), children: s.people, model });
      const r = addMessage(s, { text, kind, label: from || "a message" }, found.items, now);
      await commit(r.state);
      setSheet(null);
      if (r.outcome === "duplicate") toast("You've already added this message. Nothing changed.");
      else if (r.outcome === "nothing") toast("Nothing in it changes your week.");
      await readCalendar(own); // a busy line needs a read made after the message
    } finally {
      setBusy(false);
    }
  }

  const corr = lead ? correctionView(state, lead.occurrenceId, c) : null;
  function saveCorrection(
    changes: { field: Field; value: string }[],
    scope: "occurrence" | "series",
  ): string | null {
    let s = latest.current!;
    let id = lead!.occurrenceId;
    for (const ch of changes) {
      const o = s.occurrences[id];
      const r = applyIntent(
        s,
        {
          actionId: actionId(),
          kind: "correct",
          occurrenceId: id,
          expectedRevision: o.revision,
          correction: {
            field: ch.field,
            value: ch.value,
            scope: ch.field === "date" || ch.field === "person" ? "occurrence" : scope,
          },
        },
        ctx(),
      );
      if (!r.result.ok)
        return r.result.reason === "invalid"
          ? `Check the ${ch.field === "person" ? "name" : ch.field}.`
          : REFUSED[r.result.reason] || "Not saved.";
      s = r.state;
      if (ch.field === "date") id = id.replace(/@\d{4}-\d{2}-\d{2}$/, `@${ch.value}`); // as the store moves it
      if (ch.field === "person" && o.whoOptions?.length) {
        // B5: choosing which weekly thing it was moves the change onto that one
        const x = s.series.find(
          (y) => o.whoOptions!.includes(y.id) && whoLabel(y) === ch.value.trim(),
        );
        if (x) id = `${x.id}@${o.date}`;
      }
    }
    void commit(s);
    setFocusId(null);
    setSheet(null);
    return null;
  }

  const blocks = week.days.map((d) => ({ ...d, empty: d.rows.length === 0 }));
  const weekList = (
    <div className="space-y-3">
      {blocks.every((b) => b.empty) ? (
        <p className="text-base text-ink-muted">
          Nothing this week that I know of. I only know about your weekly things and messages you
          add.
        </p>
      ) : (
        blocks.map((b) =>
          b.empty ? (
            <p key={b.date} className="text-sm text-ink-muted">
              {dayLabel(b.date)}: nothing
            </p>
          ) : (
            <section key={b.date} aria-label={dayLabel(b.date)}>
              <h3 className="text-sm font-semibold">
                {dayLabel(b.date)}
                {b.date === view.today ? " · today" : ""}
              </h3>
              <AgendaList rows={b.rows} />
            </section>
          ),
        )
      )}
    </div>
  );

  return (
    <div className="min-h-dvh bg-canvas text-ink">
      <nav
        aria-label="Sections"
        className="fixed inset-x-0 bottom-0 z-30 flex border-t border-line bg-canvas pb-[env(safe-area-inset-bottom)] md:inset-y-0 md:left-0 md:right-auto md:w-[72px] md:flex-col md:justify-start md:gap-2 md:border-r md:border-t-0 md:pt-16"
      >
        {TABS.map(({ tab: t, name, Icon }) => (
          <Link
            key={t}
            to="/today"
            search={t === "today" ? {} : { tab: t }}
            aria-current={tab === t ? "page" : undefined}
            className={`flex min-h-16 flex-1 flex-col items-center justify-center gap-1 text-xs font-medium focus-visible:outline-hidden focus-visible:ring-3 focus-visible:ring-inset focus-visible:ring-action md:flex-none ${tab === t ? "text-action" : "text-ink-muted hover:text-ink"}`}
          >
            <Icon className="size-5" aria-hidden />
            <span className={tab === t ? "underline decoration-2 underline-offset-4" : ""}>
              {name}
            </span>
          </Link>
        ))}
      </nav>

      <div className="md:pl-[72px]">
        {example || device?.kind !== "protected" ? (
          <aside className="border-b border-line bg-stale-surface">
            <div className="mx-auto max-w-[1200px] space-y-0.5 px-3 py-1.5 text-sm text-stale min-[390px]:px-4 md:px-6 lg:px-8">
              {example ? <p className="font-medium">Example · made-up data</p> : null}
              {device?.kind === "browser" ? (
                <p>
                  In a browser for development: messages are kept in this browser, not in the
                  phone's protected storage.
                </p>
              ) : null}
              {device?.kind === "app-without-vault" ? (
                <p>Update the app to keep messages in the phone's protected storage.</p>
              ) : null}
            </div>
          </aside>
        ) : null}

        <main className="mx-auto max-w-[640px] px-3 pb-28 min-[390px]:px-4 md:px-6 md:pb-12">
          <header className="flex min-h-14 flex-wrap items-center justify-between gap-x-3 py-2">
            <p className="font-display text-lg font-semibold">{dayLabel(view.today)}</p>
            <p className="text-sm text-ink-muted">{sourceStatus(view)}</p>
          </header>
          {error ? (
            <p
              role="alert"
              className="mb-3 rounded-xl bg-stale-surface px-3 py-2 text-sm text-stale"
            >
              {error}
            </p>
          ) : null}

          {tab === "today" ? (
            <div className="space-y-3">
              {lead ? (
                <DecisionCard
                  lead={lead}
                  zone={zone}
                  onAction={act}
                  back={
                    focused && view.lead ? (
                      <button
                        type="button"
                        className={`${btnText} -ml-2 mb-2`}
                        onClick={() => setFocusId(null)}
                      >
                        ← Back to {view.lead.title}
                      </button>
                    ) : null
                  }
                />
              ) : notice ? (
                <section className="rounded-2xl border border-line bg-canvas p-4 shadow-soft min-[390px]:p-5">
                  <h1 className="font-display text-[22px] font-semibold leading-7 text-balance min-[390px]:text-[26px] min-[390px]:leading-8">
                    {notice.headline}
                  </h1>
                  <div className="mt-2 space-y-1 text-base text-ink-muted">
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
                  onOpen={() =>
                    setFocusId(o.occurrenceId === view.lead?.occurrenceId ? null : o.occurrenceId)
                  }
                />
              ))}
              {view.pageActions.includes("add_message") ? (
                <button type="button" className={btnSecondary} onClick={() => setSheet("add")}>
                  Add a message
                </button>
              ) : null}

              {view.review.length ? (
                <section aria-labelledby="review-heading">
                  <h2 id="review-heading" className={label}>
                    To check
                  </h2>
                  <ul className="divide-y divide-line">
                    {view.review.map((r) => (
                      <li key={r.proposalId} className="py-3 text-base">
                        <p>
                          {r.title}
                          {r.slot.time
                            ? ` · ${dayLabel(r.slot.date)}`
                            : r.uncertain.date
                              ? ""
                              : ` · ${dayLabel(r.slot.date)}`}
                        </p>
                        {r.uncertain.date ? (
                          <p className="text-sm text-uncertain">{r.uncertain.date.why}</p>
                        ) : null}
                        <p className="text-sm text-ink-muted">From {r.source.label}</p>
                        <div className="flex gap-1">
                          {r.actions.includes("add") ? (
                            <button
                              type="button"
                              className={btnText}
                              onClick={() =>
                                void commit(reviewItem(latest.current!, r.proposalId, "add", ctx()))
                              }
                            >
                              Add
                            </button>
                          ) : null}
                          <button
                            type="button"
                            className={btnText}
                            onClick={() =>
                              void commit(reviewItem(latest.current!, r.proposalId, "skip", ctx()))
                            }
                          >
                            Skip
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}

              {view.agenda.length ? (
                <section aria-labelledby="agenda-heading">
                  <h2 id="agenda-heading" className={label}>
                    Today
                  </h2>
                  <AgendaList rows={view.agenda} />
                </section>
              ) : null}

              {view.history.length ? (
                <details className="group rounded-2xl border border-line bg-canvas px-4">
                  <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between text-base font-medium">
                    What happened today ({view.history.length})
                    <span aria-hidden className="text-ink-muted group-open:rotate-90">
                      ›
                    </span>
                  </summary>
                  <ActivityList entries={view.history} zone={zone} />
                </details>
              ) : null}
            </div>
          ) : tab === "week" ? (
            <section>
              <h1 className="mb-4 font-display text-[26px] font-semibold leading-8">Week</h1>
              {weekList}
            </section>
          ) : (
            <section className="space-y-6">
              <div>
                <h1 className="mb-2 font-display text-[26px] font-semibold leading-8">Activity</h1>
                {activity.entries.length ? (
                  <ActivityList entries={activity.entries} zone={zone} />
                ) : (
                  <p className="text-base text-ink-muted">
                    Nothing has happened yet. Things you add or decide will appear here.
                  </p>
                )}
              </div>
              <div>
                <h2 className={label}>Messages you've added</h2>
                {state.sources.length ? (
                  <ul className="divide-y divide-line">
                    {state.sources.map((src) => (
                      <li key={src.id} className="py-3 text-base">
                        <p>
                          {src.label} · {when(src.addedAt, zone)}
                        </p>
                        {confirmDelete === src.id ? (
                          <div className="mt-1 space-y-1">
                            <p className="text-sm">
                              Delete this message and everything worked out from it?
                            </p>
                            <div className="flex gap-1">
                              <button
                                type="button"
                                className={btnText}
                                onClick={async () => {
                                  const r = deleteSource(latest.current!, src.id, ctx());
                                  setConfirmDelete(null);
                                  await commit(r.state);
                                  toast(
                                    r.sharedBeyondPhone
                                      ? "Deleted. A message you passed to the share sheet can't be recalled from here."
                                      : "Deleted from this phone.",
                                  );
                                }}
                              >
                                Delete
                              </button>
                              <button
                                type="button"
                                className={btnText}
                                onClick={() => setConfirmDelete(null)}
                              >
                                Keep
                              </button>
                            </div>
                          </div>
                        ) : (
                          <button
                            type="button"
                            className={btnText}
                            onClick={() => setConfirmDelete(src.id)}
                          >
                            Delete…
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-base text-ink-muted">None yet.</p>
                )}
                {confirmDelete === "*" ? (
                  <div className="mt-2 space-y-1">
                    <p className="text-sm">
                      Delete every message, change, note and reminder in Today on this phone? Your
                      week stays as it is.
                    </p>
                    <div className="flex gap-1">
                      <button
                        type="button"
                        className={btnText}
                        onClick={async () => {
                          const s = withYourWeek(deleteEverything(latest.current!));
                          setConfirmDelete(null);
                          if (device) await eraseSpace(device, s.context);
                          await commit(s);
                          toast("Today is empty on this phone.");
                        }}
                      >
                        Delete everything
                      </button>
                      <button
                        type="button"
                        className={btnText}
                        onClick={() => setConfirmDelete(null)}
                      >
                        Keep
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    className={`${btnText} mt-2`}
                    onClick={() => setConfirmDelete("*")}
                  >
                    Delete everything in Today…
                  </button>
                )}
              </div>
              <Link to="/family" className={btnText}>
                Your week
              </Link>
            </section>
          )}
        </main>
      </div>

      <SourceSheet
        source={source}
        zone={zone}
        why={
          lead
            ? `This message is why ${lead.title.replace(/^Your /, "your ")} appears today.`
            : "This message is shown because you added it."
        }
        onClose={() => setSource(null)}
      />
      <AddMessageSheet
        open={sheet === "add"}
        onClose={() => setSheet(null)}
        onRead={(t, f, k) => void read(t, f, k)}
        busy={busy}
        sharedText={
          plugins.SharedInbox
            ? async () => {
                const items = (await plugins.SharedInbox!.list()).items.filter(
                  (i) => i.kind === "text" && i.text,
                );
                return items.length ? items[items.length - 1].text! : null;
              }
            : null
        }
        example={example ? { notice: EXAMPLE_NOTICE, correction: EXAMPLE_CORRECTION } : null}
        onExample={() => void commit(withExample(latest.current!, todayOf(ctx())))}
      />
      <LiveCorrectionSheet
        view={corr}
        open={sheet === "correct"}
        onClose={() => setSheet(null)}
        onSave={saveCorrection}
        onNotReal={() => {
          const d = lead?.actions.find((a) => a.kind === "dismiss");
          setSheet(null);
          if (d) void send(d);
        }}
      />
      <ShareSheet
        lead={lead}
        open={sheet === "share"}
        onClose={() => setSheet(null)}
        onShare={async (recipient) => {
          const a = lead?.actions.find((x) => x.kind === "share_draft");
          if (!a || !lead?.draft.text || !device) return;
          setSheet(null);
          const result = await device.share(lead.draft.text);
          await send(a, { shareResult: result, recipient });
          toast(
            result === "handed"
              ? "Passed to your share sheet. I can't see whether it was sent."
              : "Not shared. Nothing left this phone.",
          );
        }}
      />
      <CheckSheet
        lead={lead}
        open={sheet === "check"}
        onClose={() => setSheet(null)}
        onSave={async (statement: ManualCheck["statement"], helper: string) => {
          const a = lead?.actions.find((x) => x.kind === "record_check");
          if (!a) return;
          if (await send(a, { check: { statement, helperLabel: helper } })) setSheet(null);
        }}
      />
    </div>
  );
}
