/**
 * The evening heads-up and the phone's calendar (phone-first MVP, step 4), with the app's own iPhone plugins
 * (ios/App/App/Plugins/HeadsUpPlugin.swift and FamilyCalendarPlugin.swift).
 *
 * - Heads-ups are local notifications. Each time the family's things change, or the app opens, the next fortnight's are
 *   worked out here and set on the phone, so nothing runs in the background and nothing goes through a server.
 * - Adding to the calendar opens the phone's own New Event screen, filled in: nothing is added unless the parent taps
 *   Add there. Before that, if the parent has let the app see their calendar, it shows what's already on then (and
 *   which of the family's own things), so a clash is seen first.
 *
 * What goes into the calendar is the name, the time and what to bring: never the message's words.
 */
import {
  addDays,
  startMinutes,
  tomorrowsList,
  weekFrom,
  weekdayOf,
  type Family,
  type Thing,
} from "./store";

export type Permission = "allowed" | "denied" | "notAsked";
export interface HeadsUp {
  id: string;
  at: string; // the phone's local time, "2027-01-04T19:00"
  title: string;
  body: string;
}
export interface HeadsUpPlugin {
  status(): Promise<{ status: Permission }>;
  request(): Promise<{ status: Permission }>;
  schedule(o: { items: HeadsUp[] }): Promise<{ set: number }>;
  clear(): Promise<void>;
}

export type CalendarAccess = "full" | "writeOnly" | "notAsked" | "denied";
export interface CalendarEvent {
  title: string;
  start: string; // the phone's local time, "2027-01-09T14:00"
  end: string;
  allDay: boolean;
  notes: string;
  weekdays?: number[]; // repeats every week on these days (0 = Monday)
}
export interface CalendarEntry {
  title: string;
  start: string;
  end: string;
  allDay: boolean;
}
export interface FamilyCalendarPlugin {
  status(): Promise<{ status: CalendarAccess }>;
  requestRead(): Promise<{ status: CalendarAccess }>;
  eventsBetween(o: { start: string; end: string }): Promise<{ events: CalendarEntry[] }>;
  add(e: CalendarEvent): Promise<{ saved: boolean }>;
}

export interface FamilyPlugins {
  HeadsUp?: HeadsUpPlugin;
  FamilyCalendar?: FamilyCalendarPlugin;
}

/** The plugins this build has, in the iPhone app; none on the web or in a build from before they were added. */
export async function familyPlugins(): Promise<FamilyPlugins> {
  try {
    const { Capacitor, registerPlugin } = await import("@capacitor/core");
    if (!Capacitor.isNativePlatform()) return {};
    const get = <T>(name: string): T | undefined =>
      Capacitor.isPluginAvailable(name) ? registerPlugin<T>(name) : undefined;
    return {
      HeadsUp: get<HeadsUpPlugin>("HeadsUp"),
      FamilyCalendar: get<FamilyCalendarPlugin>("FamilyCalendar"),
    };
  } catch {
    return {};
  }
}

// ------------------------------------------------------------------------------------------------ words and times
const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/** "Tuesday 5 January". */
export function dayWords(day: string): string {
  return `${DAYS[weekdayOf(day)]} ${Number(day.slice(8, 10))} ${MONTHS[Number(day.slice(5, 7)) - 1]}`;
}

/** The phone's local date and time, "2027-01-04T18:30". */
export function localNow(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

const hhmm = (m: number) =>
  `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

/** "4pm", "4.30pm", "12pm". */
export function clock(at: string): string {
  const h = Number(at.slice(11, 13)),
    m = at.slice(14, 16);
  const h12 = h % 12 || 12;
  return `${h12}${m === "00" ? "" : `.${m}`}${h < 12 ? "am" : "pm"}`;
}

/** The end of "2-4pm", "1pm til 3pm", "6 till 7.30pm", "9am–3pm", in minutes after midnight; null without one. */
export function endMinutes(time: string): number | null {
  const m =
    /(\d{1,2}(?:[:.]\d{2})?\s*(?:am|pm)?)\s*(?:-|–|—|to|till|til|until)\s*(\d{1,2}(?:[:.]\d{2})?\s*(?:am|pm)?)/i.exec(
      time,
    );
  if (!m) return null;
  let end = startMinutes(/am|pm/i.test(m[2]) ? m[2] : `${m[2]}${/pm/i.test(time) ? "pm" : "am"}`);
  const start = startMinutes(time);
  if (end === null || start === null) return null;
  if (end <= start && end + 12 * 60 < 24 * 60) end += 12 * 60; // "11-1" is 11am to 1pm
  return end > start ? end : null;
}

// ------------------------------------------------------------------------------------------------ heads-ups
/** The evening heads-ups for the next fortnight: on each evening before a day with something on, what it is. */
export function headsUpPlan(f: Family, now: string, days = 14): HeadsUp[] {
  if (!f.headsUp.on) return [];
  const today = now.slice(0, 10);
  const out: HeadsUp[] = [];
  for (let i = 0; i < days; i++) {
    const day = addDays(today, i);
    const at = `${day}T${f.headsUp.at}`;
    if (at <= now) continue; // tonight's time has passed
    const { lines } = tomorrowsList(f, day);
    if (!lines.length) continue;
    const tomorrow = addDays(day, 1);
    const shown = lines.length > 4 ? [...lines.slice(0, 3), `and ${lines.length - 3} more`] : lines;
    out.push({
      id: `nc.headsup.${tomorrow}`,
      at,
      title: `Tomorrow, ${dayWords(tomorrow)}`,
      body: shown.join("\n"),
    });
  }
  return out;
}

/** Sets the phone's heads-ups to match the family's things (or clears them when they're off). */
export async function syncHeadsUps(plugin: HeadsUpPlugin | undefined, f: Family, now = localNow()) {
  if (!plugin) return;
  try {
    if (!f.headsUp.on) await plugin.clear();
    else await plugin.schedule({ items: headsUpPlan(f, now) });
  } catch {
    /* the phone said no: the settings show whether heads-ups are allowed */
  }
}

// ------------------------------------------------------------------------------------------------ the calendar
/** One of the family's things as a calendar event: "Ella: Swimming", its time (or all day), and what to bring. */
export function calendarEventFor(t: Thing, f: Family, today: string): CalendarEvent | null {
  const child = f.children.find((c) => c.id === t.childId);
  const name = t.type === "forward" ? `Due: ${t.title}` : t.title;
  const title = child ? `${child.name}: ${name}` : name;
  let date = t.date;
  let weekdays: number[] | undefined;
  if (t.type === "weekly") {
    if (!t.weekdays.length) return null;
    date = "";
    for (let i = 0; i < 7 && !date; i++) {
      const d = addDays(today, i);
      if (t.weekdays.includes(weekdayOf(d))) date = d;
    }
    weekdays = [...t.weekdays];
  }
  if (!date) return null;
  const last = t.endDate && t.endDate > date ? t.endDate : date;
  const s =
    (t.type === "event" || t.type === "weekly") && last === date ? startMinutes(t.time) : null;
  const notes = [s === null && t.time ? t.time : "", t.bring ? `Bring ${t.bring}` : ""]
    .filter(Boolean)
    .join("\n");
  if (s === null) {
    return { title, start: `${date}T00:00`, end: `${last}T23:59`, allDay: true, notes, weekdays };
  }
  const e = endMinutes(t.time);
  const end = e !== null ? e : Math.min(s + 60, 23 * 60 + 59);
  return {
    title,
    start: `${date}T${hhmm(s)}`,
    end: `${date}T${hhmm(end)}`,
    allDay: false,
    notes,
    weekdays,
  };
}

export interface Clash {
  title: string;
  when: string; // "4pm to 5pm"
  from: "calendar" | "family";
}

/** What's already on while a timed event is: in the phone's calendar, and among the family's own things. */
export function clashesFor(
  ev: CalendarEvent,
  t: Thing,
  f: Family,
  calendar: CalendarEntry[],
): Clash[] {
  if (ev.allDay) return [];
  const overlaps = (a: { start: string; end: string }) => ev.start < a.end && a.start < ev.end;
  const when = (a: { start: string; end: string }) => `${clock(a.start)} to ${clock(a.end)}`;
  const out: Clash[] = [];
  for (const c of calendar) {
    if (c.allDay || c.title === ev.title || !overlaps(c)) continue; // its own copy, if it was added before
    out.push({ title: c.title || "Something", when: when(c), from: "calendar" });
  }
  const day = ev.start.slice(0, 10);
  for (const o of weekFrom(f, day, 1)[0].things) {
    if (o.id === t.id) continue;
    const oe = calendarEventFor(o, f, day);
    if (!oe || oe.allDay || !overlaps(oe)) continue;
    if (out.some((c) => c.title === oe.title)) continue; // already in the calendar
    out.push({ title: oe.title, when: when(oe), from: "family" });
  }
  return out;
}
