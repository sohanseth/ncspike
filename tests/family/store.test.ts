// The family's things on the phone (src/lib/family/store.ts), with invented children and messages.
import { test } from "vitest";
import assert from "node:assert/strict";
import { findInMessage, type Found } from "@/lib/reader/family-engine";
import {
  FAMILY_KEY,
  addChild,
  changeThing,
  removeThing,
  emptyFamily,
  keep,
  later,
  loadFamily,
  noteMissed,
  noteRead,
  propose,
  removeChild,
  saveFamily,
  skip,
  startMinutes,
  tallyText,
  tidy,
  toDo,
  tomorrowsList,
  updateThing,
  weekFrom,
  type Family,
  type KeyValue,
} from "@/lib/family/store";

function memory(): KeyValue & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
  };
}

const TODAY = "2027-01-04"; // a Monday

async function found(text: string, children: string[] = []): Promise<Found[]> {
  return (await findInMessage(text, { today: TODAY, children })).items;
}

function addAll(f: Family): Family {
  for (const p of [...f.proposals]) f = keep(f, p.id, "2027-01-04T19:00:00Z");
  return f;
}

test("a new phone starts empty, and what's saved comes back", () => {
  const kv = memory();
  assert.deepEqual(loadFamily(kv), emptyFamily());
  let f = addChild(addChild(emptyFamily(), "Ella"), "Theo");
  f = { ...f, setupDone: true };
  assert.ok(saveFamily(f, kv));
  assert.deepEqual(loadFamily(kv), f);
});

test("something unreadable is set aside, not lost", () => {
  const kv = memory();
  kv.setItem(FAMILY_KEY, "{not json");
  assert.deepEqual(loadFamily(kv), emptyFamily());
  assert.equal(kv.getItem(`${FAMILY_KEY}.unreadable`), "{not json");
});

test("children get different colours, and a name only once", () => {
  let f = emptyFamily();
  for (const n of ["Ella", "Theo", "ella ", "  "]) f = addChild(f, n);
  assert.deepEqual(
    f.children.map((c) => [c.name, c.colour]),
    [
      ["Ella", "peach"],
      ["Theo", "mint"],
    ],
  );
});

test("found things wait for Add or Skip, and aren't offered twice", async () => {
  let f = addChild(addChild(emptyFamily(), "Ella"), "Theo");
  const text =
    "Hi all! Ruby is turning 7 and we're having a party at Bounce Zone on Saturday 9th January, 2-4pm. Please let me know if Theo can come by Thursday 7th.";
  const items = await found(text, ["Ella", "Theo"]);
  const first = propose(f, items, "shared");
  assert.equal(first.offered, items.length);
  f = first.family;
  const rsvp = f.proposals.find((p) => p.found.type === "forward")!;
  assert.equal(f.children.find((c) => c.id === rsvp.childId)?.name, "Theo"); // the message names him
  const again = propose(f, items, "paste");
  assert.equal(again.offered, 0);
  assert.equal(again.already, items.length);

  const party = f.proposals.find((p) => p.found.type === "event")!;
  f = keep(f, party.id);
  f = skip(f, rsvp.id);
  assert.equal(f.proposals.length, 0);
  assert.equal(f.things.length, 1);
  assert.equal(propose(f, items, "paste").offered, 0); // added, or skipped: not offered again
});

test("with one child, what's found is theirs unless it names someone else", async () => {
  const f = addChild(emptyFamily(), "Ella");
  const p = propose(
    f,
    await found("Swimming lessons start next week and will be every Tuesday afternoon."),
    "paste",
  );
  assert.equal(p.family.proposals[0].childId, f.children[0].id);
});

test("the week: what's on each day, days off, deadlines, and every-week things", async () => {
  let f = addChild(emptyFamily(), "Ella");
  for (const text of [
    "Rainbows meets every Wednesday at 5.30pm in St Luke's hall.",
    "Year 3 will visit the Science Centre on Thursday 7th January. Please pay £9.50 on ParentPay by Tuesday 5th January.",
    "School is closed to pupils on Friday 8th January for staff training.",
    "World Book Day is on Thursday 4th March.",
  ]) {
    f = propose(f, await found(text, ["Ella"]), "paste").family;
  }
  f = addAll(f);
  const week = weekFrom(f, TODAY);
  assert.equal(week.length, 7);
  const on = (d: string) => week.find((x) => x.date === d)!;
  assert.deepEqual(
    on("2027-01-05").due.map((t) => t.type),
    ["forward"],
  );
  assert.match(on("2027-01-06").things[0].title, /rainbows/i);
  assert.match(on("2027-01-07").things[0].title, /science|visit|trip/i);
  assert.equal(on("2027-01-08").offs.length, 1);
  assert.equal(toDo(f).length, 1);
  assert.deepEqual(
    later(f, TODAY).map((t) => t.date),
    ["2027-03-04"],
  );

  const pay = toDo(f)[0];
  f = updateThing(f, pay.id, { doneAt: "2027-01-04T20:00:00Z" });
  assert.equal(toDo(f).length, 0);
  assert.equal(weekFrom(f, TODAY)[1].due.length, 0);
});

test("tomorrow's heads-up says what's on and what to bring", async () => {
  let f = addChild(emptyFamily(), "Ella");
  f = propose(
    f,
    await found(
      "Year 3 will visit the Science Centre on Tuesday 5th January at 9am. Children need a packed lunch.",
      ["Ella"],
    ),
    "paste",
  ).family;
  f = addAll(f);
  const { lines } = tomorrowsList(f, TODAY);
  assert.equal(lines.length, 1);
  assert.match(lines[0], /^Ella: .*9am/);
  assert.match(lines[0], /packed lunch/);
  assert.deepEqual(tomorrowsList(f, "2027-01-05").lines, []);
});

test("a child taken off: their things stay, for everyone", async () => {
  let f = addChild(emptyFamily(), "Ella");
  f = addAll(
    propose(
      f,
      await found("Ella's dentist appointment is on Mon 11 Jan at 3:40pm.", ["Ella"]),
      "paste",
    ).family,
  );
  f = removeChild(f, f.children[0].id);
  assert.equal(f.things.length, 1);
  assert.equal(f.things[0].childId, "");
});

test("tidying keeps the phone's copy small", () => {
  const base = emptyFamily();
  const t = (id: string, type: Family["things"][0]["type"], date: string, doneAt = "") => ({
    id,
    type,
    title: id,
    childId: "",
    date,
    endDate: "",
    weekdays: type === "weekly" ? [2] : [],
    time: "",
    bring: "",
    quote: "",
    source: "paste" as const,
    addedAt: "",
    doneAt,
    inCalendarAt: "",
  });
  const f = {
    ...base,
    things: [
      t("old event", "event", "2026-11-20"),
      t("recent event", "event", "2026-12-20"),
      t("old done", "forward", "2026-12-01", "2026-12-01T10:00:00Z"),
      t("not done", "forward", "2026-11-01"),
      t("club", "weekly", ""),
    ],
  };
  assert.deepEqual(
    tidy(f, TODAY).things.map((x) => x.id),
    ["recent event", "not done", "club"],
  );
});

test("times sort as times", () => {
  assert.equal(startMinutes("1pm til 3pm"), 13 * 60);
  assert.equal(startMinutes("9.30am"), 9 * 60 + 30);
  assert.equal(startMinutes("15:15"), 15 * 60 + 15);
  assert.equal(startMinutes("3.15-4.15pm"), 15 * 60 + 15);
  assert.equal(startMinutes("after school"), null);
  assert.equal(startMinutes("12pm"), 12 * 60);
});

test("was this right: numbers only, kept on the phone and shareable", async () => {
  const kv = memory();
  let f = addChild(emptyFamily(), "Ella");
  const items = await found(
    "Year 3 will visit the Science Centre on Thursday 7th January. Please pay £9.50 on ParentPay by Tuesday 5th January. Rainbows meets every Wednesday at 5.30pm.",
    ["Ella"],
  );
  f = noteRead(propose(f, items, "paste").family, { usedModel: true, found: items.length }, TODAY);
  f = noteRead(f, { usedModel: false, found: 0, failed: true }, TODAY);
  const [a, b, c] = f.proposals.map((p) => p.id);
  f = keep(f, a);
  f = skip(f, b, "date");
  f = skip(f, c);
  f = noteMissed(f);
  f = removeThing(f, f.things[0].id);
  assert.deepEqual(f.tally, {
    since: TODAY,
    read: 1,
    withModel: 1,
    found: 3,
    added: 1,
    skipped: 1,
    wrong: { date: 1, name: 0, notReal: 0 },
    fixed: { date: 0, name: 0 },
    missed: 1,
    removed: 1,
    failed: 1,
  });
  saveFamily(f, kv);
  assert.deepEqual(loadFamily(kv).tally, f.tally);
  const text = tallyText(f.tally, "1.0 (2)");
  assert.match(text, /^NeuralConnexions 1\.0 \(2\): how it's going since 2027-01-04/);
  assert.match(text, /Wrong date: 1/);
  // Nothing from the messages: no names, titles or words.
  assert.doesNotMatch(text, /Ella|Science|ParentPay|Rainbows|£/);
});

test("changing what was found: counted, and the old version isn't offered again", async () => {
  let f = addChild(emptyFamily(), "Ella");
  const items = await found(
    "The swimming gala is on Wednesday 6th January, 5-6pm. Please bring goggles.",
    ["Ella"],
  );
  f = propose(f, items, "paste").family;
  f = keep(f, f.proposals[0].id);
  const id = f.things[0].id;
  f = changeThing(f, id, { date: "2027-01-07", time: "4-5pm" });
  assert.equal(f.things[0].date, "2027-01-07");
  assert.equal(f.things[0].time, "4-5pm");
  assert.deepEqual(f.tally.fixed, { date: 1, name: 0 });
  assert.equal(propose(f, items, "paste").offered, 0);
  f = changeThing(f, id, { title: "  " }); // an empty name keeps the old one
  assert.equal(f.things[0].title, items[0].title);
  f = changeThing(f, id, { title: "Swimming gala (Ella)" });
  assert.deepEqual(f.tally.fixed, { date: 1, name: 1 });
});
