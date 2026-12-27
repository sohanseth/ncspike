# TestFlight for the first testers (phone-first MVP, week 4)

How to get the iPhone app to 3 to 5 testers. Everything here is done by the account holder in Xcode and App Store
Connect; nothing needs a terminal. Checked against Apple's help pages on 27 Dec 2026.

## Before the first upload

1. Run the app on a real iPhone from Xcode once and go through the checks in `docs/27-family-home.md` (heads-up,
   Add to calendar, sharing from WhatsApp). The simulator can't show everything a tester will see.
2. In App Store Connect → Business (or Agreements), accept any agreement that's waiting. Uploads stop until it's done.
3. The app's icon is the NeuralConnexions mark (`ios/App/App/Assets.xcassets/AppIcon.appiconset`), its name on the
   home screen is NeuralConnexions, and its privacy notice is https://ncspike.lovable.app/family/privacy.

## 1. Make the app in App Store Connect (once)

Apps → + → New App:
- Platform: iOS. Name: NeuralConnexions (if it's taken, add a word, such as "NeuralConnexions Family"; the name on
  the home screen stays NeuralConnexions).
- Primary language: English (U.K.). Bundle ID: `com.neuralconnexions.app`. SKU: `neuralconnexions-ios`.
- User access: Full access.

## 2. Upload a build from Xcode

1. Open `ios/App/App.xcodeproj`. At the top, pick **Any iOS Device (arm64)** as the destination.
2. App target → General: Version `1.0`, Build `1`. Every later upload needs a higher Build number (2, 3, …).
3. Product → **Archive**. When the Organizer opens: **Distribute App** → **App Store Connect** → **Upload**, and keep
   the defaults (automatic signing).
4. After about 10 to 30 minutes the build shows under the app's TestFlight tab. Apple asks about encryption the first
   time (export compliance). The app uses the iPhone's own HTTPS; the Labs part (the earlier app) also locks data
   between the Mac and the phone with standard algorithms. Read Apple's questions and answer for the app as it is;
   once you know the answer, it can go in `Info.plist` (`ITSAppUsesNonExemptEncryption`) so it isn't asked again.

## 3. Test information (TestFlight tab → Test Information)

**Beta App Description**

> NeuralConnexions finds the dates, deadlines and days off in your family's messages (school emails, class
> WhatsApps, club texts and letters) and puts them in one week, with a heads-up the evening before. It reads and
> keeps everything on your iPhone: no account, and nothing is sent anywhere.

**Feedback email**: the address testers should write to. The privacy notice tells them to use it.

**Privacy Policy URL**: `https://ncspike.lovable.app/family/privacy`

**Beta App Review Information**: your name, phone and email. Sign-in required: **off** (the family part needs no
account). Review notes:

> No account or sign-in is needed: the app opens on the family home. To try it, tap "Skip for now", then "Add a
> message" and paste: "The swimming gala is on Wednesday 14th January, 5-6pm. Please bring goggles." Messages are
> read on the device, with Apple's Foundation Models framework where available and built-in rules otherwise; nothing
> is sent to a server. Settings → Labs opens an earlier version of the app, which needs an account and isn't part of
> this test.

If Apple asks to see Labs as well, make an account for them in the app with an email and password (Google sign-in
doesn't work inside the app) and give those in Beta App Review Information.

**What to Test** (shown to testers with each build)

> Share a few school or club messages to NeuralConnexions (in WhatsApp, Mail or Photos: Share → NeuralConnexions),
> paste one, or photograph a letter. Check what it found: Add the right things, Skip the rest, and tap "Something
> wrong?" when a date or name is wrong. Try the evening heads-up and Add to calendar. After a week, go to Settings →
> How it's going → Share these numbers, and send them to me. They're only numbers: no names or messages.

## 4. Invite the testers

1. TestFlight tab → External Testing → **+** → a group, such as "Parents".
2. Add the build to the group. The first build goes to Apple's TestFlight review (often a day or two); later builds
   usually go straight out.
3. Invite by email, or turn on a **public link** and send it in WhatsApp. With a public link, testers' names and
   emails aren't shown to you.

Testers install **TestFlight** from the App Store, open the invite, and install NeuralConnexions. Builds expire after
90 days.

## If Apple's review says no

Apple may say an app that shows a website isn't enough of an app (guideline 4.2). This one reads messages on the
phone, has a Share extension, sets its own heads-ups and adds to the calendar, so say that in the reply. Send any
rejection's wording back: it decides what to change.
