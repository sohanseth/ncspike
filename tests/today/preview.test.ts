import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { FIXTURE_05, type OccurrenceView, type TodayView } from "@/lib/today/contract-v1";
import { DecisionCard } from "@/components/today/DecisionCard";
import { FIXTURE_05_ACTIVITY_FULL, FIXTURE_05_CORRECTION } from "@/lib/today/contract-v1";
import {
  PREVIEW_ONLY,
  PREVIEW_STATES,
  READ_NOTES,
  actionLabel,
  activityFor,
  activityTabFor,
  busyLine,
  calendarScopeLine,
  cardCopy,
  clock,
  deadlineReminderText,
  nextState,
  noticeFor,
  primaryAction,
  shownActions,
  sourceHealthText,
  weekFor,
  when,
} from "@/lib/today/preview";
import { correctionProblem } from "@/components/today/TodaySheets";

const states = Object.entries(PREVIEW_STATES) as [string, TodayView][];
const withLead = states.filter(([, v]) => v.lead) as [string, TodayView & { lead: OccurrenceView }][];
const card = (v: TodayView & { lead: OccurrenceView }) => renderToStaticMarkup(createElement(DecisionCard, { lead: v.lead, zone: v, onAction: () => {} }));
const buttons = (html: string) => [...html.matchAll(/<button[^>]*>(.*?)<\/button>/g)].map((m) => (m[1] ?? "").replace(/<[^>]+>/g, "").replace(/&#x27;/g, "'").trim());

describe("Today preview rules", () => {
  it("shows the new time first and the old time beneath it", () => {
    const html = card(FIXTURE_05.urgent as TodayView & { lead: OccurrenceView });
    expect(html).toContain("Maya&#x27;s pickup moved to 3:15 pm");
    expect(html).toContain("was 4:00 pm");
    expect(html).toContain("previously 4:00 pm");
    expect(clock("16:00")).toBe("4:00 pm");
    expect(when("2027-01-11T17:40:00Z", { timeZone: "Europe/London", today: "2027-01-12" })).toBe("Mon 11 Jan, 5:40 pm");
  });

  it.each(withLead)("%s: offers exactly the actions the contract lists", (_key, v) => {
    const primary = primaryAction(v.lead);
    const expected = shownActions(v.lead).map((a) => a.disabledReason ?? actionLabel(a, v.lead, a === primary)).sort();
    expect(expected).not.toContain("Edit wording"); // not built anywhere, so never offered
    expect(buttons(card(v)).sort()).toEqual(expected);
  });

  it("shows a disabled action with its reason and never as the primary", () => {
    const v = FIXTURE_05.uncertain as TodayView & { lead: OccurrenceView };
    const html = card(v);
    expect(html).toMatch(/<button[^>]*aria-disabled="true"[^>]*>Set the date first<\/button>/);
    expect(html).not.toMatch(/<button[^>]* disabled=""/); // stays reachable by keyboard and screen reader
    expect(primaryAction(v.lead)?.kind).toBe("open_source");
    expect(html).toContain("may have moved to 3:15 pm");
    expect(html).toContain("date uncertain");
    expect(html).toContain("The message doesn&#x27;t say which day.");
  });

  it.each(withLead)("%s: the busy line appears only with busyUntil, and nobody is called free or suggested", (_key, v) => {
    const html = card(v);
    expect(html.includes("busy until")).toBe(v.lead.calendar.busyUntil !== null);
    expect(html).not.toMatch(/\b(free|available|could collect|ask )\b/i);
  });

  it.each(states)("%s: never claims a message was sent, delivered or accepted", (_key, v) => {
    const text = [v.lead ? card(v as TodayView & { lead: OccurrenceView }) : "", noticeFor(v).headline, ...noticeFor(v).lines].join(" ");
    expect(text).not.toMatch(/\b(sent|delivered|accepted|collected by)\b/i);
  });

  it("warns about the overlap before and after the parent chooses to collect", () => {
    expect(busyLine(FIXTURE_05.urgent.lead!)).toEqual({ text: "You're busy until 3:45 pm. That overlaps 3:15 pm.", overlap: true });
    const html = card(FIXTURE_05.resolved as TodayView & { lead: OccurrenceView });
    expect(html).toContain("You&#x27;re collecting Maya at 3:15 pm");
    expect(html).toContain("Overlap warning");
    expect(html).toContain("I can&#x27;t see whether Maya is collected.");
  });

  it("shows the draft text exactly and says delivery is unknown after sharing", () => {
    expect(card(FIXTURE_05.draftPrepared as never)).toContain(`<blockquote`);
    expect(card(FIXTURE_05.draftPrepared as never)).toContain(">Maya needs collecting at 3:15 pm today from Oakfield Primary, main gate.</blockquote>");
    expect(cardCopy(FIXTURE_05.handedToShare.lead!, FIXTURE_05.handedToShare).lines[0]).toMatch(/^Delivery is unknown\./);
  });

  it("shows a manual check as the parent's own note and a newer notice as waiting for review", () => {
    expect(cardCopy(FIXTURE_05.manuallyChecked.lead!, FIXTURE_05.manuallyChecked).lines[0]).toBe("You noted at 12:04 pm: Alex agreed.");
    expect(cardCopy(FIXTURE_05.changedAgain.lead!, FIXTURE_05.changedAgain).headline).toBe("Changed again: 3:30 pm (was 3:15 pm)");
    expect(primaryAction(FIXTURE_05.changedAgain.lead!)?.kind).toBe("review_revision");
  });

  it("says quiet only on a quiet day and uses the phone-only wording otherwise", () => {
    for (const [key, v] of states) {
      if (v.lead) continue;
      expect(noticeFor(v).headline === "Nothing has changed today", key).toBe(v.dayState === "quiet");
    }
    expect(noticeFor(FIXTURE_05.manual).headline).toBe("Nothing you've added changes today.");
    expect(noticeFor(FIXTURE_05.disconnected).agendaLabel).toBeNull();
    expect(noticeFor(FIXTURE_05.unknown).agendaLabel).toBe("Last known");
  });

  it("moves only to states the fixture has, and nowhere for other occurrences", () => {
    const maya = FIXTURE_05.urgent.lead!;
    expect(nextState("prepare_draft", maya)).toBe("draftPrepared");
    expect(nextState("share_draft", maya)).toBe("handedToShare");
    expect(nextState("confirm_self", maya)).toBe("resolved");
    expect(nextState("record_check", maya)).toBe("manuallyChecked");
    expect(nextState("undo", maya)).toBe("urgent");
    expect(nextState("review_revision", maya)).toBe("urgent");
    expect(nextState("dismiss", maya)).toBeNull();
    expect(nextState("confirm_self", FIXTURE_05.solo.lead!)).toBeNull();
  });

  it("keeps Today, Week and Activity on the same rows", () => {
    for (const [key, v] of states) {
      const today = weekFor(v).find((b) => b.kind === "day" && b.date === v.today);
      expect(today && today.kind === "day" ? today.rows : [], key).toEqual(v.agenda);
    }
    expect(activityFor(FIXTURE_05.handedToShare).map((e) => e.kind)).toEqual(["handed_to_share", "draft_prepared", "notice_added"]);
    expect(activityFor(FIXTURE_05.quiet)).toEqual([]);
    expect(activityFor(PREVIEW_STATES["duplicate"]!)[0]?.kind).toBe("duplicate_ignored");
    expect(activityTabFor(FIXTURE_05.busyDay)).toBe(FIXTURE_05_ACTIVITY_FULL.entries);
    expect(activityTabFor(FIXTURE_05.urgent)).toEqual(activityFor(FIXTURE_05.urgent));
  });

  it("never tells a phone-only parent to connect a source, and keeps quiet, stale and no-connection apart", () => {
    const d = noticeFor(FIXTURE_05.disconnected);
    expect(d.headline).toBe("No messages added yet");
    expect([d.headline, ...d.lines].join(" ")).not.toMatch(/connect/i);
    const headlines = (["quiet", "manual", "unknown", "disconnected"] as const).map((k) => noticeFor(FIXTURE_05[k]).headline);
    expect(new Set(headlines).size).toBe(4);
    expect(noticeFor(FIXTURE_05.unknown).lines.at(-1)).toBe("What's below is the last I knew, not today's news.");
    const lost: TodayView = { ...FIXTURE_05.unknown, dayState: "disconnected", sources: FIXTURE_05.unknown.sources.map((s) => ({ ...s, state: "disconnected" as const })) };
    expect(noticeFor(lost).headline).toBe("Your Mac isn't connected");
    expect(sourceHealthText(FIXTURE_05.manual.sources[0]!, FIXTURE_05.manual)).toMatch(/^Messages you add\. I check nothing myself\./);
  });

  it("keeps the preview-only states out of the contract's wording and never blocks when the model is unavailable", () => {
    expect(Object.keys(PREVIEW_ONLY).filter((k) => k in FIXTURE_05)).toEqual([]);
    expect(READ_NOTES.modelUnavailable.blocking).toBe(false);
    expect(PREVIEW_ONLY["modelUnavailable"]?.view.lead).toBe(FIXTURE_05.urgent.lead); // the rules still read it: the card is there
    expect(READ_NOTES.modelUnavailable.headline).toBe("Read with the built-in rules only");
    expect(READ_NOTES.unreadable.lines).toContain("Nothing was added or changed.");
    expect(PREVIEW_ONLY["firstUse"]?.view.sources).toEqual([]); // first value needs no account or connection
  });

  it("explains what the calendar was read for only where a busy line or its absence matters", () => {
    expect(calendarScopeLine(FIXTURE_05.urgent.lead!, FIXTURE_05.urgent)).toMatch(/busy times only, never what the events are\.$/);
    expect(calendarScopeLine(FIXTURE_05.solo.lead!, FIXTURE_05.solo)).toBe("I haven't got your calendar, so I can't tell whether this overlaps anything.");
    expect(calendarScopeLine(FIXTURE_05.staleCalendar.lead!, FIXTURE_05.staleCalendar)).toBeNull(); // the stale line already says it
  });

  it("says plainly when a deadline has no reminder and why", () => {
    const [form, pay, book] = FIXTURE_05.busyDay.deadlines;
    expect(deadlineReminderText(form!, FIXTURE_05.busyDay)).toBe("Reminder set for Thu 14 Jan, 7:00 pm");
    expect(deadlineReminderText(pay!, FIXTURE_05.busyDay)).toBe("No reminder: notifications are off for this app");
    expect(deadlineReminderText(book!, FIXTURE_05.busyDay)).toBe("No reminder");
  });

  it("applies the contract's rules to a correction", () => {
    const field = (name: string) => FIXTURE_05_CORRECTION.fields.find((f) => f.field === name)!;
    const today = FIXTURE_05_CORRECTION.today;
    expect(correctionProblem(field("time"), "", today)).toBe("Time is needed.");
    expect(correctionProblem(field("time"), "25:00", today)).not.toBeNull();
    expect(correctionProblem(field("time"), "15:30", today)).toBeNull();
    expect(correctionProblem(field("date"), "2028-01-13", today)).toBe("Choose a date within a year of today.");
    expect(correctionProblem(field("date"), "2027-01-19", today)).toBeNull();
    expect(correctionProblem(field("person"), "", today)).toBeNull(); // optional: nobody in particular
    expect(correctionProblem(field("person"), "Sam", today)).toBe("Choose one from the list.");
    expect(correctionProblem(field("place"), "x".repeat(81), today)).toBe("Place can be 80 characters at most.");
  });
});
