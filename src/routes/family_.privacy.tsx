/**
 * The privacy notice for the family part of the iPhone app (phone-first MVP, week 4).
 *
 * Route: `/family/privacy` (not nested in /family's page). Plain words, for parents testing the app. Keep it true:
 * if what the app does with data changes, change this page in the same commit.
 */
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";

export const Route = createFileRoute("/family_/privacy")({
  component: FamilyPrivacy,
  head: () => ({
    meta: [
      { title: "Privacy — NeuralConnexions on your iPhone" },
      {
        name: "description",
        content:
          "How the NeuralConnexions iPhone app keeps your family's messages and week on your phone.",
      },
    ],
  }),
});

const UPDATED = "27 December 2026";

function Part({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <h2 className="font-display text-lg">{title}</h2>
      <div className="space-y-2 text-foreground/85">{children}</div>
    </section>
  );
}

function FamilyPrivacy() {
  return (
    <div className="min-h-dvh bg-background text-foreground">
      <article className="mx-auto max-w-md space-y-7 px-4 pb-[calc(env(safe-area-inset-bottom)+40px)] pt-[calc(env(safe-area-inset-top)+16px)] leading-relaxed">
        <Link
          to="/family"
          className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-[var(--brand-ink)]"
        >
          <ArrowLeft className="size-4" aria-hidden /> Your week
        </Link>
        <header className="space-y-2">
          <h1 className="font-display text-[28px] leading-tight">How your data is kept</h1>
          <p className="text-foreground/85">
            NeuralConnexions reads the messages you give it and finds the dates, deadlines and days
            off in them. It does this on your iPhone. This page says what that means for your data.
            It's a test version, so if anything here changes, this page changes first.
          </p>
          <p className="text-sm text-muted-foreground">Updated {UPDATED}</p>
        </header>

        <Part title="Your messages stay on your phone">
          <p>
            When you share, paste or photograph a message, your iPhone reads it: with Apple's
            on-device model where your iPhone has it, and with the app's own rules otherwise. The
            message isn't sent to us, to a server, or to any AI service.
          </p>
          <p>
            A message you share from another app is removed from the app's shared folder once it's
            been read.
          </p>
        </Part>

        <Part title="What's kept, and where">
          <p>
            Your children's first names, the things you add, anything waiting to be checked, your
            settings, and the sentence each thing came from (so you can see why it was found).
            They're kept in the app's storage on this phone. We can't see them, and we don't keep a
            copy.
          </p>
          <p>
            To remove everything, go to Settings, then Delete everything on this phone. Deleting the
            app removes it too.
          </p>
        </Part>

        <Part title="Your calendar">
          <p>
            Something goes into your calendar only when you tap Add on your iPhone's own New Event
            screen. It gets the name, the time and what to bring, never the message's words. Your
            calendar may sync it to iCloud, Google or Outlook, as it does your other events.
          </p>
          <p>
            If you let the app see your calendar, it looks at what's on at that time, on your phone,
            to show you a clash. It doesn't keep or send what it sees. You can change this in your
            iPhone's Settings, under Privacy &amp; Security, then Calendars.
          </p>
        </Part>

        <Part title="Evening heads-ups">
          <p>
            Heads-ups are notifications your iPhone sets for itself: nothing goes through a server.
            Like other notifications, their words can show on your lock screen. To hide them, go to
            your iPhone's Settings, then Notifications, then Show Previews.
          </p>
        </Part>

        <Part title="How it's going">
          <p>
            The app counts things like how many messages it read and how many things you added or
            said were wrong. These are just numbers, with no names, messages or what was found, and
            they stay on your phone unless you choose Share these numbers in Settings.
          </p>
        </Part>

        <Part title="Opening the app">
          <p>
            The app's screens come from our website, ncspike.lovable.app, and its fonts come with
            it. Like any website, the service that hosts it sees the connection (such as your IP
            address and the kind of phone), but not your messages or your week, which never leave
            your phone.
          </p>
        </Part>

        <Part title="Testing with TestFlight">
          <p>
            While you test, Apple's TestFlight app shares crash reports and some usage information
            with us. Feedback you send through TestFlight comes to us with your name and email,
            unless you joined with a public link. Apple explains this on its{" "}
            <a
              href="https://www.apple.com/legal/privacy/data/en/test-flight/"
              className="font-medium text-[var(--brand-ink)] underline underline-offset-4"
              target="_blank"
              rel="noreferrer"
            >
              TestFlight &amp; Privacy page
            </a>
            .
          </p>
        </Part>

        <Part title="Labs">
          <p>
            If you also have an account for the earlier NeuralConnexions app, Settings shows Labs,
            which opens it. It works differently, and its own Privacy page explains how. Nothing in
            your week is shared with it.
          </p>
        </Part>

        <Part title="Questions">
          <p>
            Write to the feedback address shown for NeuralConnexions in the TestFlight app, or ask
            the person who invited you to test.
          </p>
        </Part>
      </article>
    </div>
  );
}
