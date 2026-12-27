// The Today contract's own rules, checked on every fixture state (Claude Code; the screens have their own tests).
import { describe, expect, it } from "vitest";
import {
  FIXTURE_05,
  FIXTURE_05_ACTIVITY_FULL,
  FIXTURE_05_CORRECTION,
  FIXTURE_05_WEEK,
  type OccurrenceView,
  type TodayView,
} from "@/lib/today/contract-v1";

const states = Object.entries(FIXTURE_05) as [string, TodayView][];
const items = (v: TodayView): OccurrenceView[] => [...(v.lead ? [v.lead] : []), ...v.alsoUrgent];
const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

describe("Today contract, fixture 05", () => {
  it.each(states)("%s: made-up data, labelled as such", (_k, v) => {
    expect(v.simulated).toBe(true);
    expect(v.timeZone).toBe("Europe/London");
  });

  it.each(states)(
    "%s: quiet only with fresh connected sources; a phone-only day is 'manual'",
    (_k, v) => {
      if (v.dayState === "quiet") {
        expect(v.sources.length).toBeGreaterThan(0);
        for (const s of v.sources) expect([s.mode, s.state]).toEqual(["connected", "fresh"]);
      }
      if (v.sources.length && v.sources.every((s) => s.mode === "manual"))
        expect(v.dayState).not.toBe("quiet");
    },
  );

  it.each(states)(
    "%s: page actions: Add a message always; connections only with a connected source",
    (_k, v) => {
      expect(v.pageActions).toContain("add_message");
      expect(v.pageActions.includes("open_connections")).toBe(
        v.sources.some((s) => s.mode === "connected" && s.state !== "fresh"),
      );
    },
  );

  it.each(states)(
    "%s: the busy line only from a granted calendar read after the message",
    (_k, v) => {
      for (const o of items(v)) {
        if (o.calendar.busyUntil) {
          expect(o.calendar.access).toBe("granted");
          expect(o.calendar.checkedAt! >= o.source.addedAt).toBe(true);
        }
      }
    },
  );

  it.each(states)("%s: uncertainty blocks a message and sits on a named field", (_k, v) => {
    for (const o of items(v)) {
      for (const [field, u] of Object.entries(o.uncertain)) {
        expect(["date", "time", "place", "person", "title"]).toContain(field);
        expect(u?.why.length).toBeGreaterThan(0);
        const draft = o.actions.find((a) => a.kind === "prepare_draft");
        expect(!draft || !!draft.disabledReason).toBe(true);
      }
    }
    for (const r of v.review) {
      if (r.uncertain.date) expect(r.actions).not.toContain("add");
    }
  });

  it.each(states)("%s: a draft holds only the approved name, time, day and place", (_k, v) => {
    for (const o of items(v)) {
      if (!o.draft.text) continue;
      const t = o.draft.text.toLowerCase();
      expect(t).toContain(o.shareName!.toLowerCase());
      expect(t).toMatch(/\d{1,2}:\d{2} (am|pm)/);
      expect(t).not.toMatch(/busy|calendar|drama|cancel|club|alex/);
      expect(t).not.toContain((o.reason ?? "@@").toLowerCase().replace(/\.$/, ""));
    }
  });

  it.each(states)(
    "%s: never sent, delivered, accepted or collected; checks are the parent's own words",
    (_k, v) => {
      for (const o of items(v)) {
        expect(
          o.draft.shareOutcome === null || ["unknown", "cancelled"].includes(o.draft.shareOutcome),
        ).toBe(true);
        expect(o.resolution.collection).toBe("unknown");
        if (o.manualCheck) expect(o.manualCheck.provenance).toBe("parent_statement");
        if (o.resolution.choice === "arranged") expect(o.resolution.basis).toBe("your_note");
      }
      expect(JSON.stringify(v)).not.toMatch(/suggest|could collect|is free/i);
    },
  );

  it.each(states)("%s: every action is for the current revision; the change adds up", (_k, v) => {
    for (const o of items(v)) {
      for (const a of o.actions) expect(a.expectedRevision).toBe(o.revision);
      const c = o.change;
      if (c?.before?.time && c.after?.time)
        expect(minutes(c.before.time) - minutes(c.after.time)).toBe(c.minutesEarlier);
      for (const r of o.reminders)
        if (r.forRevision !== null && r.state === "scheduled")
          expect(r.forRevision).toBe(o.revision);
      for (const k of o.corrections) expect(k.revision).toBeLessThanOrEqual(o.revision);
    }
  });

  it("only today changes: next Tuesday is the same series, untouched", () => {
    const rows = FIXTURE_05_WEEK.days.flatMap((d) => d.rows);
    const today = rows.find((r) => r.occurrenceId === "maya-drama@2027-01-12")!;
    const next = rows.find((r) => r.occurrenceId === "maya-drama@2027-01-19")!;
    expect(today.seriesId).toBe(next.seriesId);
    expect([today.revision, today.changed, today.slot.time]).toEqual([2, true, "15:15"]);
    expect([next.revision, next.changed, next.slot.time]).toEqual([1, false, "16:00"]);
    expect(FIXTURE_05_CORRECTION.defaultScope).toBe("occurrence");
  });

  it("Activity covers duplicates, corrections, sharing, follow-up, checks, decisions and Undo, newest first", () => {
    const kinds = new Set(FIXTURE_05_ACTIVITY_FULL.entries.map((e) => e.kind));
    for (const k of [
      "duplicate_ignored",
      "corrected",
      "draft_prepared",
      "handed_to_share",
      "reminder_scheduled",
      "reminder_cancelled",
      "manual_check",
      "decided",
      "undone",
      "revision_received",
      "notice_added",
    ] as const)
      expect(kinds.has(k), k).toBe(true);
    const times = FIXTURE_05_ACTIVITY_FULL.entries.map((e) => e.at);
    expect([...times].sort().reverse()).toEqual(times);
    for (const e of FIXTURE_05_ACTIVITY_FULL.entries)
      expect(e.summary).not.toContain("Please collect children"); // never the message's text
  });

  it("deadlines say plainly whether a reminder is set", () => {
    const states = FIXTURE_05.busyDay.deadlines.map((d) => d.reminder.state);
    expect(states).toEqual(["scheduled", "not_permitted", "none"]);
    for (const d of FIXTURE_05.busyDay.deadlines)
      if (d.reminder.state !== "scheduled") expect(d.reminder.at).toBeNull();
  });
});
