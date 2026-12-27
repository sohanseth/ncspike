# The family home (phone-first MVP)

`/family`: where the iPhone app opens (`src/routes/index.tsx` sends the app there; the web keeps the landing page).
No account. Reading happens on the phone (`src/lib/reader`, see `docs/26-phone-reader.md`), and everything is kept
on the phone: nothing is sent to a server or to any AI, and nothing is logged.

## What a parent does

1. First run: the children's first names, or *Skip for now*.
2. *Add a message*: share it from WhatsApp, Mail or Photos (the NCShare extension), paste it, or photograph a letter.
   A shared message is read, then removed from the shared folder.
3. *Check what I found*: Add or Skip each thing, and pick who it's for. What's added, offered or skipped isn't
   offered again.
4. *To do* (deadlines, ticked when done), *This week* day by day (days off, events, every-week clubs, what's due),
   and *Later*.
5. Tap a thing: who it's for, *Add to calendar*, *Mark as done*, *Remove from my week*.
6. *Settings*: children, the evening heads-up and its time, *Delete everything on this phone*, and *Labs* (the
   earlier app and the reader check, which need an account).

## The parts

- `src/lib/family/store.ts`: the family's things in the phone's storage for the app (`nc.family.v1`). Pure functions,
  so the screens and the tests use the same code. Something unreadable is set aside under `nc.family.v1.unreadable`,
  never thrown away. Done deadlines go after two weeks, past events after a month.
- `src/lib/family/native.ts`: the evening heads-up and the calendar, with two plugins in the App target:
  - `ios/App/App/Plugins/HeadsUpPlugin.swift` sets local notifications. The next fortnight's heads-ups are worked
    out in the app and set again whenever the family's things change or the app opens, so nothing runs in the
    background. Each says what's on the next day and what to bring: "Tomorrow, Tuesday 5 January" / "Due for Ella:
    Pay £9.50 on ParentPay" / "Ella: Science Centre visit, 9am (bring a packed lunch)".
  - `ios/App/App/Plugins/FamilyCalendarPlugin.swift` opens the phone's own New Event screen, filled in: nothing is
    added unless the parent taps Add there, and on iOS 17 and later that needs no calendar permission. Before it opens,
    the clash check shows what's already on then: the family's own things, and the phone's calendar if the parent
    lets the app look (iOS asks once, with the purpose string in `Info.plist`). The calendar gets the name, the time
    and what to bring, never the message's words. Every-week clubs repeat every week.
- On the web, or in an iPhone build from before these plugins, the heads-up and *Add to calendar* don't show.

## Checking it on an iPhone

The web part reaches the app after Lovable's Publish → Update. The two plugins need an Xcode build (Product → Run on
the iPhone, or an archive for TestFlight). Then:

1. Add a thing for tomorrow with a time. A card offers the evening heads-up: *Turn on*, allow notifications.
2. Settings → Evening heads-up: set the time a few minutes ahead. The heads-up should arrive then (with the app
   closed or in the background).
3. Tap a timed thing → *Add to calendar*: iOS asks to see the calendar (either answer is fine), then the New Event
   screen opens filled in. Add it; the thing then says when it was added.
4. Add another thing at the same time and add it to the calendar too: *Already on then* lists the first one.
5. Share a message from WhatsApp to NeuralConnexions (needs the App Group, set on both targets): it should be waiting
   in *Check what I found* when the app opens.

Only whether each step worked, and any error, need to come back: not the messages or what was found in them.
