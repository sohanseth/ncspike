/**
 * The family home (phone-first MVP, step 3).
 *
 * Route: `/family`. The iPhone app opens here.
 *
 * A parent adds a message (shared from WhatsApp, Mail or Photos, pasted, or a photo of a letter), checks what the
 * phone found in it (Add or Skip), and sees their week: what's on each day, what's due, and days off. No account is
 * needed. Reading happens on the phone (src/lib/reader) and everything is kept on the phone (src/lib/family/store):
 * nothing is sent to a server or any AI, and nothing is logged.
 */
import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { CalendarPlus, Camera, ClipboardPaste, Plus, Settings, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import type { Found, ModelCall } from "@/lib/reader/family-engine";
import { useAuth } from "@/lib/auth-context";
import { clock12 } from "@/lib/today/offline";
import { contextFor, type PilotState } from "@/lib/today/pilot";
import { openSpace, todayDevice } from "@/lib/today/pilot-device";
import { yourWeekMarks, type YourWeekMark } from "@/lib/today/pilot-views";
import {
  appleModel,
  forgetShared,
  nativePlugins,
  readLetter,
  readShared,
  readText,
  todayHere,
  type NativePlugins,
  type ReadOne,
} from "@/lib/reader/phone-reader";
import {
  calendarEventFor,
  clashesFor,
  clock,
  familyPlugins,
  syncHeadsUps,
  type CalendarEvent,
  type Clash,
  type FamilyCalendarPlugin,
  type FamilyPlugins,
} from "@/lib/family/native";
import {
  addChild,
  addDays,
  changeThing,
  emptyFamily,
  keep,
  later,
  loadFamily,
  noteMissed,
  noteRead,
  propose,
  removeChild,
  removeThing,
  renameChild,
  saveFamily,
  setProposalChild,
  skip,
  tallyText,
  tidy,
  toDo,
  updateThing,
  isDeveloper,
  setDeveloper,
  tapVersion,
  weekFrom,
  type Child,
  type Colour,
  type Family,
  type Source,
  type Thing,
  type Wrong,
} from "@/lib/family/store";

export const Route = createFileRoute("/family")({
  component: FamilyPage,
  head: () => ({
    meta: [
      { title: "Your week — NeuralConnexions" },
      {
        name: "description",
        content: "Your family's week, from the messages you get. Read and kept on your phone.",
      },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
});

// ------------------------------------------------------------------------------------------------ words
const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

const TILE: Record<Colour, string> = {
  peach: "bg-tile-peach",
  mint: "bg-tile-mint",
  lavender: "bg-tile-lavender",
  lilac: "bg-tile-lilac",
};

function asDate(iso: string): Date {
  return new Date(`${iso}T12:00:00`);
}

function shortDate(iso: string): string {
  return asDate(iso).toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
}

function longDate(iso: string): string {
  return asDate(iso).toLocaleDateString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
}

function dayName(iso: string, today: string, tomorrow: string): string {
  if (iso === today) return "Today";
  if (iso === tomorrow) return "Tomorrow";
  return asDate(iso).toLocaleDateString("en-GB", { weekday: "long", day: "numeric" });
}

function listDays(days: number[]): string {
  const names = days.map((d) => DAYS[d]).filter(Boolean);
  return names.length > 1
    ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`
    : names[0] || "";
}

/** When it is, in words: "Saturday 9 January, 2-4pm", "By Tuesday 5 January", "Every Wednesday, 5.30pm". */
function whenWords(x: Pick<Found, "type" | "date" | "endDate" | "weekdays" | "time">): string {
  const time = x.time ? `, ${x.time}` : "";
  if (x.type === "weekly") return `Every ${listDays(x.weekdays)}${time}`;
  if (!x.date) return "The message doesn't give a date";
  if (x.endDate && x.endDate !== x.date) return `${longDate(x.date)} to ${longDate(x.endDate)}`;
  if (x.type === "forward") return `By ${longDate(x.date)}`;
  return `${longDate(x.date)}${time}`;
}

function greeting(now: Date): string {
  const h = now.getHours();
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

// ------------------------------------------------------------------------------------------------ small parts
function ChildMark({ child }: { child?: Child }) {
  if (!child) return null;
  return (
    <span
      className={`inline-flex size-6 shrink-0 items-center justify-center rounded-full border border-border text-[11px] font-semibold text-foreground ${TILE[child.colour]}`}
      aria-label={`For ${child.name}`}
      title={child.name}
    >
      {child.name.slice(0, 1).toUpperCase()}
    </span>
  );
}

function ChildPicker({
  children,
  value,
  onChange,
  label = "Who it's for",
}: {
  children: Child[];
  value: string;
  onChange: (id: string) => void;
  label?: string;
}) {
  if (!children.length) return null;
  const options = [
    ...children.map((c) => ({ id: c.id, name: c.name, colour: c.colour })),
    { id: "", name: "Everyone", colour: null },
  ];
  return (
    <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={label}>
      {options.map((o) => {
        const on = value === o.id;
        return (
          <button
            key={o.id || "everyone"}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(o.id)}
            className={`min-h-9 rounded-full border px-3 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
              on
                ? `${o.colour ? TILE[o.colour] : "bg-secondary"} border-foreground/40 font-medium text-foreground`
                : "border-border bg-transparent text-muted-foreground"
            }`}
          >
            {o.name}
          </button>
        );
      })}
    </div>
  );
}

// ------------------------------------------------------------------------------------------------ check what I found
const WRONG_WORDS: [Wrong, string][] = [
  ["date", "Wrong date"],
  ["name", "Wrong name"],
  ["notReal", "Not a real thing"],
];

function CheckFound({
  family,
  onAdd,
  onSkip,
  onChild,
}: {
  family: Family;
  onAdd: (id: string) => void;
  onSkip: (id: string, wrong?: Wrong) => void;
  onChild: (id: string, childId: string) => void;
}) {
  const [asking, setAsking] = useState("");
  const ps = family.proposals;
  if (!ps.length) return null;
  return (
    <section
      aria-labelledby="check-heading"
      className="rounded-2xl bg-card shadow-[var(--shadow-elevated)]"
    >
      <div className="flex items-baseline justify-between gap-3 px-4 pt-4">
        <h2 id="check-heading" className="font-display text-lg">
          Check what I found
        </h2>
        <span className="text-sm tabular-nums text-muted-foreground">{ps.length} to check</span>
      </div>
      <ul className="divide-y divide-border">
        {ps.map((p) => (
          <li key={p.id} className="space-y-3 px-4 py-4">
            <div>
              <div className="font-medium leading-snug">{p.found.title}</div>
              <div className="text-sm text-foreground/80">
                {p.found.type === "closure" ? "Day off: " : ""}
                {whenWords(p.found)}
              </div>
              {p.found.bring && (
                <div className="text-sm text-muted-foreground">Bring {p.found.bring}</div>
              )}
            </div>
            <blockquote className="line-clamp-3 border-l-2 border-border pl-3 text-sm text-muted-foreground">
              {p.found.quote}
            </blockquote>
            <ChildPicker
              children={family.children}
              value={p.childId}
              onChange={(id) => onChild(p.id, id)}
            />
            <div className="flex gap-2">
              <Button className="h-11 flex-1 text-base" onClick={() => onAdd(p.id)}>
                Add
              </Button>
              <Button
                variant="outline"
                className="h-11 flex-1 text-base"
                onClick={() => onSkip(p.id)}
              >
                Skip
              </Button>
            </div>
            {asking === p.id ? (
              <div className="space-y-2">
                <p className="text-sm text-muted-foreground">
                  What's wrong with it? It's skipped either way. To keep it with the right details,
                  Add it, then tap it in your week to change them.
                </p>
                <div className="flex flex-wrap gap-2">
                  {WRONG_WORDS.map(([w, label]) => (
                    <button
                      key={w}
                      type="button"
                      onClick={() => {
                        setAsking("");
                        onSkip(p.id, w);
                      }}
                      className="min-h-9 rounded-full border border-border px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setAsking(p.id)}
                className="text-sm text-muted-foreground underline-offset-4 hover:underline"
              >
                Something wrong?
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

// ------------------------------------------------------------------------------------------------ the week
function ThingRow({
  t,
  child,
  onOpen,
  mark,
}: {
  t: Thing;
  child?: Child;
  onOpen: (t: Thing) => void;
  /** B4: what Today changed for this weekly thing on this day. */
  mark?: YourWeekMark;
}) {
  return (
    <li>
      <button
        type="button"
        onClick={() => onOpen(t)}
        className="flex w-full items-start gap-3 rounded-xl px-2 py-2 text-left active:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className="w-16 shrink-0 pt-0.5 text-sm tabular-nums text-muted-foreground">
          {mark?.time ? (
            <span className="font-semibold text-foreground">{clock12(mark.time)}</span>
          ) : (
            t.time || (t.type === "weekly" ? "Weekly" : "")
          )}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block leading-snug">{t.title}</span>
          {mark?.was && (
            <span className="block text-sm text-muted-foreground">Was {clock12(mark.was)}</span>
          )}
          {t.bring && <span className="block text-sm text-muted-foreground">Bring {t.bring}</span>}
        </span>
        <ChildMark child={child} />
      </button>
      {mark && (
        <Link
          to="/today"
          className="ml-[76px] block pb-2 text-sm font-medium text-[var(--brand-ink)] underline underline-offset-4"
        >
          {mark.text}
        </Link>
      )}
    </li>
  );
}

function ToDo({
  items,
  childOf,
  today,
  onDone,
  onOpen,
}: {
  items: Thing[];
  childOf: (t: Thing) => Child | undefined;
  today: string;
  onDone: (t: Thing) => void;
  onOpen: (t: Thing) => void;
}) {
  if (!items.length) return null;
  return (
    <section aria-labelledby="todo-heading" className="space-y-2">
      <h2 id="todo-heading" className="font-display text-lg">
        To do
      </h2>
      <ul className="space-y-1">
        {items.map((t) => {
          const late = t.date && t.date < today;
          return (
            <li key={t.id} className="flex items-start gap-3 rounded-xl bg-card px-3 py-3">
              <button
                type="button"
                onClick={() => onDone(t)}
                aria-label={`Mark "${t.title}" as done`}
                className="mt-0.5 size-6 shrink-0 rounded-full border-2 border-foreground/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
              <button type="button" onClick={() => onOpen(t)} className="min-w-0 flex-1 text-left">
                <span className="block leading-snug">{t.title}</span>
                <span
                  className={`block text-sm ${late ? "font-medium text-warning" : "text-muted-foreground"}`}
                >
                  {t.date ? `${late ? "Was due" : "By"} ${shortDate(t.date)}` : "No date given"}
                </span>
              </button>
              <ChildMark child={childOf(t)} />
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Week({
  family,
  today,
  childOf,
  onOpen,
  marks,
}: {
  family: Family;
  today: string;
  childOf: (t: Thing) => Child | undefined;
  onOpen: (t: Thing) => void;
  marks: Record<string, YourWeekMark>;
}) {
  const days = weekFrom(family, today);
  const tomorrow = days[1]?.date || "";
  return (
    <section aria-labelledby="week-heading" className="space-y-2">
      <h2 id="week-heading" className="font-display text-lg">
        This week
      </h2>
      <ol className="space-y-1">
        {days.map((d) => {
          const empty = !d.offs.length && !d.things.length && !d.due.length;
          return (
            <li
              key={d.date}
              className={`rounded-xl px-3 py-2 ${d.date === today ? "bg-card" : ""}`}
            >
              <div className="flex items-baseline justify-between gap-3">
                <h3 className={`text-sm ${d.date === today ? "font-semibold" : "font-medium"}`}>
                  {dayName(d.date, today, tomorrow)}
                </h3>
                {empty && <span className="text-sm text-muted-foreground">Nothing on</span>}
              </div>
              {d.offs.map((t) => (
                <p key={t.id} className="mt-1 rounded-lg bg-secondary px-2 py-1 text-sm">
                  {t.title}
                </p>
              ))}
              {(d.things.length > 0 || d.due.length > 0) && (
                <ul className="mt-1">
                  {d.things.map((t) => (
                    <ThingRow
                      key={t.id}
                      t={t}
                      child={childOf(t)}
                      onOpen={onOpen}
                      mark={t.type === "weekly" ? marks[`${t.id}@${d.date}`] : undefined}
                    />
                  ))}
                  {d.due.map((t) => (
                    <ThingRow
                      key={t.id}
                      t={{ ...t, time: "Due" }}
                      child={childOf(t)}
                      onOpen={() => onOpen(t)}
                    />
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function Later({
  items,
  childOf,
  onOpen,
}: {
  items: Thing[];
  childOf: (t: Thing) => Child | undefined;
  onOpen: (t: Thing) => void;
}) {
  if (!items.length) return null;
  return (
    <section aria-labelledby="later-heading" className="space-y-2">
      <h2 id="later-heading" className="font-display text-lg">
        Later
      </h2>
      <ul className="space-y-1">
        {items.slice(0, 12).map((t) => (
          <li key={t.id}>
            <button
              type="button"
              onClick={() => onOpen(t)}
              className="flex w-full items-start gap-3 rounded-xl px-3 py-2 text-left active:bg-secondary"
            >
              <span className="w-24 shrink-0 text-sm tabular-nums text-muted-foreground">
                {shortDate(t.date)}
              </span>
              <span className="min-w-0 flex-1 leading-snug">
                {t.type === "closure" ? `Day off: ${t.title}` : t.title}
              </span>
              <ChildMark child={childOf(t)} />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

// ------------------------------------------------------------------------------------------------ first run
function Welcome({ onDone }: { onDone: (names: string[]) => void }) {
  const [names, setNames] = useState<string[]>([""]);
  const set = (i: number, v: string) => setNames((n) => n.map((x, k) => (k === i ? v : x)));
  const filled = names.map((n) => n.trim()).filter(Boolean);
  return (
    <section className="space-y-5 rounded-2xl bg-card p-5 shadow-[var(--shadow-elevated)]">
      <div className="space-y-2">
        <h2 className="font-display text-2xl leading-tight">
          Your family's week, from the messages you get
        </h2>
        <p className="text-foreground/80">
          Share a school email, a class WhatsApp or a photo of a letter, and your phone finds the
          dates, deadlines and days off in it. You check each one before it's added.
        </p>
        <p className="text-sm text-muted-foreground">
          Everything stays on this phone. No account, and nothing is sent anywhere.{" "}
          <Link
            to="/family/privacy"
            className="font-medium text-[var(--brand-ink)] underline underline-offset-4"
          >
            How your data is kept
          </Link>
        </p>
      </div>
      <div className="space-y-3">
        <h3 className="font-medium">Who are the children?</h3>
        <p className="text-sm text-muted-foreground">
          First names help the phone tell whose thing is whose. You can add them later.
        </p>
        {names.map((n, i) => (
          <Input
            key={i}
            value={n}
            onChange={(e) => set(i, e.target.value)}
            placeholder={i === 0 ? "First child's name" : "Next child's name"}
            aria-label={`Child ${i + 1}'s first name`}
            autoComplete="off"
            autoCapitalize="words"
            className="h-11 text-base"
          />
        ))}
        {names.length < 4 && (
          <button
            type="button"
            onClick={() => setNames((n) => [...n, ""])}
            className="text-sm font-medium text-[var(--brand-ink)] underline-offset-4 hover:underline"
          >
            Add another child
          </button>
        )}
      </div>
      <div className="flex flex-col gap-2">
        <Button className="h-12 text-base" onClick={() => onDone(filled)} disabled={!filled.length}>
          Continue
        </Button>
        <Button variant="ghost" className="h-11" onClick={() => onDone([])}>
          Skip for now
        </Button>
      </div>
    </section>
  );
}

// ------------------------------------------------------------------------------------------------ sheets
function AddSheet({
  open,
  onOpenChange,
  onPhone,
  busy,
  onPaste,
  onPhoto,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onPhone: boolean;
  busy: "" | "text" | "photo";
  onPaste: (text: string) => Promise<boolean>;
  onPhoto: () => void;
}) {
  const [text, setText] = useState("");
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        className="max-h-[90dvh] overflow-y-auto rounded-t-2xl pb-[calc(env(safe-area-inset-bottom)+24px)]"
      >
        <SheetHeader className="text-left">
          <SheetTitle className="font-display text-xl">Add a message</SheetTitle>
          <SheetDescription>Read on this phone. Nothing is sent anywhere.</SheetDescription>
        </SheetHeader>
        <div className="mt-4 space-y-3">
          <label htmlFor="family-paste" className="block text-sm font-medium">
            Paste it here
          </label>
          <Textarea
            id="family-paste"
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={5}
            placeholder="A school email, a WhatsApp message or a club text"
            className="text-base"
          />
          <Button
            className="h-12 w-full text-base"
            disabled={!text.trim() || busy !== ""}
            onClick={async () => {
              if (await onPaste(text)) setText("");
            }}
          >
            <ClipboardPaste className="mr-2 size-4" aria-hidden />
            {busy === "text" ? "Reading… a few seconds" : "Find what's in it"}
          </Button>
          {onPhone && (
            <Button
              variant="outline"
              className="h-12 w-full text-base"
              disabled={busy !== ""}
              onClick={onPhoto}
            >
              <Camera className="mr-2 size-4" aria-hidden />
              {busy === "photo" ? "Reading the letter…" : "Photograph a letter"}
            </Button>
          )}
          <p className="pt-2 text-sm text-muted-foreground">
            {onPhone
              ? "Quicker: in WhatsApp, Mail or Photos, tap Share, then NeuralConnexions. It'll be waiting here."
              : "In the iPhone app you can also share messages straight from WhatsApp, Mail or Photos."}
          </p>
        </div>
      </SheetContent>
    </Sheet>
  );
}

function ThingSheet({
  thing,
  family,
  today,
  calendar,
  onClose,
  onChange,
  onFix,
  onRemove,
}: {
  thing: Thing | null;
  family: Family;
  today: string;
  calendar?: FamilyCalendarPlugin;
  onClose: () => void;
  onChange: (id: string, change: Partial<Thing>) => void;
  onFix: (id: string, change: Partial<Pick<Thing, "title" | "date" | "time" | "bring">>) => void;
  onRemove: (id: string) => void;
}) {
  const t = thing ? family.things.find((x) => x.id === thing.id) || null : null;
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState({ title: "", date: "", time: "", bring: "" });
  useEffect(() => setEditing(false), [thing?.id]);
  const [checking, setChecking] = useState(false);
  const [clash, setClash] = useState<{ ev: CalendarEvent; found: Clash[] } | null>(null);
  const ev = t && calendar ? calendarEventFor(t, family, today) : null;

  /** The phone's New Event screen, filled in; it's added only if the parent taps Add there. */
  async function openEditor(e: CalendarEvent, id: string) {
    if (!calendar) return;
    try {
      const { saved } = await calendar.add(e);
      if (saved) {
        onChange(id, { inCalendarAt: new Date().toISOString() });
        toast.success("Added to your calendar");
      }
    } catch {
      toast.error("The calendar couldn't be opened. Try again.");
    }
  }

  /** First, what's already on then: in the calendar (if the parent lets the app look) and in the family's week. */
  async function addToCalendar() {
    if (!t || !ev || !calendar) return;
    setChecking(true);
    try {
      let seen: Clash[] = [];
      if (!ev.allDay) {
        let access = (await calendar.status()).status;
        if (access === "notAsked") access = (await calendar.requestRead()).status;
        const day = ev.start.slice(0, 10);
        const { events } =
          access === "full"
            ? await calendar.eventsBetween({
                start: `${day}T00:00`,
                end: `${addDays(day, 1)}T00:00`,
              })
            : { events: [] };
        seen = clashesFor(ev, t, family, events);
      }
      if (seen.length) setClash({ ev, found: seen });
      else await openEditor(ev, t.id);
    } catch {
      await openEditor(ev, t.id); // the check is a help, not a gate
    } finally {
      setChecking(false);
    }
  }

  return (
    <Sheet open={!!t} onOpenChange={(o) => !o && onClose()}>
      <SheetContent
        side="bottom"
        className="max-h-[90dvh] overflow-y-auto rounded-t-2xl pb-[calc(env(safe-area-inset-bottom)+24px)]"
      >
        {t && (
          <>
            <SheetHeader className="text-left">
              <SheetTitle className="font-display text-xl leading-snug">{t.title}</SheetTitle>
              <SheetDescription className="text-foreground/80">
                {t.type === "closure" ? "Day off: " : ""}
                {whenWords(t)}
              </SheetDescription>
            </SheetHeader>
            <div className="mt-4 space-y-4">
              {editing ? (
                <form
                  className="space-y-3"
                  onSubmit={(e) => {
                    e.preventDefault();
                    onFix(t.id, {
                      title: draft.title,
                      time: draft.time.trim(),
                      bring: draft.bring.trim(),
                      ...(t.type !== "weekly" && draft.date ? { date: draft.date } : {}),
                    });
                    setEditing(false);
                  }}
                >
                  <label className="block space-y-1 text-sm font-medium">
                    <span>Name</span>
                    <Input
                      value={draft.title}
                      onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                      className="h-11 text-base font-normal"
                    />
                  </label>
                  {t.type !== "weekly" && (
                    <label className="block space-y-1 text-sm font-medium">
                      <span>{t.type === "forward" ? "Due" : "Date"}</span>
                      <Input
                        type="date"
                        value={draft.date}
                        onChange={(e) => setDraft({ ...draft, date: e.target.value })}
                        className="h-11 text-base font-normal"
                      />
                    </label>
                  )}
                  {t.type !== "closure" && t.type !== "forward" && (
                    <label className="block space-y-1 text-sm font-medium">
                      <span>Time</span>
                      <Input
                        value={draft.time}
                        placeholder="Such as 3.30pm or 2-4pm"
                        onChange={(e) => setDraft({ ...draft, time: e.target.value })}
                        className="h-11 text-base font-normal"
                      />
                    </label>
                  )}
                  <label className="block space-y-1 text-sm font-medium">
                    <span>What to bring</span>
                    <Input
                      value={draft.bring}
                      onChange={(e) => setDraft({ ...draft, bring: e.target.value })}
                      className="h-11 text-base font-normal"
                    />
                  </label>
                  {t.inCalendarAt && (
                    <p className="text-sm text-muted-foreground">
                      Your calendar keeps what was added before: change it there too.
                    </p>
                  )}
                  <div className="flex gap-2">
                    <Button type="submit" className="h-11 flex-1 text-base">
                      Save
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      className="h-11 flex-1 text-base"
                      onClick={() => setEditing(false)}
                    >
                      Cancel
                    </Button>
                  </div>
                </form>
              ) : (
                <>
                  {t.bring && <p>Bring {t.bring}</p>}
                  <button
                    type="button"
                    onClick={() => {
                      setDraft({ title: t.title, date: t.date, time: t.time, bring: t.bring });
                      setEditing(true);
                    }}
                    className="text-sm font-medium text-[var(--brand-ink)] underline underline-offset-4"
                  >
                    Change the details
                  </button>
                </>
              )}
              <div className="space-y-1">
                <h3 className="text-sm font-medium">From the message</h3>
                <blockquote className="border-l-2 border-border pl-3 text-sm text-muted-foreground">
                  {t.quote}
                </blockquote>
              </div>
              {family.children.length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-sm font-medium">Who it's for</h3>
                  <ChildPicker
                    children={family.children}
                    value={t.childId}
                    onChange={(id) => onChange(t.id, { childId: id })}
                  />
                </div>
              )}
              <div className="flex flex-col gap-2 pt-2">
                {ev && (
                  <>
                    <Button
                      variant={t.type === "forward" ? "outline" : "default"}
                      className="h-12 text-base"
                      disabled={checking}
                      onClick={() => void addToCalendar()}
                    >
                      <CalendarPlus className="mr-2 size-4" aria-hidden />
                      {checking
                        ? "Checking your calendar…"
                        : t.inCalendarAt
                          ? "Add to calendar again"
                          : "Add to calendar"}
                    </Button>
                    {t.inCalendarAt && (
                      <p className="text-center text-sm text-muted-foreground">
                        Added to your calendar on {shortDate(t.inCalendarAt.slice(0, 10))}
                      </p>
                    )}
                  </>
                )}
                {t.type === "forward" && (
                  <Button
                    className="h-12 text-base"
                    onClick={() => {
                      onChange(t.id, { doneAt: t.doneAt ? "" : new Date().toISOString() });
                      onClose();
                    }}
                  >
                    {t.doneAt ? "Not done yet" : "Mark as done"}
                  </Button>
                )}
                <Button
                  variant="outline"
                  className="h-12 text-base text-destructive"
                  onClick={() => {
                    onRemove(t.id);
                    onClose();
                  }}
                >
                  Remove from my week
                </Button>
              </div>
            </div>
          </>
        )}
        <AlertDialog open={!!clash} onOpenChange={(o) => !o && setClash(null)}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Already on then</AlertDialogTitle>
              <AlertDialogDescription asChild>
                <ul className="space-y-1 text-left">
                  {clash?.found.map((c, i) => (
                    <li key={i}>
                      <span className="font-medium text-foreground">{c.title}</span>, {c.when}
                      {c.from === "family" ? " (in your week)" : ""}
                    </li>
                  ))}
                </ul>
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Don't add</AlertDialogCancel>
              <AlertDialogAction
                onClick={() => {
                  const c = clash;
                  setClash(null);
                  if (c && t) void openEditor(c.ev, t.id);
                }}
              >
                Add anyway
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </SheetContent>
    </Sheet>
  );
}

function SettingsSheet({
  open,
  onOpenChange,
  family,
  modelLine,
  canHeadsUp,
  onHeadsUp,
  version,
  onAddChild,
  onRename,
  onRemoveChild,
  onForget,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  family: Family;
  modelLine: string;
  canHeadsUp: boolean;
  onHeadsUp: (on: boolean, at?: string) => void;
  version: string;
  onAddChild: (name: string) => void;
  onRename: (id: string, name: string) => void;
  onRemoveChild: (id: string) => void;
  onForget: () => void;
}) {
  const [name, setName] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [developer, setDev] = useState(() => isDeveloper());
  const taps = useRef<number[]>([]);
  const toggleDeveloper = () => {
    setDeveloper(!developer);
    setDev(!developer);
  };
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        className="max-h-[90dvh] overflow-y-auto rounded-t-2xl pb-[calc(env(safe-area-inset-bottom)+24px)]"
      >
        <SheetHeader className="text-left">
          <SheetTitle className="font-display text-xl">Settings</SheetTitle>
          <SheetDescription>{modelLine}</SheetDescription>
        </SheetHeader>
        <div className="mt-5 space-y-6">
          <section className="space-y-3">
            <h3 className="font-medium">Children</h3>
            {family.children.map((c) => (
              <div key={c.id} className="flex items-center gap-2">
                <ChildMark child={c} />
                <Input
                  defaultValue={c.name}
                  aria-label={`${c.name}'s name`}
                  onBlur={(e) => onRename(c.id, e.target.value)}
                  className="h-11 flex-1 text-base"
                />
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-11 px-3"
                  aria-label={`Take ${c.name} off`}
                  onClick={() => onRemoveChild(c.id)}
                >
                  <X className="size-4" aria-hidden />
                </Button>
              </div>
            ))}
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                onAddChild(name);
                setName("");
              }}
            >
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Add a child's first name"
                aria-label="Add a child's first name"
                autoCapitalize="words"
                className="h-11 flex-1 text-base"
              />
              <Button type="submit" variant="outline" className="h-11" disabled={!name.trim()}>
                Add
              </Button>
            </form>
          </section>

          {canHeadsUp && (
            <section className="space-y-3">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <h3 className="font-medium" id="headsup-label">
                    Evening heads-up
                  </h3>
                  <p className="text-sm text-muted-foreground">
                    The evening before, your phone tells you what's on and what to bring.
                  </p>
                </div>
                <Switch
                  aria-labelledby="headsup-label"
                  checked={family.headsUp.on}
                  onCheckedChange={(on) => onHeadsUp(on)}
                />
              </div>
              {family.headsUp.on && (
                <label className="flex items-center justify-between gap-4 text-sm">
                  <span>At</span>
                  <select
                    value={family.headsUp.at}
                    onChange={(e) => onHeadsUp(true, e.target.value)}
                    className="h-11 rounded-md border border-input bg-background px-3 text-base"
                  >
                    {HEADS_UP_TIMES.map((at) => (
                      <option key={at} value={at}>
                        {clock(`2000-01-01T${at}`)}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </section>
          )}

          <HowItsGoing family={family} version={version} />

          <section className="space-y-2">
            <h3 className="font-medium">Your data</h3>
            <p className="text-sm text-muted-foreground">
              Your week is kept only on this phone. Deleting the app deletes it too.{" "}
              <Link
                to="/family/privacy"
                className="font-medium text-[var(--brand-ink)] underline underline-offset-4"
              >
                How your data is kept
              </Link>
            </p>
            <Button
              variant="outline"
              className="h-11 w-full text-destructive"
              onClick={() => setConfirm(true)}
            >
              Delete everything on this phone
            </Button>
          </section>

          {developer ? (
            <section className="space-y-2">
              <h3 className="font-medium">Developer options</h3>
              <p className="text-sm text-muted-foreground">
                For the founder's own checks, with made-up data. Not part of the pilot.
              </p>
              <div className="flex flex-col gap-1 text-sm">
                <Link
                  to="/workspace/reader"
                  className="py-2 font-medium text-[var(--brand-ink)] underline-offset-4 hover:underline"
                >
                  Check the message reader (needs an account in the earlier app)
                </Link>
                <Link
                  to="/labs/offline-proof"
                  className="py-2 font-medium text-[var(--brand-ink)] underline-offset-4 hover:underline"
                >
                  Offline proof (made-up data)
                </Link>
              </div>
              <Button variant="outline" className="h-11 w-full" onClick={() => toggleDeveloper()}>
                Turn off developer options
              </Button>
            </section>
          ) : null}

          <button
            type="button"
            className="block w-full py-2 text-center text-xs text-muted-foreground"
            onClick={() => {
              const r = tapVersion(taps.current, Date.now());
              taps.current = r.taps;
              if (r.toggle) toggleDeveloper();
            }}
          >
            Version {version || "web"}
          </button>
          <p className="sr-only" aria-live="polite">
            {developer ? "Developer options are on" : ""}
          </p>
        </div>

        <AlertDialog open={confirm} onOpenChange={setConfirm}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete everything?</AlertDialogTitle>
              <AlertDialogDescription>
                Your children's names, your week and anything waiting to be checked are removed from
                this phone. This can't be undone.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Keep it</AlertDialogCancel>
              <AlertDialogAction
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                onClick={onForget}
              >
                Delete everything
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </SheetContent>
    </Sheet>
  );
}

/** "Was this right?" as numbers, which the parent can send to whoever invited them to test. */
function HowItsGoing({ family, version }: { family: Family; version: string }) {
  const t = family.tally;
  if (!t.read && !t.failed) return null;
  const wrong = t.wrong.date + t.wrong.name + t.wrong.notReal;
  async function share() {
    const text = tallyText(t, version);
    try {
      if (navigator.share) {
        await navigator.share({ text });
        return;
      }
    } catch (e) {
      if ((e as Error)?.name === "AbortError") return; // closed the share sheet
    }
    try {
      await navigator.clipboard.writeText(text);
      toast.success("Copied. Paste it into a message to send it.");
    } catch {
      toast.error("Couldn't copy it on this phone.");
    }
  }
  return (
    <section className="space-y-2">
      <h3 className="font-medium">How it's going</h3>
      <p className="text-sm text-muted-foreground">
        {t.read} {t.read === 1 ? "message" : "messages"} read, {t.found} things found: {t.added}{" "}
        added, {t.skipped} skipped, {wrong} wrong, {t.missed} missed.
      </p>
      <p className="text-sm text-muted-foreground">
        Just these numbers: no names, messages or what was found. They're sent only if you share
        them.
      </p>
      <Button variant="outline" className="h-11 w-full" onClick={() => void share()}>
        Share these numbers
      </Button>
    </section>
  );
}

const HEADS_UP_TIMES = [
  "17:00",
  "17:30",
  "18:00",
  "18:30",
  "19:00",
  "19:30",
  "20:00",
  "20:30",
  "21:00",
];

function HeadsUpOffer({ at, onYes, onNo }: { at: string; onYes: () => void; onNo: () => void }) {
  return (
    <section aria-labelledby="offer-heading" className="space-y-3 rounded-2xl bg-card p-4">
      <h2 id="offer-heading" className="font-display text-lg">
        A heads-up the evening before?
      </h2>
      <p className="text-foreground/80">
        At {clock(`2000-01-01T${at}`)}, your phone can tell you what's on tomorrow and what to
        bring. You can change the time in Settings.
      </p>
      <div className="flex gap-2">
        <Button className="h-11 flex-1" onClick={onYes}>
          Turn on
        </Button>
        <Button variant="outline" className="h-11 flex-1" onClick={onNo}>
          Not now
        </Button>
      </div>
    </section>
  );
}

// ------------------------------------------------------------------------------------------------ the page
async function isNativeApp(): Promise<boolean> {
  try {
    const { Capacitor } = await import("@capacitor/core");
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

function FamilyPage() {
  const [family, setFamily] = useState<Family | null>(null);
  const { user } = useAuth();
  const [todayState, setTodayState] = useState<PilotState | null>(null);
  // B4: read Today's own store whenever Your week is shown, so a change made in Today shows here too.
  useEffect(() => {
    let live = true;
    const load = async () => {
      const d = await todayDevice();
      const r = await openSpace(d, contextFor(user?.id));
      if (live) setTodayState(r.error ? null : r.state);
    };
    void load();
    const onShow = () => {
      if (document.visibilityState === "visible") void load();
    };
    document.addEventListener("visibilitychange", onShow);
    return () => {
      live = false;
      document.removeEventListener("visibilitychange", onShow);
    };
  }, [user?.id]);
  const [today, setToday] = useState("");
  const [plugins, setPlugins] = useState<NativePlugins>({});
  const [onPhone, setOnPhone] = useState(false);
  const [model, setModel] = useState<{ call: ModelCall | null; reason: string } | null>(null);
  const [busy, setBusy] = useState<"" | "text" | "photo">("");
  const [adding, setAdding] = useState(false);
  const [settings, setSettings] = useState(false);
  const [open, setOpen] = useState<Thing | null>(null);
  const [own, setOwn] = useState<FamilyPlugins>({});
  const [version, setVersion] = useState("");
  const [who, setWho] = useState(""); // whose week is shown: "" for everyone
  const reading = useRef(false);
  const latest = useRef<Family | null>(null);

  /** Every change: applied at once (so several in a row build on each other), saved, then shown. */
  const change = useCallback((fn: (f: Family) => Family): Family => {
    const next = fn(latest.current || emptyFamily());
    latest.current = next;
    saveFamily(next);
    setFamily(next);
    return next;
  }, []);

  useEffect(() => {
    const t = todayHere();
    setToday(t);
    change(() => tidy(loadFamily(), t));
    let alive = true;
    void (async () => {
      const native = await isNativeApp();
      const p = await nativePlugins();
      const m = await appleModel(p);
      const fp = await familyPlugins();
      const v = native
        ? await import("@capacitor/app")
            .then(({ App }) => App.getInfo())
            .then((i) => `${i.version} (${i.build})`)
            .catch(() => "")
        : "";
      if (!alive) return;
      setOwn(fp);
      setVersion(v);
      setOnPhone(native);
      setPlugins(p);
      setModel({ call: m.model, reason: m.reason });
    })();
    return () => {
      alive = false;
    };
  }, [change]);

  const ready = !!family;
  const ask = useCallback(
    () => ({
      today: todayHere(),
      children: (family?.children || []).map((c) => c.name),
      model: model?.call ?? null,
    }),
    [family?.children, model],
  );

  /** What the reader found, into "Check what I found", with a word on how it went. */
  const offer = useCallback(
    (r: ReadOne, source: Source, quiet = false): boolean => {
      if (r.error) {
        change((f) => noteRead(f, { usedModel: false, found: 0, failed: true }, todayHere()));
        toast.error(r.error);
        return false;
      }
      let offered = 0,
        already = 0;
      change((f) => {
        const p = propose(f, r.items, source);
        offered = p.offered;
        already = p.already;
        return noteRead(p.family, { usedModel: r.usedModel, found: r.items.length }, todayHere());
      });
      // "Was this right?" for the whole message: a quick way to say the phone missed something.
      const missed = {
        label: "Missed something?",
        onClick: () => {
          change(noteMissed);
          toast("Thanks. Noted on this phone.");
        },
      };
      if (offered)
        toast.success(
          offered === 1 ? "Found 1 thing to check" : `Found ${offered} things to check`,
          {
            action: missed,
          },
        );
      else if (!quiet)
        toast(
          already
            ? "You've already got everything in that one"
            : "Nothing with a date or a deadline in that one",
          already ? undefined : { action: missed },
        );
      return true;
    },
    [change],
  );

  // What other apps shared: read, offered, then the shared message itself is removed from the phone.
  const takeShared = useCallback(async () => {
    if (!plugins.SharedInbox || !model || !ready || reading.current) return;
    reading.current = true;
    try {
      const shared = await readShared(plugins, ask());
      if (!shared.length) return;
      for (const s of shared) offer(s, "shared", true);
      await forgetShared(
        plugins,
        shared.map((s) => s.id),
      );
    } finally {
      reading.current = false;
    }
  }, [plugins, model, ready, ask, offer]);

  useEffect(() => {
    void takeShared();
    const onVisible = () => {
      if (document.visibilityState === "visible") {
        setToday(todayHere());
        void takeShared();
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [takeShared]);

  // The phone's heads-ups follow the family's things: set again, a moment after each change.
  useEffect(() => {
    if (!own.HeadsUp || !family) return;
    const f = family;
    const timer = setTimeout(() => void syncHeadsUps(own.HeadsUp, f), 400);
    return () => clearTimeout(timer);
  }, [own.HeadsUp, family]);

  async function setHeadsUp(on: boolean, at?: string) {
    if (on && own.HeadsUp) {
      let status = "denied";
      try {
        status = (await own.HeadsUp.status()).status;
        if (status === "notAsked") status = (await own.HeadsUp.request()).status;
      } catch {
        /* treated as not allowed */
      }
      if (status !== "allowed") {
        change((f) => ({ ...f, headsUpAsked: true }));
        toast.error(
          "Notifications are off for NeuralConnexions. Turn them on in the iPhone's Settings, then try again.",
        );
        return;
      }
    }
    const next = change((f) => ({
      ...f,
      headsUp: { on, at: at ?? f.headsUp.at },
      headsUpAsked: true,
    }));
    if (on && !at) toast.success(`Heads-ups on, at ${clock(`2000-01-01T${next.headsUp.at}`)}`);
  }

  async function readPasted(text: string): Promise<boolean> {
    setBusy("text");
    try {
      const ok = offer(await readText(text, ask()), "paste");
      if (ok) setAdding(false);
      return ok;
    } finally {
      setBusy("");
    }
  }

  async function readPhoto() {
    setBusy("photo");
    try {
      const { Camera, CameraResultType, CameraSource } = await import("@capacitor/camera");
      const photo = await Camera.getPhoto({
        resultType: CameraResultType.Uri,
        source: CameraSource.Prompt,
        quality: 90,
        correctOrientation: true,
      });
      if (!photo.path) {
        toast.error("Couldn't open that photo.");
        return;
      }
      if (offer(await readLetter(plugins, photo.path, ask()), "photo")) setAdding(false);
    } catch {
      // Closing the camera or the photo picker isn't an error.
    } finally {
      setBusy("");
    }
  }

  if (!family || !today) {
    return <div className="min-h-dvh bg-background" aria-busy="true" />;
  }

  const childOf = (t: { childId: string }) => family.children.find((c) => c.id === t.childId);
  // One child's week: their things and the whole family's.
  const shown =
    who && family.children.some((c) => c.id === who)
      ? { ...family, things: family.things.filter((t) => t.childId === who || t.childId === "") }
      : family;
  const todo = toDo(shown);
  const modelLine = !model
    ? "Checking this phone…"
    : model.call
      ? "Messages are read by Apple's model, on this iPhone."
      : onPhone
        ? `${model.reason} Until then, the phone uses its simpler reader.`
        : "In a web browser the phone uses its simpler reader. The iPhone app reads with Apple's model.";

  return (
    <div className="min-h-dvh bg-background text-foreground">
      <div className="mx-auto max-w-md px-4 pb-[calc(env(safe-area-inset-bottom)+112px)] pt-[calc(env(safe-area-inset-top)+16px)]">
        <header className="mb-6 flex items-start justify-between gap-3">
          <div>
            <p className="text-sm text-muted-foreground">{greeting(new Date())}</p>
            <h1 className="font-display text-[28px] leading-tight">{longDate(today)}</h1>
          </div>
          {family.setupDone && (
            <div className="flex items-center gap-1">
              <Link
                to="/today"
                className="flex h-11 items-center rounded-full px-3 text-sm font-medium text-[var(--brand-ink)] underline-offset-4 hover:underline"
              >
                Today
              </Link>
              <Button
                variant="ghost"
                size="sm"
                className="size-11 rounded-full p-0"
                aria-label="Settings"
                onClick={() => setSettings(true)}
              >
                <Settings className="size-5" aria-hidden />
              </Button>
            </div>
          )}
        </header>

        {!family.setupDone ? (
          <Welcome
            onDone={(names) => change((f) => ({ ...names.reduce(addChild, f), setupDone: true }))}
          />
        ) : (
          <div className="space-y-8">
            <CheckFound
              family={family}
              onAdd={(id) => change((f) => keep(f, id))}
              onSkip={(id, wrong) => change((f) => skip(f, id, wrong))}
              onChild={(id, childId) => change((f) => setProposalChild(f, id, childId))}
            />
            {own.HeadsUp &&
              family.things.length > 0 &&
              !family.headsUpAsked &&
              !family.headsUp.on && (
                <HeadsUpOffer
                  at={family.headsUp.at}
                  onYes={() => void setHeadsUp(true)}
                  onNo={() => change((f) => ({ ...f, headsUpAsked: true }))}
                />
              )}
            {!family.things.length && !family.proposals.length && (
              <section className="space-y-2 rounded-2xl bg-card p-5">
                <h2 className="font-display text-lg">Add your first message</h2>
                <p className="text-foreground/80">
                  {onPhone
                    ? "In WhatsApp, Mail or Photos, tap Share, then NeuralConnexions. Or tap Add a message below to paste one or photograph a letter."
                    : "Tap Add a message below and paste a school email, a class WhatsApp or a club text."}
                </p>
              </section>
            )}
            {family.children.length > 1 && family.things.length > 0 && (
              <ChildPicker
                children={family.children}
                value={who}
                onChange={setWho}
                label="Whose week to show"
              />
            )}
            <ToDo
              items={todo}
              childOf={childOf}
              today={today}
              onOpen={setOpen}
              onDone={(t) => {
                change((f) => updateThing(f, t.id, { doneAt: new Date().toISOString() }));
                toast("Done", {
                  action: {
                    label: "Undo",
                    onClick: () => change((f) => updateThing(f, t.id, { doneAt: "" })),
                  },
                });
              }}
            />
            {family.things.length > 0 && (
              <Week
                family={shown}
                today={today}
                childOf={childOf}
                onOpen={setOpen}
                marks={todayState && today ? yourWeekMarks(todayState, today) : {}}
              />
            )}
            <Later items={later(shown, today)} childOf={childOf} onOpen={setOpen} />
          </div>
        )}
      </div>

      {family.setupDone && (
        <div className="fixed inset-x-0 bottom-0 border-t border-border bg-background/90 px-4 pb-[calc(env(safe-area-inset-bottom)+12px)] pt-3 backdrop-blur">
          <div className="mx-auto max-w-md">
            <Button className="h-12 w-full text-base" onClick={() => setAdding(true)}>
              <Plus className="mr-2 size-5" aria-hidden /> Add a message
            </Button>
          </div>
        </div>
      )}

      <AddSheet
        open={adding}
        onOpenChange={setAdding}
        onPhone={onPhone}
        busy={busy}
        onPaste={readPasted}
        onPhoto={() => void readPhoto()}
      />
      <ThingSheet
        thing={open}
        family={family}
        today={today}
        calendar={own.FamilyCalendar}
        onClose={() => setOpen(null)}
        onChange={(id, c) => change((f) => updateThing(f, id, c))}
        onFix={(id, c) => {
          change((f) => changeThing(f, id, c));
          toast.success("Changed");
        }}
        onRemove={(id) => change((f) => removeThing(f, id))}
      />
      <SettingsSheet
        open={settings}
        onOpenChange={setSettings}
        family={family}
        modelLine={modelLine}
        canHeadsUp={!!own.HeadsUp}
        version={version}
        onHeadsUp={(on, at) => void setHeadsUp(on, at)}
        onAddChild={(n) => change((f) => addChild(f, n))}
        onRename={(id, n) => change((f) => renameChild(f, id, n))}
        onRemoveChild={(id) => change((f) => removeChild(f, id))}
        onForget={() => {
          change(() => emptyFamily());
          setSettings(false);
        }}
      />
    </div>
  );
}
