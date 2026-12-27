// The evening heads-up and the calendar (src/lib/family/native.ts), with invented children and things.
import { test } from "vitest";
import assert from "node:assert/strict";
import { addChild, emptyFamily, type Family, type Thing } from "@/lib/family/store";
import {
  calendarEventFor,
  clashesFor,
  clock,
  dayWords,
  endMinutes,
  headsUpPlan,
  localNow,
} from "@/lib/family/native";

let n = 0;
function thing(o: Partial<Thing> & Pick<Thing, "type" | "title">): Thing {
  return {
    id: `t${++n}`,
    childId: "",
    date: "",
    endDate: "",
    weekdays: [],
    time: "",
    bring: "",
    quote: "the message's own words",
    source: "paste",
    addedAt: "",
    doneAt: "",
    inCalendarAt: "",
    ...o,
  };
}

function family(things: Thing[], on = true): Family {
  const f = addChild(addChild(emptyFamily(), "Ella"), "Theo");
  const ella = f.children[0].id;
  return {
    ...f,
    setupDone: true,
    headsUp: { on, at: "19:00" },
    things: things.map((t) => (t.childId === "ella" ? { ...t, childId: ella } : t)),
  };
}

// 2027-01-04 is a Monday.
const things = () => [
  thing({
    type: "event",
    title: "Science Centre visit",
    date: "2027-01-05",
    time: "9am",
    bring: "a packed lunch",
    childId: "ella",
  }),
  thing({ type: "forward", title: "Pay £9.50 on ParentPay", date: "2027-01-05" }),
  thing({ type: "weekly", title: "Rainbows", weekdays: [2], time: "5.30-6.30pm", childId: "ella" }),
  thing({ type: "closure", title: "School closed", date: "2027-01-08" }),
];

test("words and times", () => {
  assert.equal(dayWords("2027-01-05"), "Tuesday 5 January");
  assert.equal(clock("2027-01-05T16:00"), "4pm");
  assert.equal(clock("2027-01-05T09:30"), "9.30am");
  assert.equal(clock("2027-01-05T12:00"), "12pm");
  assert.equal(localNow(new Date(2027, 0, 4, 18, 5)), "2027-01-04T18:05");
  assert.equal(endMinutes("2-4pm"), 16 * 60);
  assert.equal(endMinutes("1pm til 3pm"), 15 * 60);
  assert.equal(endMinutes("6 till 7.30pm"), 19 * 60 + 30);
  assert.equal(endMinutes("9am–3pm"), 15 * 60);
  assert.equal(endMinutes("10am-12"), 12 * 60);
  assert.equal(endMinutes("after school"), null);
  assert.equal(endMinutes("9am"), null);
});

test("a heads-up the evening before each day with something on, and none once tonight's time has passed", () => {
  const f = family(things());
  const plan = headsUpPlan(f, "2027-01-04T18:00");
  assert.deepEqual(
    plan.slice(0, 3).map((h) => [h.id, h.at, h.title]),
    [
      ["nc.headsup.2027-01-05", "2027-01-04T19:00", "Tomorrow, Tuesday 5 January"],
      ["nc.headsup.2027-01-06", "2027-01-05T19:00", "Tomorrow, Wednesday 6 January"],
      ["nc.headsup.2027-01-08", "2027-01-07T19:00", "Tomorrow, Friday 8 January"],
    ],
  );
  assert.equal(
    plan[0].body,
    "Due: Pay £9.50 on ParentPay\nElla: Science Centre visit, 9am (bring a packed lunch)",
  );
  assert.equal(plan[1].body, "Ella: Rainbows, 5.30-6.30pm");
  assert.equal(plan[2].body, "School closed");
  // Rainbows again the next Wednesday, inside the fortnight.
  assert.ok(plan.some((h) => h.id === "nc.headsup.2027-01-13"));
  assert.equal(headsUpPlan(f, "2027-01-04T19:30")[0].id, "nc.headsup.2027-01-06");
  assert.deepEqual(headsUpPlan(family(things(), false), "2027-01-04T18:00"), []);
});

test("a busy day says how many more", () => {
  const many = [1, 2, 3, 4, 5].map((i) =>
    thing({ type: "event", title: `Thing ${i}`, date: "2027-01-05", time: `${i}pm` }),
  );
  const [h] = headsUpPlan(family(many), "2027-01-04T12:00");
  assert.equal(h.body.split("\n").length, 4);
  assert.match(h.body, /and 2 more$/);
});

test("calendar events: timed, all day, a deadline, days off, and every week", () => {
  const f = family(things());
  const [visit, pay, rainbows, closed] = f.things;
  assert.deepEqual(calendarEventFor(visit, f, "2027-01-04"), {
    title: "Ella: Science Centre visit",
    start: "2027-01-05T09:00",
    end: "2027-01-05T10:00",
    allDay: false,
    notes: "Bring a packed lunch",
    weekdays: undefined,
  });
  const due = calendarEventFor(pay, f, "2027-01-04")!;
  assert.equal(due.title, "Due: Pay £9.50 on ParentPay");
  assert.equal(due.allDay, true);
  const club = calendarEventFor(rainbows, f, "2027-01-04")!;
  assert.deepEqual(
    [club.start, club.end, club.weekdays],
    ["2027-01-06T17:30", "2027-01-06T18:30", [2]],
  );
  assert.deepEqual(
    [
      calendarEventFor(closed, f, "2027-01-04")!.start,
      calendarEventFor(closed, f, "2027-01-04")!.allDay,
    ],
    ["2027-01-08T00:00", true],
  );
  const halfTerm = thing({
    type: "closure",
    title: "Half term",
    date: "2027-02-15",
    endDate: "2027-02-19",
  });
  assert.equal(calendarEventFor(halfTerm, f, "2027-01-04")!.end, "2027-02-19T23:59");
  const afterSchool = thing({
    type: "event",
    title: "Cake sale",
    date: "2027-01-08",
    time: "after school",
  });
  const cake = calendarEventFor(afterSchool, f, "2027-01-04")!;
  assert.equal(cake.allDay, true);
  assert.equal(cake.notes, "after school");
  // The message's words never go into the calendar.
  for (const t of f.things)
    assert.doesNotMatch(JSON.stringify(calendarEventFor(t, f, "2027-01-04")), /own words/);
});

test("the clash check: the phone's calendar and the family's own things", () => {
  const swim = thing({ type: "event", title: "Swimming gala", date: "2027-01-06", time: "5-6pm" });
  const f = family([...things(), swim]);
  const ev = calendarEventFor(swim, f, "2027-01-04")!;
  const calendar = [
    { title: "Dentist", start: "2027-01-06T17:30", end: "2027-01-06T18:00", allDay: false },
    { title: "Book club", start: "2027-01-06T19:00", end: "2027-01-06T20:00", allDay: false },
    { title: "Grandma visiting", start: "2027-01-06T00:00", end: "2027-01-06T23:59", allDay: true },
  ];
  assert.deepEqual(clashesFor(ev, swim, f, calendar), [
    { title: "Dentist", when: "5.30pm to 6pm", from: "calendar" },
    { title: "Ella: Rainbows", when: "5.30pm to 6.30pm", from: "family" },
  ]);
  // Rainbows already in the calendar under its own name: listed once.
  const withCopy = [
    ...calendar,
    { title: "Ella: Rainbows", start: "2027-01-06T17:30", end: "2027-01-06T18:30", allDay: false },
  ];
  assert.equal(clashesFor(ev, swim, f, withCopy).length, 2);
  // Nothing to check for an all-day thing.
  const closed = f.things.find((t) => t.type === "closure")!;
  assert.deepEqual(clashesFor(calendarEventFor(closed, f, "2027-01-04")!, closed, f, calendar), []);
});
