// The pilot's views (assignment 06, Claude Code): the private state from ./pilot.ts, shown through contract today/1.
// Today, Week, Activity and the correction sheet all read the same occurrence record and revision. The calendar adds
// a busy line only from a granted read made after the message and within 30 minutes; it never names an event or says
// anyone is free. Pure functions: nothing is saved, sent or fetched here.
import {
  TODAY_CONTRACT,
  type Action,
  type ActivityView,
  type AgendaRow,
  type CalendarView,
  type Change,
  type CorrectionSheetView,
  type Field,
  type OccurrenceView,
  type Reminder,
  type ReviewRow,
  type SourceHealth,
  type SourceRef,
  type TodayView,
  type WallTime,
  type WeekView,
} from "./contract-v1";
import { addDays, clock12, to24, weekdayOf } from "./offline";
import {
  actionsFor,
  localOf,
  minutesOf,
  occurrenceOf,
  plannedFor,
  todayOf,
  utcOf,
  type Ctx,
  type PilotOccurrence,
  type PilotState,
  type Slot,
  whoLabel,
} from "./pilot";

export const CALENDAR_FRESH_MIN = 30;
/** Today and the next seven days: the same weekday next week is in view. */
export const WEEK_DAYS = 8;
export interface CalendarSnapshot {
  access: CalendarView["access"];
  checkedAt: string | null; // ISO instant of the read
  busy: { date: string; from: string; until: string }[]; // local HH:mm; titles are never kept
}
export const NO_CALENDAR: CalendarSnapshot = { access: "not_asked", checkedAt: null, busy: [] };

const wall = (slot: Slot, tz: string): WallTime => ({
  date: slot.date,
  time: slot.time,
  utc: slot.time ? utcOf(slot.date, slot.time, tz) : null,
});
function base(c: Ctx, s: PilotState) {
  return {
    contract: TODAY_CONTRACT,
    generatedAt: c.now,
    timeZone: c.timeZone,
    today: todayOf(c),
    audience: s.people.length ? ("household" as const) : ("solo" as const),
    simulated:
      s.series.some((x) => x.origin === "example") || s.sources.some((x) => x.kind === "example"),
  };
}

export function sourceRef(
  s: PilotState,
  id: string | null,
  quote: string | null,
): SourceRef | null {
  const src = id ? s.sources.find((x) => x.id === id) : null;
  if (!src) return null;
  return {
    id: src.id,
    kind: src.kind === "example" ? "fixture" : src.kind,
    label: src.label,
    receivedAt: src.receivedAt,
    addedAt: src.addedAt,
    quote: quote ?? src.text,
    originalRef: `local:${src.id}`,
  };
}

function changeView(ch: PilotOccurrence["change"], tz: string): Change | null {
  if (!ch) return null;
  const b = ch.before?.time ? minutesOf(ch.before.time) : null;
  const a = ch.after?.time ? minutesOf(ch.after.time) : null;
  return {
    kind: ch.kind,
    before: ch.before ? wall(ch.before, tz) : null,
    after: ch.after ? wall(ch.after, tz) : null,
    minutesEarlier: b !== null && a !== null ? b - a : null,
    scope: "occurrence",
  };
}

export function calendarFor(
  o: PilotOccurrence,
  s: PilotState,
  cal: CalendarSnapshot,
  c: Ctx,
): CalendarView {
  const src = s.sources.find((x) => x.id === o.sourceId);
  const fresh =
    cal.access === "granted" &&
    !!cal.checkedAt &&
    !!src &&
    cal.checkedAt >= src.addedAt &&
    Date.parse(c.now) - Date.parse(cal.checkedAt) <= CALENDAR_FRESH_MIN * 60_000;
  const t = o.slot.time;
  const block =
    fresh && t ? cal.busy.find((b) => b.date === o.slot.date && b.from <= t && t < b.until) : null;
  return {
    access: cal.access,
    checkedAt: cal.checkedAt,
    busyUntil: block ? wall({ date: block.date, time: block.until }, c.timeZone) : null,
  };
}

function remindersView(o: PilotOccurrence, s: PilotState, c: Ctx): Reminder[] {
  const now = (() => {
    const l = localOf(c.now, c.timeZone);
    return `${l.date}T${l.time}`;
  })();
  const out: Reminder[] = plannedFor(o, s, c)
    .filter((r) => r.at > now)
    .map((r) => {
      const set = s.reminders.find((x) => x.id === r.id && x.at === r.at);
      return {
        kind: r.kind,
        state: set ? "scheduled" : c.remindersAllowed ? "none" : "not_permitted",
        at: wall({ date: r.at.slice(0, 10), time: r.at.slice(11, 16) }, c.timeZone),
        forRevision: r.forRevision,
        label: set || c.remindersAllowed ? r.label : "Notifications are off for NeuralConnexions",
      };
    });
  const answered =
    o.check &&
    !o.check.stale &&
    (o.check.statement === "helper_agreed" || o.check.statement === "helper_declined");
  if (!c.remindersAllowed) return out.slice(0, 1); // one line says notifications are off; nothing was set or cancelled
  if (o.draft.state === "handed_to_share" && answered)
    out.push({
      kind: "follow_up",
      state: "cancelled",
      at: null,
      forRevision: o.revision,
      label: o.draft.recipientLabel
        ? `Check whether ${o.draft.recipientLabel} replied`
        : `Check for a reply about ${o.title}`,
    });
  return out;
}

const uncertainView = (u: PilotOccurrence["uncertain"]) =>
  Object.fromEntries(
    Object.entries(u).map(([k, why]) => [k, { why: why! }]),
  ) as OccurrenceView["uncertain"];

export function occurrenceView(
  o: PilotOccurrence,
  s: PilotState,
  cal: CalendarSnapshot,
  c: Ctx,
): OccurrenceView | null {
  const source = sourceRef(s, o.sourceId, o.quote);
  if (!source) return null;
  const actions: Action[] = actionsFor(o).map((a) => ({ ...a, expectedRevision: o.revision }));
  const pendingSource = o.pending ? sourceRef(s, o.pending.sourceId, o.pending.quote) : null;
  const invalidates: ("draft" | "manual_check" | "resolution" | "reminders")[] = [];
  if (o.pending) {
    if (o.draft.state === "prepared" || o.draft.state === "handed_to_share")
      invalidates.push("draft");
    if (o.check && !o.check.stale) invalidates.push("manual_check");
    if (o.resolution.choice !== "open") invalidates.push("resolution");
    if (s.reminders.some((r) => r.occurrenceId === o.id)) invalidates.push("reminders");
  }
  return {
    occurrenceId: o.id,
    seriesId: o.seriesId,
    revision: o.revision,
    kind: o.kind,
    title: o.title,
    personLabel: o.personLabel,
    shareName: o.shareName,
    slot: wall(o.slot, c.timeZone),
    end: null,
    change: changeView(o.change, c.timeZone),
    reason: o.reason,
    place: o.place,
    uncertain: uncertainView(o.uncertain),
    needsDecision: !!o.pending || o.resolution.choice === "open",
    decideBy: o.slot.time
      ? {
          ...wall({ date: o.slot.date, time: shiftTime(o.slot.time, -60) }, c.timeZone),
          derived: true,
        }
      : null,
    source,
    corrections: o.corrections,
    calendar: calendarFor(o, s, cal, c),
    draft: { ...o.draft },
    manualCheck: o.check,
    resolution: { ...o.resolution, collection: "unknown" },
    reminders: remindersView(o, s, c),
    pending:
      o.pending && pendingSource
        ? {
            revision: o.pending.revision,
            change: changeView(o.pending.change, c.timeZone)!,
            source: pendingSource,
            invalidates,
          }
        : null,
    actions,
  };
}
function shiftTime(t: string, minutes: number): string {
  const m = Math.max(0, minutesOf(t) + minutes);
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

/** Every occurrence on a day: the series' usual ones, with any stored record in their place, and one-offs. */
export function occurrencesOn(s: PilotState, date: string): PilotOccurrence[] {
  const out: PilotOccurrence[] = [];
  for (const x of s.series) {
    if (!x.weekdays.includes(weekdayOf(date))) continue;
    out.push(occurrenceOf(s, x.id, date));
  }
  for (const o of Object.values(s.occurrences)) if (!o.seriesId && o.date === date) out.push(o);
  for (const o of Object.values(s.occurrences)) {
    const x = o.seriesId ? s.series.find((y) => y.id === o.seriesId) : null;
    if (x && o.date === date && !x.weekdays.includes(weekdayOf(date))) out.push(o); // moved to a day it doesn't meet
  }
  for (const o of Object.values(s.occurrences))
    if (o.seriesId && o.date === date && !s.series.some((x) => x.id === o.seriesId)) out.push(o); // a series since removed
  return out.sort((a, b) => (a.slot.time ?? "99").localeCompare(b.slot.time ?? "99"));
}

const DAY3 = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const MON3 = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const shortDay = (d: string) =>
  `${DAY3[weekdayOf(d)]} ${Number(d.slice(8))} ${MON3[Number(d.slice(5, 7)) - 1]}`;

export function agendaRow(o: PilotOccurrence, tz: string): AgendaRow {
  if (o.movedTo) {
    return {
      occurrenceId: o.id,
      seriesId: o.seriesId,
      revision: o.revision,
      slot: wall(o.slot, tz),
      title: `${o.rowTitle} moved to ${shortDay(o.movedTo.slice(-10))}`,
      personLabel: o.personLabel,
      changed: true,
      wasTime: null,
      resolved: false,
    };
  }
  const cancelledOnly = o.change?.kind === "cancelled";
  return {
    occurrenceId: o.id,
    seriesId: o.seriesId,
    revision: o.revision,
    slot: wall(o.slot, tz),
    title: cancelledOnly ? `${o.rowTitle} cancelled` : o.rowTitle,
    personLabel: o.personLabel,
    changed: o.change?.kind === "moved" || cancelledOnly,
    wasTime:
      o.change?.kind === "moved" && o.change.before?.time !== o.slot.time
        ? (o.change.before?.time ?? null)
        : null,
    resolved: o.resolution.choice === "self" || o.resolution.choice === "arranged",
  };
}

function reviewRows(s: PilotState, c: Ctx): ReviewRow[] {
  return s.review
    .filter((r) => r.status === "waiting")
    .flatMap((r) => {
      const source = sourceRef(s, r.sourceId, r.found.quote);
      if (!source) return [];
      const date = r.found.date || todayOf(c);
      return [
        {
          proposalId: r.id,
          title: r.found.title,
          slot: wall({ date, time: to24(r.found.time) }, c.timeZone),
          personLabel: r.found.child || null,
          uncertain: r.found.date ? {} : { date: { why: "The message doesn't say which day." } },
          source,
          actions: r.found.date ? (["add", "skip"] as const).slice() : (["skip"] as const).slice(),
        } satisfies ReviewRow,
      ];
    });
}

function sources(s: PilotState, c: Ctx): SourceHealth[] {
  const today = todayOf(c);
  const last =
    s.sources
      .map((x) => x.addedAt)
      .sort()
      .pop() ?? null;
  return [
    {
      key: "messages",
      label: "Messages you add",
      mode: "manual",
      state: "manual",
      lastReceivedAt: last,
      lastCheckedAt: null,
      count: s.sources.filter((x) => localOf(x.addedAt, c.timeZone).date === today).length,
    },
  ];
}

export function todayView(s: PilotState, c: Ctx, cal: CalendarSnapshot = NO_CALENDAR): TodayView {
  const today = todayOf(c);
  const week = Array.from({ length: WEEK_DAYS }, (_, i) => addDays(today, i));
  const candidates = Object.values(s.occurrences)
    .filter(
      (o) =>
        week.includes(o.date) &&
        (o.change || o.pending) &&
        o.sourceId &&
        o.resolution.choice !== "dismissed" &&
        !o.movedTo,
    )
    .sort((a, b) =>
      `${a.slot.date}${a.slot.time ?? ""}`.localeCompare(`${b.slot.date}${b.slot.time ?? ""}`),
    );
  const open = candidates.filter((o) => o.pending || o.resolution.choice === "open");
  const decidedToday = candidates.filter((o) => !open.includes(o) && o.date === today);
  const views = (list: PilotOccurrence[]) =>
    list.map((o) => occurrenceView(o, s, cal, c)).filter((v): v is OccurrenceView => !!v);
  const urgent = views(open);
  const lead = urgent[0] ?? views(decidedToday.slice(-1))[0] ?? null;
  return {
    ...base(c, s),
    view: "today",
    dayState: lead ? "decision" : "manual",
    pageActions: ["add_message"],
    sources: sources(s, c),
    lead,
    alsoUrgent: urgent.filter((v) => v !== lead),
    agenda: occurrencesOn(s, today).map((o) => agendaRow(o, c.timeZone)),
    review: reviewRows(s, c),
    deadlines: [],
    history: s.activity.filter((e) => localOf(e.at, c.timeZone).date === today),
  };
}

export function weekView(s: PilotState, c: Ctx): WeekView {
  const today = todayOf(c);
  return {
    ...base(c, s),
    view: "week",
    days: Array.from({ length: WEEK_DAYS }, (_, i) => {
      const date = addDays(today, i);
      return { date, rows: occurrencesOn(s, date).map((o) => agendaRow(o, c.timeZone)), offs: [] };
    }),
  };
}

export function activityView(s: PilotState, c: Ctx): ActivityView {
  return { ...base(c, s), view: "activity", entries: s.activity };
}

export function correctionView(
  s: PilotState,
  occurrenceId: string,
  c: Ctx,
): CorrectionSheetView | null {
  const o = s.occurrences[occurrenceId];
  const source = o ? sourceRef(s, o.sourceId, o.quote) : null;
  if (!o || !source) return null;
  const said = (f: Field): string | null => {
    if (f === "time") return o.change?.after?.time ? clock12(o.change.after.time) : null;
    if (f === "place")
      return o.sourceId && o.place && o.quote?.toLowerCase().includes(o.place.toLowerCase())
        ? o.place
        : null;
    return null;
  };
  const u = (f: Field) => (o.uncertain[f] ? { why: o.uncertain[f]! } : null);
  return {
    ...base(c, s),
    view: "correction",
    occurrenceId: o.id,
    revision: o.revision,
    fields: [
      {
        field: "time",
        value: o.slot.time,
        fromMessage: said("time"),
        uncertain: u("time"),
        input: "time",
        choices: null,
        required: true,
      },
      {
        field: "date",
        value: o.date,
        fromMessage: null,
        uncertain: u("date"),
        input: "date",
        choices: null,
        required: true,
      },
      {
        field: "place",
        value: o.place,
        fromMessage: said("place"),
        uncertain: u("place"),
        input: "text",
        choices: null,
        required: false,
      },
      ...(o.whoOptions?.length
        ? [
            {
              // B5: which weekly thing the message means, offered by name ("Maya · drama club").
              field: "person" as const,
              value: null,
              fromMessage: null,
              uncertain: u("person"),
              input: "choice" as const,
              choices: o.whoOptions
                .map((id) => s.series.find((x) => x.id === id))
                .filter((x): x is NonNullable<typeof x> => !!x)
                .map(whoLabel),
              required: true,
            },
          ]
        : s.people.length
          ? [
              {
                field: "person" as const,
                value: o.personLabel,
                fromMessage: null,
                uncertain: u("person"),
                input: "choice" as const,
                choices: s.people,
                required: false,
              },
            ]
          : []),
    ],
    scopes: o.seriesId ? ["occurrence", "series"] : ["occurrence"],
    defaultScope: "occurrence",
    wrongReasons: ["date", "name", "notReal"],
    source,
  };
}

// ------------------------------------------------------------------------------------------------- Your week (B4)
/** What Today knows about one of Your week's weekly things on one day. */
export interface YourWeekMark {
  /** The time Today has now (HH:mm), when it moved. */
  time: string | null;
  /** The usual time, when it moved. */
  was: string | null;
  text: string;
}

/** B4 (review 08): Your week shows what Today changed, read from Today's own store, so the two never disagree.
 *  Keyed by Your week's thing id and the day: `${thingId}@${date}`. Only Your week's own weekly things are marked. */
export function yourWeekMarks(s: PilotState, today: string): Record<string, YourWeekMark> {
  const out: Record<string, YourWeekMark> = {};
  const thingOf = (seriesId: string | null | undefined) =>
    seriesId && seriesId.startsWith("yw-") ? seriesId.slice(3) : null;
  for (const o of Object.values(s.occurrences)) {
    if (o.resolution.choice === "dismissed") continue;
    if (o.whoOptions?.length) {
      for (const id of o.whoOptions) {
        const t = thingOf(id);
        if (t)
          out[`${t}@${o.date}`] = {
            time: null,
            was: null,
            text: "A message may change this: see Today",
          };
      }
      continue;
    }
    const t = thingOf(o.seriesId);
    if (!t) continue;
    const key = `${t}@${o.date}`;
    const when = o.date === today ? "today" : "";
    if (o.movedTo) {
      out[key] = {
        time: null,
        was: null,
        text: `Moved to ${shortDay(o.movedTo.slice(-10))}: see Today`,
      };
    } else if (o.change?.kind === "cancelled") {
      out[key] = { time: null, was: null, text: `Cancelled${when ? " today" : ""}: see Today` };
    } else if (o.change?.kind === "moved" && o.slot.time && o.slot.time !== o.change.before?.time) {
      out[key] = {
        time: o.slot.time,
        was: o.change.before?.time ?? null,
        text: `Changed${when ? " today" : ""}: see Today`,
      };
    } else if (o.pending) {
      out[key] = { time: null, was: null, text: "A newer message is waiting: see Today" };
    }
  }
  return out;
}
