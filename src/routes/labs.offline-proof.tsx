/**
 * /labs/offline-proof: assignment 05's device proof (Claude Code). Made-up data only: Maya's drama club and notice 73.
 * It reads the notice with the rules and, when this iPhone has it, Apple's on-device model (no remote fallback), shows
 * the change with its evidence, lets you edit and approve the time, saves it on this phone and sets one local reminder.
 * A test harness, not a product screen. Steps and what to record: docs/30-offline-proof.md.
 * Roll back: delete this file and src/lib/today/offline.ts, then regenerate the route tree.
 */
import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { ModelCall } from "@/lib/reader/family-engine";
import {
  appleModel,
  nativePlugins,
  todayHere,
  type NativePlugins,
} from "@/lib/reader/phone-reader";
import {
  dayWords,
  familyPlugins,
  headsUpPlan,
  localNow,
  type FamilyPlugins,
} from "@/lib/family/native";
import { loadFamily } from "@/lib/family/store";
import {
  NOTICE_73,
  NOTICE_73_CORRECTED,
  approve,
  clock12,
  edit,
  emptyState,
  headsUpsFor,
  load,
  readNotice,
  receive,
  save,
  seedSeries,
  skip,
  week,
  type OfflineState,
  type Proposal,
  type ReaderRun,
  type Storage,
} from "@/lib/today/offline";

export const Route = createFileRoute("/labs/offline-proof")({
  head: () => ({
    meta: [
      { title: "Offline proof (made-up data) — NeuralConnexions" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: OfflineProof,
});

interface LogRow {
  at: string;
  step: string;
  detail: string;
  online: boolean;
  newRequests: string[]; // hosts this page asked for since the step before
}

const local = (): Storage | null => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
};
let actionSeq = 0;
const actionId = () => `act-${Date.now()}-${++actionSeq}`;

function OfflineProof() {
  const [today, setToday] = useState("");
  const [state, setState] = useState<OfflineState | null>(null);
  const [text, setText] = useState(NOTICE_73);
  const [runs, setRuns] = useState<ReaderRun[]>([]);
  const [model, setModel] = useState<{ call: ModelCall | null; reason: string } | null>(null);
  const [plugins, setPlugins] = useState<NativePlugins>({});
  const [own, setOwn] = useState<FamilyPlugins>({});
  const [reminders, setReminders] = useState("not checked");
  const [message, setMessage] = useState("");
  const [log, setLog] = useState<LogRow[]>([]);
  const [busy, setBusy] = useState(false);
  const seen = useRef(0);

  const record = useCallback((step: string, detail: string) => {
    const entries = performance.getEntriesByType("resource");
    const hosts = new Map<string, number>();
    for (const e of entries.slice(seen.current)) {
      let h = e.name.slice(0, 40);
      try {
        h = new URL(e.name).host;
      } catch {
        /* not a URL */
      }
      hosts.set(h, (hosts.get(h) || 0) + 1);
    }
    const fresh = [...hosts].map(([h, n]) => (n > 1 ? `${h} ×${n}` : h));
    seen.current = entries.length;
    setLog((l) => [
      ...l,
      { at: localNow(), step, detail, online: navigator.onLine, newRequests: fresh },
    ]);
  }, []);

  const change = useCallback((next: OfflineState) => {
    const kv = local();
    if (kv) save(kv, next);
    setState(next);
  }, []);

  useEffect(() => {
    const t = todayHere();
    setToday(t);
    const kv = local();
    const loaded = kv ? load(kv, seedSeries(t)) : { state: emptyState(seedSeries(t)), error: "" };
    setState(loaded.state);
    if (loaded.error) setMessage(loaded.error);
    void (async () => {
      const p = await nativePlugins();
      setPlugins(p);
      const m = await appleModel(p);
      setModel({ call: m.model, reason: m.reason });
      const fp = await familyPlugins();
      setOwn(fp);
      if (fp.HeadsUp) setReminders((await fp.HeadsUp.status()).status);
      else setReminders("not in this build");
      record(
        "opened",
        `model: ${m.model ? "available" : m.reason}; ${navigator.userAgent.match(/OS [\d_]+/)?.[0] ?? "not iOS"}`,
      );
    })();
  }, [record]);

  if (!state)
    return <main className="mx-auto max-w-xl p-6 text-sm text-muted-foreground">Opening…</main>;

  const pending = state.proposals.filter((p) => p.status === "pending");
  const rows = today ? week(state, today, 14) : [];

  async function readIt(notice: string, label: string) {
    if (!state) return;
    setBusy(true);
    setMessage("");
    try {
      const r = await readNotice(notice, state, { today, model: model?.call ?? null });
      setRuns(r.runs);
      const got = receive(state, notice, r.proposals, localNow());
      change(got.state);
      const parts = r.runs.map(
        (x) =>
          `${x.reader} ${x.ms} ms, ${x.items} items${x.error ? `, error: ${x.error}` : ""}${x.used ? "" : " (not used)"}`,
      );
      record(label, `${got.outcome}; ${parts.join("; ")}`);
      if (got.outcome === "duplicate") setMessage("The same notice again: nothing changed.");
      if (got.outcome === "nothing") setMessage("Nothing in it changes Maya's drama club.");
    } catch (e) {
      setMessage(`Couldn't read it: ${String((e as Error)?.message || e)}`);
      record(label, `error: ${String(e)}`);
    } finally {
      setBusy(false);
    }
  }

  async function useShared() {
    const inbox = plugins.SharedInbox;
    if (!inbox) return setMessage("Sharing to the app isn't in this build.");
    const items = (await inbox.list()).items.filter((i) => i.kind === "text" && i.text);
    if (!items.length)
      return setMessage(
        "Nothing shared yet. Select the notice in Notes, tap Share, then this app.",
      );
    setText(items[items.length - 1].text!);
    record("shared text", `${items.length} shared item(s); used the newest`);
  }

  async function approveIt(p: Proposal) {
    if (!state) return;
    let allowed = reminders === "allowed";
    if (own.HeadsUp && reminders === "notAsked") {
      const r = (await own.HeadsUp.request()).status;
      setReminders(r);
      allowed = r === "allowed";
    }
    const occ = state.occurrences[p.occurrenceId];
    const r = approve(state, p.id, {
      actionId: actionId(),
      expectedRevision: occ ? occ.revision : 1,
      now: localNow(),
      remindersAllowed: allowed,
    });
    if (!r.ok) return setMessage(r.error || "Not approved.");
    change(r.state);
    let set = 0;
    if (own.HeadsUp && allowed) {
      const now = localNow();
      const items = [...headsUpPlan(loadFamily(), now), ...headsUpsFor(r.state, now)]; // the plugin replaces them all
      set = (await own.HeadsUp.schedule({ items })).set;
    }
    const rem = r.state.occurrences[p.occurrenceId].reminder;
    record(
      "approved",
      `revision ${r.state.occurrences[p.occurrenceId].revision}; edits ${p.edits}; reminder ${rem.state}${rem.at ? ` at ${rem.at}` : ""}; ${set} heads-up(s) set`,
    );
  }

  function editIt(p: Proposal, field: "time" | "place" | "date", value: string) {
    if (!state) return;
    const r = edit(state, p.id, field, value, { actionId: actionId(), at: localNow(), today });
    if (!r.ok) return setMessage(r.error || "Not saved.");
    change(r.state);
    record("edited", `${field} → ${value}`);
  }

  function results(): string {
    return [
      "NeuralConnexions offline proof (made-up data)",
      `device: ${navigator.userAgent}`,
      `model: ${model?.call ? "available" : model?.reason}`,
      `reminders: ${reminders}`,
      ...log.map(
        (r) =>
          `${r.at} | ${r.step} | ${r.detail} | online ${r.online} | requests ${r.newRequests.length ? r.newRequests.join(", ") : "none"}`,
      ),
      ...rows.map((w) => `week ${w.date} rev ${w.revision} ${w.label}`),
    ].join("\n");
  }

  return (
    <main className="mx-auto max-w-xl space-y-6 p-5 pb-16 text-sm">
      <header className="space-y-1">
        <h1 className="text-xl font-semibold">Offline proof</h1>
        <p className="text-muted-foreground">
          Made-up data: Maya's drama club and one school notice. Reading, saving and the reminder
          happen on this phone.
        </p>
      </header>

      <section className="space-y-1 rounded-md border p-3">
        <h2 className="font-medium">This iPhone</h2>
        <p>Apple's model: {model ? (model.call ? "available" : model.reason) : "checking…"}</p>
        <p>Reminders: {reminders}</p>
        <p>
          Network: {typeof navigator !== "undefined" && navigator.onLine ? "online" : "offline"}
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="font-medium">The notice</h2>
        <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={4} />
        <div className="flex flex-wrap gap-2">
          <Button disabled={busy || !text.trim()} onClick={() => void readIt(text, "read")}>
            Read it
          </Button>
          <Button variant="outline" onClick={() => void useShared()}>
            Use the last shared text
          </Button>
        </div>
        {runs.length > 0 && (
          <table className="w-full text-left tabular-nums">
            <thead>
              <tr className="text-muted-foreground">
                <th>Reader</th>
                <th>Time</th>
                <th>Items</th>
                <th>Error</th>
              </tr>
            </thead>
            <tbody>
              {runs.map((r) => (
                <tr key={r.reader}>
                  <td>{r.reader === "model" ? "Apple's model" : "Rules"}</td>
                  <td>{r.ms} ms</td>
                  <td>{r.items}</td>
                  <td>{r.error || (r.used ? "" : "not used")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {message && <p role="status">{message}</p>}
      </section>

      {pending.map((p) => (
        <section key={p.id} className="space-y-3 rounded-md border p-3">
          <h2 className="font-medium">
            {p.kind === "revision"
              ? "A newer notice changes what you approved"
              : "Check this change"}
          </h2>
          <p>
            {p.change.cancelled ? "Drama club is cancelled" : "Drama club changes"} on{" "}
            {dayWords(p.date)}. {p.change.time ? `Collect at ${clock12(p.change.time)}` : ""}
            {p.change.place ? ` from the ${p.change.place}` : ""}.
          </p>
          <ul className="space-y-1">
            {p.evidence.map((e, i) => (
              <li key={i} className="text-muted-foreground">
                {e.field} · {e.by}: “{e.quote}”
              </li>
            ))}
          </ul>
          {Object.entries(p.uncertain).map(([f, why]) => (
            <p key={f} className="font-medium">
              Check the {f}: {why}
            </p>
          ))}
          <div className="flex flex-wrap items-end gap-3">
            <label className="space-y-1">
              <span className="block text-muted-foreground">Time</span>
              <input
                type="time"
                defaultValue={p.change.time ?? ""}
                className="rounded border px-2 py-1"
                onBlur={(e) =>
                  e.target.value &&
                  e.target.value !== p.change.time &&
                  editIt(p, "time", e.target.value)
                }
              />
            </label>
            {p.uncertain.date && (
              <label className="space-y-1">
                <span className="block text-muted-foreground">Day</span>
                <input
                  type="date"
                  defaultValue={p.date}
                  className="rounded border px-2 py-1"
                  onBlur={(e) => e.target.value && editIt(p, "date", e.target.value)}
                />
              </label>
            )}
          </div>
          <div className="flex gap-2">
            <Button onClick={() => void approveIt(p)}>Approve</Button>
            <Button
              variant="outline"
              onClick={() => {
                change(skip(state, p.id, { actionId: actionId(), at: localNow() }));
                record("skipped", p.occurrenceId);
              }}
            >
              Skip
            </Button>
          </div>
        </section>
      ))}

      <section className="space-y-1">
        <h2 className="font-medium">The next two weeks</h2>
        {rows.map((w) => (
          <p key={w.occurrenceId} className={w.changed ? "font-medium" : ""}>
            {dayWords(w.date)} · {w.label}{" "}
            {w.changed ? `(changed, revision ${w.revision})` : "(as usual)"}
          </p>
        ))}
      </section>

      <section className="space-y-2">
        <h2 className="font-medium">Tests</h2>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => void readIt(NOTICE_73, "same notice again")}
          >
            Add the same notice again
          </Button>
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => void readIt(NOTICE_73_CORRECTED, "corrected notice")}
          >
            Add the corrected notice (3:30 pm)
          </Button>
          <Button variant="outline" onClick={() => window.location.reload()}>
            Restart this page
          </Button>
          <Button
            variant="outline"
            onClick={() => {
              change(emptyState(seedSeries(today)));
              setRuns([]);
              record("started again", "");
            }}
          >
            Start again
          </Button>
          <Button
            variant="outline"
            onClick={() =>
              void navigator.clipboard
                .writeText(results())
                .then(() => setMessage("Results copied. Paste them into the chat."))
                .catch(() => setMessage("Couldn't copy. Take a screenshot of the log instead."))
            }
          >
            Copy results
          </Button>
        </div>
      </section>

      <section className="space-y-1">
        <h2 className="font-medium">Log</h2>
        {log.map((r, i) => (
          <p key={i} className="tabular-nums text-muted-foreground">
            {r.at.slice(11)} · {r.step} · {r.detail} · {r.online ? "online" : "offline"} · requests:{" "}
            {r.newRequests.length ? r.newRequests.join(", ") : "none"}
          </p>
        ))}
        {state.activity.slice(0, 8).map((a, i) => (
          <p key={`a${i}`} className="text-muted-foreground">
            {a.at.slice(11)} · {a.summary}
          </p>
        ))}
      </section>

      <Link to="/family" className="underline">
        Back to Your week
      </Link>
    </main>
  );
}
