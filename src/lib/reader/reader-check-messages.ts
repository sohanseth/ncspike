// The invented messages behind "Check the message reader" (reader-check.ts), with what each should give.
// Written on 26 Dec 2026, after the first set (now tests/reader/fixtures/check-nov.json) had been used to tune the
// reader, and never used to tune it: they are how Apple's model is measured on a real iPhone, against the rules alone.
// Every name, school, number and message is made up (phone numbers from Ofcom's drama ranges). Read as on
// Monday 4 January 2027, the first day of a spring term.
import type { TestMessage } from "./score-lib";

const TODAY = "2027-01-04";

export const CHECK_MESSAGES: TestMessage[] = [
  {
    id: "cake-sale-chat",
    today: TODAY,
    text: "[03/01/2027, 19:02] Hannah: PTA cake sale is this Friday after school 🍰 can anyone bake?\n[03/01/2027, 19:05] Tom: I'll do brownies",
    expect: [{ type: "event", date: "2027-01-08", title: ["cake sale", "sale"] }],
  },
  {
    id: "science-trip",
    today: TODAY,
    text: "Dear Parents,\n\nYear 3 will visit the Science Centre on Wednesday 20th January. The cost is £9.50, payable on ParentPay by Friday 15th January.\n\nPlease send your child with a packed lunch and a waterproof coat.\n\nMr Hughes",
    expect: [
      { type: "event", date: "2027-01-20", title: ["science", "visit", "trip"] },
      { type: "forward", date: "2027-01-15", title: ["pay", "£9.50"] },
    ],
  },
  {
    id: "inset-half-term",
    today: TODAY,
    text: "Reminder: school is closed to pupils on Friday 12th February (INSET day). Half term then runs from Monday 15th to Friday 19th February.",
    expect: [
      { type: "closure", date: "2027-02-12", title: ["closed", "inset"] },
      { type: "closure", date: "2027-02-15", title: ["half term"] },
    ],
  },
  {
    id: "rainbows-moves",
    today: TODAY,
    text: "Rainbows is moving to Thursdays from 14th January, 5.30-6.30pm at St Luke's hall.",
    expect: [{ type: "weekly", weekdays: [3], title: ["rainbows"] }],
  },
  {
    id: "dentist-text",
    today: TODAY,
    children: ["Ella"],
    text: "Hi, this is Northgate Dental. Ella's appointment is confirmed for Mon 25 Jan at 3:40pm. Reply N to cancel.",
    expect: [{ type: "event", date: "2027-01-25", title: ["appointment", "dent"] }],
  },
  {
    id: "bounce-party",
    today: TODAY,
    children: ["Theo"],
    text: "Hi all! Ruby is turning 7 and we're having a party at Bounce Zone on Saturday 30th January, 2-4pm. Please let me know if Theo can come by Sunday 24th 😊",
    expect: [
      { type: "event", date: "2027-01-30", title: ["party"] },
      { type: "forward", date: "2027-01-24", title: ["let me know", "rsvp", "reply"] },
    ],
  },
  {
    id: "book-day",
    today: TODAY,
    text: "World Book Day is on Thursday 4th March – children can come dressed as their favourite book character.",
    expect: [{ type: "event", date: "2027-03-04", title: ["book day", "world book"] }],
  },
  {
    id: "jacket-advert",
    today: TODAY,
    text: "Half price ski jackets this weekend only at Peak Outdoor! Use code SNOW50 online.",
    expect: [],
  },
  {
    id: "photo-order",
    today: TODAY,
    text: "Please return the school photo order form by the end of January.",
    expect: [{ type: "forward", date: "2027-01-31", title: ["return", "photo", "order form"] }],
  },
  {
    id: "residential",
    today: TODAY,
    text: "The Year 6 residential is from Monday 8th to Friday 12th March, and the final payment of £120 is due by Monday 1st February.",
    expect: [
      { type: "event", date: "2027-03-08", title: ["residential"] },
      { type: "forward", date: "2027-02-01", title: ["pay", "payment", "£120"] },
    ],
  },
  {
    id: "frozen-pitch",
    today: "2027-01-09",
    text: "[09/01/2027, 08:15] Coach Sam: Training cancelled this morning due to the frozen pitch, sorry all ❄️",
    expect: [{ type: "closure", date: "2027-01-09", title: ["training", "cancel"] }],
  },
  {
    id: "swimming-term",
    today: TODAY,
    text: "Swimming lessons for Year 4 start next week and will be every Tuesday afternoon until Easter. Please bring a towel and swimming costume each week.",
    expect: [{ type: "weekly", weekdays: [1], title: ["swimming"] }],
  },
  {
    id: "parents-evening",
    today: TODAY,
    text: "Parents' evening is on Tuesday 26th and Thursday 28th January. Appointment booking opens on Monday 18th January at 6pm.",
    expect: [{ type: "event", date: "2027-01-26", title: ["parents", "evening"] }],
    maybe: [{ date: "2027-01-18" }, { date: "2027-01-28" }],
  },
  {
    id: "nursery-photos",
    today: TODAY,
    text: "Little Acorns: Individual photos will be taken on Wednesday 13th January. Please make sure your child is in nursery that morning.",
    expect: [{ type: "event", date: "2027-01-13", title: ["photo"] }],
  },
  {
    id: "club-spaces-chat",
    today: TODAY,
    text: "[05/01/2027, 21:10] Priya: Does anyone know if the after school club has spaces?\n[05/01/2027, 21:12] Jo: I think it's full until Easter",
    expect: [],
  },
  {
    id: "non-uniform",
    today: TODAY,
    text: "Friday 22nd January is a non-uniform day in aid of the food bank. Please bring a tin or £1.",
    expect: [{ type: "event", date: "2027-01-22", title: ["non-uniform", "uniform"] }],
  },
  {
    id: "flu-spray",
    today: TODAY,
    text: "The nasal flu vaccination team will be in school on Tuesday 2nd February. If you haven't yet, please complete the online consent form by Wednesday 27th January.",
    expect: [
      { type: "event", date: "2027-02-02", title: ["flu", "vaccination"] },
      { type: "forward", date: "2027-01-27", title: ["consent"] },
    ],
  },
];
