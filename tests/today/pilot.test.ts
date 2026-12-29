// Assignment 06: the single-adult pilot, through the real reader, store, action service and views. Brief 05's
// scenario at its own clock (Tuesday 12 January 2027, 8:20 am, Europe/London). Made-up data only.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { findInMessage } from "@/lib/reader/family-engine";
import type { Intent } from "@/lib/today/contract-v1";
import {
  EXAMPLE_CORRECTION,
  EXAMPLE_NOTICE,
  addMessage,
  applyIntent,
  contextFor,
  deleteEverything,
  deleteSource,
  emptyPilot,
  notificationsFor,
  parse,
  reviewItem,
  seriesFromYourWeek,
  serialise,
  todayOf,
  withExample,
  withSeries,
  type Ctx,
  type PilotState,
} from "@/lib/today/pilot";
import {
  activityView,
  correctionView,
  todayView,
  weekView,
  yourWeekMarks,
  type CalendarSnapshot,
} from "@/lib/today/pilot-views";
import { startMinutes } from "@/lib/family/store";
import { openSpace, saveSpace, switchSpace, type TodayDevice } from "@/lib/today/pilot-device";

const OCC = "example-maya-drama@2027-01-12";
const C = (now = "2027-01-12T08:20:00Z", remindersAllowed = true): Ctx => ({
  now,
  timeZone: "Europe/London",
  remindersAllowed,
});
const start = () => withExample(emptyPilot(), "2027-01-12");
async function add(s: PilotState, text: string, c = C(), label = "Oakfield Primary") {
  const f = await findInMessage(text, { today: todayOf(c) });
  return addMessage(s, { text, kind: "pasted", label }, f.items, c);
}
let n = 0;
function act(s: PilotState, kind: Intent["kind"], c = C(), extra: Partial<Intent> = {}, occ = OCC) {
  const o = s.occurrences[occ];
  return applyIntent(
    s,
    { actionId: `t-${++n}`, kind, occurrenceId: occ, expectedRevision: o?.revision ?? 0, ...extra },
    c,
  );
}
const ok = (r: ReturnType<typeof act>) => {
  expect(r.result).toMatchObject({ ok: true });
  return r.state;
};
async function notice73() {
  return (await add(start(), EXAMPLE_NOTICE)).state;
}
async function handed(recipient = "Alex") {
  const a = ok(act(await notice73(), "prepare_draft", C("2027-01-12T08:24:00Z")));
  return ok(act(a, "share_draft", C("2027-01-12T08:31:00Z"), { shareResult: "handed", recipient }));
}
const json = (x: unknown) => JSON.stringify(x);

describe("pilot: notice 73 changes one occurrence", () => {
  it("1. 45 minutes earlier, one occurrence, never the series; Today, Week and Activity share its id and revision", async () => {
    const s = await notice73();
    const t = todayView(s, C());
    expect(t.dayState).toBe("decision");
    expect(t.lead).toMatchObject({
      occurrenceId: OCC,
      revision: 2,
      title: "Maya's pickup",
      place: "main gate",
    });
    expect(t.lead!.slot.time).toBe("15:15");
    expect(t.lead!.change).toMatchObject({
      kind: "moved",
      minutesEarlier: 45,
      scope: "occurrence",
    });
    const row = t.agenda.find((r) => r.occurrenceId === OCC)!;
    expect([row.revision, row.wasTime, row.title]).toEqual([2, "16:00", "Maya · pickup"]);
    const w = weekView(s, C());
    expect(w.days[0].rows[0]).toEqual(row);
    expect(
      w.days.flatMap((d) => d.rows).map((r) => [r.slot.date, r.revision, r.slot.time]),
    ).toEqual([
      ["2027-01-12", 2, "15:15"],
      ["2027-01-19", 1, "16:00"], // next Tuesday: the same series, unchanged
    ]);
    expect(activityView(s, C()).entries.find((e) => e.kind === "notice_added")).toMatchObject({
      occurrenceId: OCC,
      revision: 2,
    });
    expect(Object.keys(s.occurrences)).toEqual([OCC]);
    const later = weekView(s, C("2027-01-13T08:00:00Z")).days.flatMap((d) => d.rows);
    expect(later.map((r) => [r.slot.date, r.revision, r.slot.time])).toEqual([
      ["2027-01-19", 1, "16:00"],
    ]); // next week unchanged
  });

  it("2. a reminder an hour before, with only the approved name and time", async () => {
    const s = await notice73();
    expect(notificationsFor(s)).toEqual([
      {
        id: `nc.today.${OCC}.decide_by`,
        at: "2027-01-12T14:15",
        title: "Maya's pickup is at 3:15 pm today",
        body: "Open Today for details.",
      },
    ]);
    expect(todayView(s, C()).lead!.reminders[0]).toMatchObject({
      kind: "decide_by",
      state: "scheduled",
      forRevision: 2,
    });
  });
});

describe("pilot: duplicate imports", () => {
  it("3. the same message again: no second pickup, request or reminder", async () => {
    const s = await notice73();
    const again = await add(s, `  ${EXAMPLE_NOTICE}\n`, C("2027-01-12T08:30:00Z"));
    expect(again.outcome).toBe("duplicate");
    expect(again.state.occurrences).toEqual(s.occurrences);
    expect(again.state.reminders).toEqual(s.reminders);
    expect(again.state.activity[0]).toMatchObject({ kind: "duplicate_ignored", by: "app" });
  });

  it("4. a forwarded copy in other words that says the same: nothing to review", async () => {
    const s = await notice73();
    const copy =
      "Fwd: Drama club is cancelled today. Please collect children at the main gate at 3:15 pm instead of 4:00 pm.";
    const r = await add(s, copy, C("2027-01-12T08:40:00Z"), "Class WhatsApp");
    expect(r.state.occurrences[OCC]).toMatchObject({ revision: 2, pending: null });
    expect(
      r.state.activity.some((e) => e.summary === "Says what you already have for Maya's pickup"),
    ).toBe(true);
  });
});

describe("pilot: the message the parent may share", () => {
  it("5. only the approved name, time, day and place: no calendar, no reason, no message body", async () => {
    const s = ok(act(await notice73(), "prepare_draft"));
    const d = todayView(s, C(), {
      access: "granted",
      checkedAt: "2027-01-12T08:19:00Z",
      busy: [{ date: "2027-01-12", from: "14:30", until: "15:45" }],
    }).lead!.draft;
    expect(d).toMatchObject({
      state: "prepared",
      forRevision: 2,
      includes: ["person", "time", "date", "place"],
    });
    expect(d.text).toBe("Maya needs collecting at 3:15 pm today from the main gate.");
    expect(d.text).not.toMatch(/drama|cancel|oakfield|busy|calendar|4:00|instead|alex/i);
  });

  it("6. cancelled sharing stays unconfirmed: no follow-up, still needs a decision", async () => {
    const s = ok(act(await notice73(), "prepare_draft"));
    const r = ok(act(s, "share_draft", C("2027-01-12T08:31:00Z"), { shareResult: "cancelled" }));
    const lead = todayView(r, C("2027-01-12T08:31:00Z")).lead!;
    expect(lead.draft).toMatchObject({
      state: "prepared",
      shareOutcome: "cancelled",
      handedAt: null,
    });
    expect(lead.needsDecision).toBe(true);
    expect(lead.manualCheck).toBeNull();
    expect(r.reminders.map((x) => x.kind)).toEqual(["decide_by"]);
    expect(r.activity[0].kind).toBe("share_cancelled");
  });

  it("7. returning from the share sheet records an attempt only, and a noon follow-up", async () => {
    const s = await handed();
    const lead = todayView(s, C("2027-01-12T08:32:00Z")).lead!;
    expect(lead.draft).toMatchObject({
      state: "handed_to_share",
      shareOutcome: "unknown",
      recipientLabel: "Alex",
    });
    expect(lead.resolution).toMatchObject({ choice: "open", collection: "unknown" });
    expect(lead.needsDecision).toBe(true);
    expect(s.reminders.find((r) => r.kind === "follow_up")).toMatchObject({
      at: "2027-01-12T12:00",
      label: "Check whether Alex replied",
    });
    expect(json(todayView(s, C()))).not.toMatch(/\b(sent|delivered|accepted|collected)\b/i);
  });

  it("8. a share result is required: no result, no record", async () => {
    const s = ok(act(await notice73(), "prepare_draft"));
    expect(act(s, "share_draft").result).toMatchObject({ ok: false, reason: "invalid" });
  });
});

describe("pilot: manual confirmation is the parent's own documented note", () => {
  it("9. a helper's answer needs the helper's name; the note is a parent statement and collection stays unknown", async () => {
    const s = await handed();
    expect(act(s, "record_check").result).toMatchObject({ ok: false, reason: "invalid" });
    expect(
      act(s, "record_check", C(), { check: { statement: "helper_agreed" } }).result,
    ).toMatchObject({ ok: false, reason: "invalid" });
    const r = ok(
      act(s, "record_check", C("2027-01-12T11:30:00Z"), {
        check: { statement: "helper_agreed", helperLabel: "Alex" },
      }),
    );
    const lead = todayView(r, C("2027-01-12T11:30:00Z")).lead!;
    expect(lead.manualCheck).toMatchObject({
      provenance: "parent_statement",
      statement: "helper_agreed",
      helperLabel: "Alex",
      forRevision: 2,
    });
    expect(lead.resolution).toMatchObject({
      choice: "arranged",
      basis: "your_note",
      collection: "unknown",
    });
    expect(r.reminders.map((x) => x.kind)).toEqual(["decide_by"]); // the follow-up is cancelled
    expect(lead.reminders.find((x) => x.kind === "follow_up")).toMatchObject({
      state: "cancelled",
    });
    expect(r.activity.find((e) => e.kind === "reminder_cancelled")!.summary).toBe(
      "Cancelled the 12:00 pm reminder",
    );
    expect(r.activity.find((e) => e.kind === "manual_check")!.summary).toBe(
      "You noted: Alex agreed. This is your note, not a reply I can see.",
    );
  });

  it("10. Undo takes back the note, never the share", async () => {
    const s = ok(
      act(await handed(), "record_check", C("2027-01-12T12:04:00Z"), {
        check: { statement: "helper_agreed", helperLabel: "Alex" },
      }),
    );
    const u = ok(act(s, "undo", C("2027-01-12T12:10:00Z")));
    expect(u.occurrences[OCC]).toMatchObject({
      check: null,
      resolution: { choice: "open" },
      draft: { state: "handed_to_share" },
    });
  });
});

describe("pilot: a corrected time makes earlier drafts and acknowledgements stale", () => {
  it("11. the parent changes the time: revision 3, draft and note stale, choice reopened, reminder moved", async () => {
    const s = ok(
      act(await handed(), "record_check", C("2027-01-12T12:04:00Z"), {
        check: { statement: "helper_agreed", helperLabel: "Alex" },
      }),
    );
    const r = ok(
      act(s, "correct", C("2027-01-12T12:20:00Z"), {
        correction: { field: "time", value: "15:20", scope: "occurrence" },
      }),
    );
    const o = r.occurrences[OCC];
    expect(o).toMatchObject({
      revision: 3,
      slot: { time: "15:20" },
      draft: { state: "stale" },
      check: { stale: true },
      resolution: { choice: "open" },
    });
    expect(r.reminders).toEqual([
      expect.objectContaining({ kind: "decide_by", at: "2027-01-12T14:20", forRevision: 3 }),
    ]);
    expect(r.activity.some((e) => e.summary.startsWith("Reminder moved to 2:20 pm"))).toBe(true);
    expect(todayView(r, C("2027-01-12T12:20:00Z")).lead!.actions.map((a) => a.kind)).toContain(
      "prepare_draft",
    );
    expect(r.series.find((x) => x.id === "example-maya-drama")!.time).toBe("16:00"); // today only
  });

  it("12. 'every week' changes the series too; a bad value is refused", async () => {
    const s = await notice73();
    expect(
      act(s, "correct", C(), { correction: { field: "time", value: "3pm", scope: "occurrence" } })
        .result,
    ).toMatchObject({ ok: false, reason: "invalid" });
    const r = ok(
      act(s, "correct", C(), {
        correction: { field: "place", value: "side gate", scope: "series" },
      }),
    );
    expect(r.overrides["example-maya-drama"]).toEqual({ place: "side gate" });
    expect(correctionView(r, OCC, C())!.fields.find((f) => f.field === "place")!.value).toBe(
      "side gate",
    );
  });
});

describe("pilot: replacement of the current occurrence", () => {
  it("13. a newer message (3:30 pm) waits for review; nothing changes until then", async () => {
    const s = await handed();
    const r = await add(s, EXAMPLE_CORRECTION, C("2027-01-12T09:41:00Z"));
    const lead = todayView(r.state, C("2027-01-12T09:41:00Z")).lead!;
    expect(lead.pending).toMatchObject({ revision: 3, change: { minutesEarlier: -15 } });
    expect(lead.pending!.invalidates).toEqual(["draft", "reminders"]);
    expect(lead.actions.map((a) => a.kind)).toEqual(["review_revision", "open_source"]);
    expect(r.state.occurrences[OCC]).toMatchObject({ revision: 2, slot: { time: "15:15" } });
    expect(act(r.state, "prepare_draft").result).toMatchObject({
      ok: false,
      reason: "not_permitted",
    });
  });

  it("14. reviewing it replaces the occurrence in place: revision 3, obsolete draft stale, reminders rescheduled", async () => {
    const s = (await add(await handed(), EXAMPLE_CORRECTION, C("2027-01-12T09:41:00Z"))).state;
    const r = ok(act(s, "review_revision", C("2027-01-12T09:45:00Z")));
    expect(Object.keys(r.occurrences)).toEqual([OCC]);
    expect(r.occurrences[OCC]).toMatchObject({
      revision: 3,
      slot: { time: "15:30" },
      pending: null,
      draft: { state: "stale" },
    });
    expect(r.reminders).toEqual([
      expect.objectContaining({ kind: "decide_by", at: "2027-01-12T14:30", forRevision: 3 }),
    ]);
    const t = todayView(r, C("2027-01-12T09:45:00Z"));
    expect(t.lead!.change).toMatchObject({ minutesEarlier: 30 });
    expect(t.agenda[0]).toMatchObject({ revision: 3, wasTime: "16:00" });
  });
});

describe("pilot: ambiguous input", () => {
  it("15. 'today' on a day the club doesn't meet: the date is a question and nothing can be planned until it's set", async () => {
    const wed = C("2027-01-13T08:20:00Z");
    const s = (await add(start(), EXAMPLE_NOTICE, wed)).state;
    const id = "example-maya-drama@2027-01-13";
    const lead = todayView(s, wed).lead!;
    expect(lead.uncertain.date!.why).toMatch(/isn't on Wednesdays/);
    expect(lead.actions.find((a) => a.kind === "prepare_draft")!.disabledReason).toBe(
      "Set the date first",
    );
    expect(act(s, "prepare_draft", wed, {}, id).result).toMatchObject({
      ok: false,
      reason: "not_permitted",
    });
    const r = ok(
      act(
        s,
        "correct",
        wed,
        { correction: { field: "date", value: "2027-01-19", scope: "occurrence" } },
        id,
      ),
    );
    expect(Object.keys(r.occurrences)).toEqual(["example-maya-drama@2027-01-19"]);
    expect(r.occurrences["example-maya-drama@2027-01-19"]).toMatchObject({
      uncertain: {},
      revision: 3,
    });
  });

  it("16. a message with no day waits for review without an Add button", async () => {
    const r = await add(start(), "Please bring a cake for the bake sale.", C(), "Class WhatsApp");
    const rows = todayView(r.state, C()).review;
    for (const row of rows) expect(row.actions).not.toContain("add");
  });

  it("17. a different 'instead of' time from the parent's own is a question", async () => {
    const s = (await add(start(), EXAMPLE_NOTICE.replace("4:00 pm", "4:30 pm"))).state;
    expect(s.occurrences[OCC].uncertain.time).toBe(
      "The message says instead of 4:30 pm; you have 4:00 pm.",
    );
  });

  it("18. something found that isn't a weekly thing can be added as its own entry", async () => {
    const r = await add(
      start(),
      "Year 3 trip to the Science Centre on Thursday 14th January at 9:00 am.",
      C(),
      "Oakfield Primary",
    );
    const row = todayView(r.state, C()).review[0];
    expect(row.actions).toContain("add");
    const s = reviewItem(r.state, row.proposalId, "add", C());
    expect(weekView(s, C()).days[2].rows.map((x) => x.title)).toEqual([row.title]);
  });
});

describe("pilot: stale data", () => {
  const cal = (
    checkedAt: string | null,
    access: CalendarSnapshot["access"] = "granted",
  ): CalendarSnapshot => ({
    access,
    checkedAt,
    busy: [{ date: "2027-01-12", from: "14:30", until: "15:45" }],
  });
  it("19. a busy line only from a granted read after the message and within 30 minutes", async () => {
    const s = (await add(start(), EXAMPLE_NOTICE, C("2027-01-12T08:13:00Z"))).state; // added 8:13, calendar read 8:19
    expect(todayView(s, C(), cal("2027-01-12T08:19:00Z")).lead!.calendar.busyUntil?.time).toBe(
      "15:45",
    );
    expect(todayView(s, C(), cal("2027-01-12T07:00:00Z")).lead!.calendar.busyUntil).toBeNull(); // before the message
    expect(
      todayView(s, C("2027-01-12T09:00:00Z"), cal("2027-01-12T08:19:00Z")).lead!.calendar.busyUntil,
    ).toBeNull(); // 41 min old
    expect(
      todayView(s, C(), cal("2027-01-12T08:19:00Z", "denied")).lead!.calendar.busyUntil,
    ).toBeNull();
    expect(json(todayView(s, C(), cal("2027-01-12T08:19:00Z")))).not.toMatch(
      /\bfree\b|available|could collect/i,
    );
  });

  it("20. an action on an older revision is refused; the same action id twice applies once", async () => {
    const s = (await add(await notice73(), EXAMPLE_CORRECTION, C("2027-01-12T09:41:00Z"))).state;
    const r = ok(act(s, "review_revision", C("2027-01-12T09:45:00Z")));
    const stale = applyIntent(
      r,
      { actionId: "x1", kind: "confirm_self", occurrenceId: OCC, expectedRevision: 2 },
      C(),
    );
    expect(stale.result).toEqual({ ok: false, reason: "stale_revision", currentRevision: 3 });
    const once = applyIntent(
      r,
      { actionId: "x2", kind: "confirm_self", occurrenceId: OCC, expectedRevision: 3 },
      C(),
    );
    const twice = applyIntent(
      once.state,
      { actionId: "x2", kind: "confirm_self", occurrenceId: OCC, expectedRevision: 3 },
      C(),
    );
    expect(twice.result).toMatchObject({ ok: false, reason: "duplicate" });
    expect(twice.state).toBe(once.state);
  });
});

describe("pilot: one adult with no helper", () => {
  it("21. plans the pickup themselves, with a local reminder and no invitation or message", async () => {
    const s = ok(act(await notice73(), "confirm_self", C("2027-01-12T08:22:00Z")));
    const lead = todayView(s, C("2027-01-12T08:22:00Z")).lead!;
    expect(lead).toMatchObject({
      needsDecision: false,
      resolution: { choice: "self", basis: "your_choice" },
      draft: { state: "none" },
    });
    expect(notificationsFor(s)[0].title).toBe("Collect Maya at 3:15 pm");
    expect(s.activity.find((e) => e.kind === "decided")!.summary).toBe(
      "You're collecting Maya at 3:15 pm",
    );
  });

  it("22. an adult with no children: solo wording, a message without anyone's name", async () => {
    let s = withSeries(
      emptyPilot(),
      [],
      [
        {
          id: "physio",
          title: "Physio",
          child: null,
          weekdays: [1],
          time: "16:00",
          place: null,
          origin: "your_week",
        },
      ],
    );
    s = (
      await add(
        s,
        "We've had to move today's physio appointment to 3:15 pm instead of 4:00 pm.",
        C(),
        "Riverside Physio",
      )
    ).state;
    const t = todayView(s, C());
    expect(t.audience).toBe("solo");
    expect(t.lead).toMatchObject({ personLabel: null, slot: { time: "15:15" } });
    const d = ok(act(s, "prepare_draft", C(), {}, "physio@2027-01-12"));
    expect(d.occurrences["physio@2027-01-12"].draft.text).toBe("Physio is at 3:15 pm today.");
  });

  it("23. notifications off: said plainly, nothing set", async () => {
    const s = (await add(start(), EXAMPLE_NOTICE, C(undefined, false))).state;
    expect(s.reminders).toEqual([]);
    expect(todayView(s, C(undefined, false)).lead!.reminders[0]).toMatchObject({
      state: "not_permitted",
      label: "Notifications are off for NeuralConnexions",
    });
  });
});

describe("pilot: deletion and spaces", () => {
  it("24. deleting the message removes everything worked out from it, and says a shared copy can't be recalled", async () => {
    const s = await handed();
    const id = s.sources[0].id;
    const r = deleteSource(s, id, C("2027-01-12T10:00:00Z"));
    expect(r.sharedBeyondPhone).toBe(true);
    expect(r.state.occurrences[OCC]).toMatchObject({
      revision: 3,
      change: null,
      sourceId: null,
      draft: { state: "none" },
      slot: { time: "16:00" },
    });
    expect(r.state.reminders).toEqual([]);
    expect(r.state.activity[0].kind).toBe("reminder_cancelled");
    expect(r.state.activity.find((e) => e.kind === "deleted")!.summary).toMatch(
      /can't be recalled from here/,
    );
    expect(json(r.state)).not.toContain("collect children at the main gate");
    expect(todayView(r.state, C("2027-01-12T10:00:00Z"))).toMatchObject({
      dayState: "manual",
      lead: null,
    });
  });

  it("25. delete everything: no messages, changes, notes, Activity or reminders; the example goes", async () => {
    const s = deleteEverything(await handed());
    expect([s.sources, s.occurrences, s.activity, s.reminders, s.series]).toEqual([
      [],
      {},
      [],
      [],
      [],
    ]);
  });

  it("26. spaces stay separate across sign-out, and their reminders don't follow", async () => {
    const files = new Map<string, string>();
    let set: string[] = [];
    const device: TodayDevice = {
      kind: "protected",
      read: async (c) => files.get(c) ?? null,
      write: async (c, j) => void files.set(c, j),
      erase: async (c) => void files.delete(c),
      remind: async (items) => ((set = items.map((i) => i.id)), items.length),
      share: async () => "handed",
    };
    const account = contextFor("user-1");
    expect(account).toMatch(/^account-[0-9a-f]{8}$/);
    expect(account).not.toBe(contextFor("user-2"));
    expect(json(account)).not.toContain("user-1");
    const mine = (await add({ ...start(), context: account }, EXAMPLE_NOTICE)).state;
    await saveSpace(device, mine);
    expect(set).toEqual([`nc.today.${OCC}.decide_by`]);
    const out = await switchSpace(device, contextFor(null)); // signed out
    expect(out.state).toMatchObject({ context: "device", sources: [], occurrences: {} });
    expect(set).toEqual([]); // the account's reminders are gone from the phone
    expect(parse(files.get(account)!, "device").state.sources).toEqual([]); // one space can't open another's file
    const back = await switchSpace(device, account);
    expect(back.state.sources).toHaveLength(1);
    expect(set).toEqual([`nc.today.${OCC}.decide_by`]);
    expect((await openSpace(device, "../../etc")).error).toMatch(/isn't allowed/);
  });

  it("27. a damaged save starts again without crashing", () => {
    expect(parse("{nope", "device").error).toMatch(/started again/);
    const s = emptyPilot();
    expect(parse(serialise(s), "device").state).toEqual(s);
  });
});

describe("pilot: private details", () => {
  it("28. Activity and notifications never repeat the message's words", async () => {
    let s = await handed();
    s = (await add(s, EXAMPLE_CORRECTION, C("2027-01-12T09:41:00Z"))).state;
    for (const e of s.activity)
      expect(e.summary).not.toMatch(/collect children|instead of|next week/i);
    for (const x of notificationsFor(s))
      expect(`${x.title} ${x.body}`).not.toMatch(/drama|cancel|instead|gate/i);
  });

  it("29. the store and views reach no network, files, storage or plugins themselves", () => {
    for (const f of ["src/lib/today/pilot.ts", "src/lib/today/pilot-views.ts"]) {
      const src = readFileSync(f, "utf8").replace(/\/\/.*$/gm, "");
      expect(src, f).not.toMatch(
        /\bfetch\(|XMLHttpRequest|WebSocket|sendBeacon|localStorage|indexedDB|document\.cookie|@capacitor|supabase|node:fs|import\(/,
      );
      for (const m of src.matchAll(/from\s+"([^"]+)"/g))
        expect(
          ["@/lib/reader/family-engine", "./contract-v1", "./offline", "./pilot"],
          `${f} imports ${m[1]}`,
        ).toContain(m[1]);
    }
  });
});

describe("pilot: moving a weekly activity to another day (found by Lovable's scan, 29 Dec)", () => {
  it("30. moved to a day it doesn't normally meet: shown on the new day, and the usual day says where it went", async () => {
    const s = await notice73(); // Tuesday 12 Jan, confirmed date
    const r = ok(
      act(s, "correct", C(), {
        correction: { field: "date", value: "2027-01-14", scope: "occurrence" },
      }),
    );
    const days = weekView(r, C()).days;
    const tue = days.find((d) => d.date === "2027-01-12")!.rows;
    const thu = days.find((d) => d.date === "2027-01-14")!.rows;
    expect(thu.map((x) => [x.occurrenceId, x.slot.time, x.changed])).toEqual([
      ["example-maya-drama@2027-01-14", "15:15", true],
    ]);
    expect(tue.map((x) => [x.title, x.changed])).toEqual([
      ["Maya · pickup moved to Thu 14 Jan", true],
    ]);
    expect(tue[0].revision).toBeGreaterThan(1); // never back to revision 1
    expect(notificationsFor(r).map((n) => n.at)).toEqual(["2027-01-14T14:15"]);
    expect(todayView(r, C()).lead?.occurrenceId).toBe("example-maya-drama@2027-01-14");
  });

  it("31. moved back again: the usual day shows the change, and nothing is left on the other day", async () => {
    const s = await notice73();
    const there = ok(
      act(s, "correct", C(), {
        correction: { field: "date", value: "2027-01-14", scope: "occurrence" },
      }),
    );
    const back = ok(
      act(
        there,
        "correct",
        C(),
        { correction: { field: "date", value: "2027-01-12", scope: "occurrence" } },
        "example-maya-drama@2027-01-14",
      ),
    );
    const days = weekView(back, C()).days;
    expect(days.find((d) => d.date === "2027-01-14")!.rows).toEqual([]);
    expect(
      days.find((d) => d.date === "2027-01-12")!.rows.map((x) => [x.slot.time, x.title]),
    ).toEqual([["15:15", "Maya · pickup"]]);
  });

  it("32. a date the reader only guessed (marked as a question) is a correction, not a move: nothing is left behind", async () => {
    const wed = C("2027-01-13T08:20:00Z");
    const s = (await add(start(), EXAMPLE_NOTICE, wed)).state;
    const r = ok(
      act(
        s,
        "correct",
        wed,
        { correction: { field: "date", value: "2027-01-12", scope: "occurrence" } },
        "example-maya-drama@2027-01-13",
      ),
    );
    expect(Object.keys(r.occurrences)).toEqual(["example-maya-drama@2027-01-12"]);
  });

  it("33. deleting the message after a move clears both days", async () => {
    const s = await notice73();
    const moved = ok(
      act(s, "correct", C(), {
        correction: { field: "date", value: "2027-01-14", scope: "occurrence" },
      }),
    );
    const d = deleteSource(moved, moved.sources[0].id, C("2027-01-12T10:00:00Z")).state;
    const days = weekView(d, C()).days;
    expect(days.find((x) => x.date === "2027-01-14")!.rows).toEqual([]);
    expect(
      days.find((x) => x.date === "2027-01-12")!.rows.map((x) => [x.slot.time, x.changed]),
    ).toEqual([["16:00", false]]);
  });
});

describe("pilot: B5, two weekly things at one time and a message that names neither (review 08)", () => {
  const LEO = "yw-leo-swim@2027-01-12";
  const MAYA = "example-maya-drama@2027-01-12";
  const twoAtFour = () =>
    withSeries(
      start(),
      ["Leo"],
      [
        {
          id: "yw-leo-swim",
          title: "Swimming",
          child: "Leo",
          weekdays: [1],
          time: "16:00",
          place: null,
          origin: "your_week",
        },
      ],
    );
  const UNNAMED = "Please collect children at 3:15 pm instead of 4:00 pm today.";

  it("34: names no child, asks which one, and blocks Prepare message and I'll collect", async () => {
    const s = (await add(twoAtFour(), UNNAMED)).state;
    const o = s.occurrences[LEO];
    expect(o).toMatchObject({
      title: "One of your weekly things",
      rowTitle: "Who? · weekly thing",
      personLabel: null,
      shareName: null,
      whoOptions: ["yw-leo-swim", "example-maya-drama"],
      slot: { time: "15:15" },
    });
    expect(o.uncertain.person).toContain("Leo · swimming and Maya · drama club");
    const v = todayView(s, C());
    const lead = v.lead!;
    expect(lead.actions.find((a) => a.kind === "prepare_draft")?.disabledReason).toBe(
      "Choose which one it's for first",
    );
    expect(lead.actions.find((a) => a.kind === "confirm_self")?.disabledReason).toBe(
      "Choose which one it's for first",
    );
    const person = correctionView(s, LEO, C())!.fields.find((f) => f.field === "person")!;
    expect(person).toMatchObject({
      choices: ["Leo · swimming", "Maya · drama club"],
      required: true,
      value: null,
    });
    expect(s.occurrences[MAYA]).toBeUndefined();
  });

  it("35: choosing Maya moves the change to Maya's drama club; Leo's swimming stays at 4:00 pm", async () => {
    let s = (await add(twoAtFour(), UNNAMED)).state;
    expect(
      act(
        s,
        "correct",
        C(),
        { correction: { field: "person", value: "Nobody", scope: "occurrence" } },
        LEO,
      ).result,
    ).toMatchObject({ ok: false });
    s = ok(
      act(
        s,
        "correct",
        C(),
        { correction: { field: "person", value: "Maya · drama club", scope: "occurrence" } },
        LEO,
      ),
    );
    expect(s.occurrences[LEO]).toBeUndefined();
    expect(s.occurrences[MAYA]).toMatchObject({
      title: "Maya's drama club",
      personLabel: "Maya",
      shareName: "Maya",
      whoOptions: null,
      slot: { time: "15:15" },
      change: { kind: "moved", before: { time: "16:00" }, after: { time: "15:15" } },
    });
    expect(s.occurrences[MAYA].uncertain.person).toBeUndefined();
    const prepare = todayView(s, C()).lead!.actions.find((a) => a.kind === "prepare_draft");
    expect(prepare?.disabledReason).toBeNull();
    const tuesday = weekView(s, C()).days.find((d) => d.date === "2027-01-12")!;
    const rows = tuesday.rows.map((r) => `${r.slot.time} ${r.title}`);
    expect(rows).toContain("16:00 Leo · swimming");
    expect(rows).toContain("15:15 Maya · drama club");
  });

  it("36: a message that names the club still goes straight to it, with no question", async () => {
    const s = (await add(twoAtFour(), EXAMPLE_NOTICE)).state;
    expect(s.occurrences[MAYA].title).toBe("Maya's pickup");
    expect(s.occurrences[MAYA].whoOptions).toBeUndefined();
    expect(s.occurrences[MAYA].uncertain.person).toBeUndefined();
    expect(s.occurrences[LEO]).toBeUndefined();
  });

  it("37: with only one weekly thing at that time, the same message needs no question", async () => {
    const s = (await add(start(), UNNAMED)).state;
    expect(s.occurrences[MAYA]).toMatchObject({ title: "Maya's drama club" });
    expect(s.occurrences[MAYA].whoOptions).toBeUndefined();
  });
});

describe("pilot: B4, Your week shows what Today changed (review 08)", () => {
  const children = [{ id: "c-maya", name: "Maya" }];
  const things = [
    {
      id: "t-drama",
      type: "weekly",
      title: "Drama club",
      childId: "c-maya",
      weekdays: [1],
      time: "4pm",
    },
  ];
  const fromYourWeek = () =>
    withSeries(emptyPilot(), ["Maya"], seriesFromYourWeek(things, children, startMinutes));

  it("38: after notice 73, Your week's Tuesday row says 3:15 pm, was 4:00 pm", async () => {
    const s = (await add(fromYourWeek(), EXAMPLE_NOTICE)).state;
    expect(yourWeekMarks(s, "2027-01-12")).toEqual({
      "t-drama@2027-01-12": { time: "15:15", was: "16:00", text: "Changed today: see Today" },
    });
    // Next week is unchanged
    expect(yourWeekMarks(s, "2027-01-12")["t-drama@2027-01-19"]).toBeUndefined();
  });

  it("39: nothing is marked once the parent says it isn't real", async () => {
    let s = (await add(fromYourWeek(), EXAMPLE_NOTICE)).state;
    s = ok(act(s, "dismiss", C(), {}, "yw-t-drama@2027-01-12"));
    expect(yourWeekMarks(s, "2027-01-12")).toEqual({});
  });

  it("40: while B5's question is open, every candidate is marked, and none with a time", async () => {
    const two = [
      ...things,
      {
        id: "t-swim",
        type: "weekly",
        title: "Swimming",
        childId: "c-leo",
        weekdays: [1],
        time: "4pm",
      },
    ];
    const kids = [...children, { id: "c-leo", name: "Leo" }];
    const base = withSeries(
      emptyPilot(),
      ["Maya", "Leo"],
      seriesFromYourWeek(two, kids, startMinutes),
    );
    const s = (await add(base, "Please collect children at 3:15 pm instead of 4:00 pm today."))
      .state;
    const m = yourWeekMarks(s, "2027-01-12");
    expect(Object.keys(m).sort()).toEqual(["t-drama@2027-01-12", "t-swim@2027-01-12"]);
    expect(
      Object.values(m).every(
        (x) => x.time === null && x.text === "A message may change this: see Today",
      ),
    ).toBe(true);
  });
});
