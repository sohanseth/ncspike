/**
 * Sheets for Today: source, sources, add a message, correction and the message preview. Bottom sheet on a phone,
 * dialog at 768, side panel at 1024. Focus moves to the title on opening and back to the opener on closing; when the
 * opener has gone, it lands on the page's main heading instead of being lost.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import type { Action, CorrectionSheetView, Field, OccurrenceView, SourceHealth, SourceRef } from "@/lib/today/contract-v1";
import { SOURCE_KIND, actionLabel, sourceHealthText, when } from "@/lib/today/preview";
import { btnPrimary, btnSecondary, btnText, label } from "./DecisionCard";

type Zone = { timeZone: string; today: string };
// max-h follows the visible height (dvh), so the sheet stays inside what is left above an open keyboard.
const panel =
  "max-h-[90dvh] gap-0 motion-reduce:animate-none! overflow-y-auto overflow-x-hidden overscroll-contain border-line bg-canvas p-5 text-ink max-md:bottom-0 max-md:top-auto max-md:max-w-none max-md:translate-y-0 max-md:rounded-t-2xl md:max-w-[560px] md:rounded-2xl lg:left-auto lg:right-0 lg:top-0 lg:h-dvh lg:max-h-none lg:max-w-[420px] lg:translate-x-0 lg:translate-y-0 lg:rounded-none";
export const sheetInput =
  "min-h-11 w-full scroll-my-24 rounded-lg border border-line bg-canvas px-3 text-base text-ink focus-visible:outline-hidden focus-visible:ring-3 focus-visible:ring-action aria-invalid:border-uncertain";
const quoteBox = "rounded-xl border border-line bg-action-surface px-3 py-3 text-base leading-6 [overflow-wrap:anywhere]";

/** Where focus goes when the control that opened a sheet is no longer on the page. */
function focusFallback() {
  const target = document.querySelector<HTMLElement>("main h1") ?? document.querySelector<HTMLElement>("main");
  if (!target) return;
  if (!target.hasAttribute("tabindex")) target.setAttribute("tabindex", "-1");
  target.focus();
}

export function SheetShell({ open, onClose, title, description, children }: { open: boolean; onClose: () => void; title: string; description: string; children: ReactNode }) {
  const opener = useRef<HTMLElement | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  return (
    <Dialog open={open} onOpenChange={(next) => (next ? undefined : onClose())}>
      <DialogContent
        className={panel}
        onOpenAutoFocus={(event) => {
          // Focus moves to the title; remember the opener so focus can go back to it on close.
          const from = document.activeElement;
          opener.current = from instanceof HTMLElement && from !== document.body ? from : null;
          event.preventDefault();
          heading.current?.focus();
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          // A sheet that opened another sheet, or moved the page on, has already put focus somewhere sensible.
          const active = document.activeElement;
          const closing = event.target instanceof Node ? event.target : null;
          if (active instanceof HTMLElement && active !== document.body && active.isConnected && !closing?.contains(active)) return;
          if (opener.current?.isConnected) opener.current.focus();
          else focusFallback();
        }}
      >
        <DialogTitle ref={heading} tabIndex={-1} className="pr-8 font-display text-xl font-semibold outline-hidden">
          {title}
        </DialogTitle>
        <DialogDescription className="mt-1 text-sm text-ink-muted">{description}</DialogDescription>
        <div className="mt-4 space-y-4">{children}</div>
      </DialogContent>
    </Dialog>
  );
}

export function SourceSheet({
  source,
  why,
  zone,
  onClose,
  onCorrect,
}: {
  source: SourceRef | null;
  why: string;
  zone: Zone;
  onClose: () => void;
  /** When given, the sheet offers the way to put right what was read from this message. */
  onCorrect?: () => void;
}) {
  return (
    <SheetShell open={!!source} onClose={onClose} title="Source" description="The words this rests on. The original is never edited.">
      {source ? (
        <>
          <blockquote className={quoteBox}>“{source.quote}”</blockquote>
          <dl className="grid grid-cols-[minmax(0,6.5rem)_minmax(0,1fr)] gap-x-2 gap-y-2 text-sm [overflow-wrap:anywhere]">
            <dt className="text-ink-muted">From</dt>
            <dd>{source.label}</dd>
            <dt className="text-ink-muted">How it arrived</dt>
            <dd>{SOURCE_KIND[source.kind]}</dd>
            <dt className="text-ink-muted">Received</dt>
            <dd>{source.receivedAt ? when(source.receivedAt, zone) : "The message doesn't say"}</dd>
            <dt className="text-ink-muted">Added by you</dt>
            <dd>{when(source.addedAt, zone)}</dd>
          </dl>
          <div>
            <h3 className={label}>Why this is shown</h3>
            <p className="mt-1 text-base">{why}</p>
          </div>
          <div className="grid gap-2">
            {onCorrect ? (
              <button type="button" className={btnSecondary} onClick={onCorrect}>
                Something's wrong: change it
              </button>
            ) : null}
            <button type="button" className={btnSecondary} onClick={onClose}>
              Close
            </button>
          </div>
        </>
      ) : null}
    </SheetShell>
  );
}

export function SourcesSheet({ sources, open, zone, onClose }: { sources: SourceHealth[]; open: boolean; zone: Zone; onClose: () => void }) {
  return (
    <SheetShell open={open} onClose={onClose} title="Sources" description="Where today's information comes from, and when each was last heard from.">
      {sources.length > 0 ? (
        <ul className="divide-y divide-line">
          {sources.map((s) => (
            <li key={s.key} className="py-3 text-base [overflow-wrap:anywhere]">
              <p className="font-medium">{s.label}</p>
              <p className="text-sm text-ink-muted">{sourceHealthText(s, zone)}</p>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-base text-ink-muted">Nothing yet. I only know about messages you add.</p>
      )}
      <button type="button" className={btnSecondary} onClick={onClose}>
        Close
      </button>
    </SheetShell>
  );
}

/** The manual way round anything that can't be read: the parent's own weekly things, typed by hand. */
export function ManualAlternative({ className = btnSecondary }: { className?: string }) {
  return (
    <Link to="/family" className={className}>
      Add it yourself in Your week
    </Link>
  );
}

/**
 * Add a message, as the preview shows it. It offers what the build supports: pasting text, the made-up example, and
 * how to share text from another app on the iPhone. Only the example can be "read" here; nothing is kept.
 */
export function AddMessageSheet({ open, example, onClose, onReadExample }: { open: boolean; example: { text: string; from: string }; onClose: () => void; onReadExample: () => void }) {
  const [text, setText] = useState("");
  const [from, setFrom] = useState("");
  const [note, setNote] = useState("");
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (!open) return;
    setText("");
    setFrom("");
    setNote("");
  }, [open]);
  return (
    <SheetShell open={open} onClose={onClose} title="Add a message" description="Paste the text of one message. It stays on this phone.">
      <div>
        <label htmlFor="add-text" className="text-sm font-medium">
          The message
        </label>
        <textarea
          id="add-text"
          ref={box}
          rows={4}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setNote("");
          }}
          aria-describedby="add-scope"
          className={`mt-1 py-2 ${sheetInput}`}
        />
        <p id="add-scope" className="mt-1 text-sm text-ink-muted">
          I read only what's in this box: not your other messages, photos or contacts.
        </p>
      </div>
      <div>
        <label htmlFor="add-from" className="text-sm font-medium">
          Who it's from (optional)
        </label>
        <input id="add-from" value={from} maxLength={60} onChange={(e) => setFrom(e.target.value)} className={`mt-1 ${sheetInput}`} />
      </div>
      <button
        type="button"
        className={`${btnText} -ml-2`}
        onClick={() => {
          setText(example.text);
          setFrom(example.from);
          setNote("");
          box.current?.focus();
        }}
      >
        Use the made-up example
      </button>
      <p role="status" className={note ? "rounded-xl bg-stale-surface px-3 py-2 text-sm text-stale" : "sr-only"}>
        {note}
      </p>
      <button
        type="button"
        className={btnPrimary}
        onClick={() => {
          if (!text.trim()) {
            setNote("Paste or type a message first.");
            return void box.current?.focus();
          }
          if (text.trim() === example.text) return onReadExample();
          setNote("This preview reads only the made-up example. Nothing was read or kept.");
        }}
      >
        Read it
      </button>
      <details className="rounded-xl border border-line px-3">
        <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium focus-visible:outline-hidden focus-visible:ring-3 focus-visible:ring-action">
          Other ways to add one
        </summary>
        <div className="space-y-2 pb-3 text-sm text-ink-muted">
          <p>On your iPhone: select the text in Messages or Mail, tap Share, then choose NeuralConnexions. Only that text is passed across.</p>
          <p>A photo of a letter can be added in Your week.</p>
          <ManualAlternative className={`${btnText} -ml-2`} />
        </div>
      </details>
    </SheetShell>
  );
}

const FIELD_LABEL: Record<Field, string> = { time: "Time", date: "Date", person: "Who it's for", place: "Place", title: "Title" };
const WRONG = { date: "Wrong date", name: "Wrong name", notReal: "Not real" } as const;
type CorrectionField = CorrectionSheetView["fields"][number];

function addYear(date: string, years: number): string {
  return `${Number(date.slice(0, 4)) + years}${date.slice(4)}`;
}
/** The contract's rules for one field. Returns the words to show, or null when the value is allowed. */
export function correctionProblem(f: CorrectionField, value: string, today: string): string | null {
  const v = value.trim();
  const name = FIELD_LABEL[f.field];
  if (!v) return f.required ? `${name} is needed.` : null;
  if (f.input === "time" && !/^([01]\d|2[0-3]):[0-5]\d$/.test(v)) return "Give the time as hours and minutes, for example 15:15.";
  if (f.input === "date" && (!/^\d{4}-\d{2}-\d{2}$/.test(v) || v < addYear(today, -1) || v > addYear(today, 1))) return "Choose a date within a year of today.";
  if (f.input === "choice" && !(f.choices ?? []).includes(v)) return "Choose one from the list.";
  if (f.input === "text" && v.length > 80) return `${name} can be 80 characters at most.`;
  return null;
}

export function CorrectionSheet({
  view,
  open,
  onClose,
  onSave,
  onNotReal,
}: {
  view: CorrectionSheetView;
  open: boolean;
  onClose: () => void;
  onSave: () => void;
  /** "Not real" is offered only when this is given. */
  onNotReal?: () => void;
}) {
  const [values, setValues] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [summary, setSummary] = useState("");
  const [scope, setScope] = useState<string>(view.defaultScope);
  useEffect(() => {
    if (!open) return;
    setValues(Object.fromEntries(view.fields.map((f) => [f.field, f.value ?? ""])));
    setErrors({});
    setSummary("");
    setScope(view.defaultScope);
  }, [open, view]);
  const focusField = (field: string) => document.getElementById(`correct-${field}`)?.focus();
  const reasons = view.wrongReasons.filter((r) => (r === "notReal" ? !!onNotReal : view.fields.some((f) => f.field === (r === "date" ? "date" : "person"))));

  return (
    <SheetShell open={open} onClose={onClose} title="Change" description="Edit what the message got wrong, then confirm.">
      <div>
        <h3 className={label}>The message says</h3>
        <blockquote className={`mt-1 ${quoteBox}`}>“{view.source.quote}”</blockquote>
      </div>
      <form
        noValidate
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          const found: Record<string, string> = {};
          for (const f of view.fields) {
            const problem = correctionProblem(f, values[f.field] ?? "", view.today);
            if (problem) found[f.field] = problem;
          }
          setErrors(found);
          const first = view.fields.find((f) => found[f.field]);
          if (first) {
            setSummary("Check the highlighted details.");
            return focusField(first.field);
          }
          const changed = view.fields.some((f) => (values[f.field] ?? "") !== (f.value ?? "") || f.uncertain);
          if (!changed) return setSummary("Nothing has changed.");
          setSummary("");
          onSave();
        }}
      >
        {view.fields.map((f) => {
          const id = `correct-${f.field}`;
          const error = errors[f.field];
          const hints = [f.fromMessage ? `${id}-said` : "", f.uncertain ? `${id}-why` : "", error ? `${id}-error` : ""].filter(Boolean).join(" ");
          const shared = {
            id,
            value: values[f.field] ?? "",
            "aria-invalid": error ? (true as const) : undefined,
            "aria-describedby": hints || undefined,
            "aria-required": f.required || undefined,
            className: `mt-1 ${sheetInput}`,
          };
          const set = (value: string) => setValues((prev) => ({ ...prev, [f.field]: value }));
          return (
            <div key={f.field}>
              <label htmlFor={id} className="text-sm font-medium">
                {FIELD_LABEL[f.field]}
                {f.required ? null : <span className="font-normal text-ink-muted"> (optional)</span>}
              </label>
              {f.input === "choice" ? (
                <select {...shared} onChange={(e) => set(e.target.value)}>
                  {f.required ? null : <option value="">Nobody in particular</option>}
                  {(f.choices ?? []).map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              ) : (
                <input {...shared} type={f.input} maxLength={f.input === "text" ? 80 : undefined} onChange={(e) => set(e.target.value)} />
              )}
              {f.fromMessage ? (
                <p id={`${id}-said`} className="mt-1 text-sm text-ink-muted">
                  The message says: {f.fromMessage}
                </p>
              ) : null}
              {f.uncertain ? (
                <p id={`${id}-why`} className="mt-1 text-sm text-uncertain">
                  {f.uncertain.why}
                </p>
              ) : null}
              {error ? (
                <p id={`${id}-error`} className="mt-1 text-sm font-medium text-uncertain">
                  {error}
                </p>
              ) : null}
            </div>
          );
        })}
        {view.scopes.length > 1 ? (
          <fieldset>
            <legend className="text-sm font-medium">Applies to</legend>
            <div className="mt-1 grid gap-1">
              {view.scopes.map((s) => (
                <label key={s} className="flex min-h-11 items-center gap-3 text-base">
                  <input type="radio" name="scope" value={s} checked={scope === s} onChange={() => setScope(s)} className="size-5 shrink-0 accent-(--action)" />
                  {s === "occurrence" ? "Only today" : "Every week"}
                </label>
              ))}
            </div>
          </fieldset>
        ) : null}
        <p role="alert" className={summary ? "text-sm font-medium text-uncertain" : "sr-only"}>
          {summary}
        </p>
        <button type="submit" className={btnPrimary}>
          Confirm change
        </button>
      </form>
      {reasons.length > 0 ? (
        <div>
          <h3 className={label}>This isn't right</h3>
          <div className="mt-2 grid gap-2 sm:grid-cols-3">
            {reasons.map((r) => (
              <button
                key={r}
                type="button"
                className={btnSecondary}
                aria-label={r === "notReal" ? "Not real: remove this" : `${WRONG[r]}: go to that detail`}
                onClick={() => (r === "notReal" ? onNotReal?.() : focusField(r === "date" ? "date" : "person"))}
              >
                {WRONG[r]}
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </SheetShell>
  );
}

const INCLUDES = { person: "name", time: "time", date: "date", place: "place" } as const;

export function DraftSheet({ lead, open, onClose, onAction }: { lead: OccurrenceView; open: boolean; onClose: () => void; onAction: (a: Action) => void }) {
  const d = lead.draft;
  const share = lead.actions.find((a) => a.kind === "share_draft" && !a.disabledReason);
  const discard = lead.actions.find((a) => a.kind === "discard_draft" && !a.disabledReason);
  const go = (a: Action) => {
    onClose();
    onAction(a);
  };
  return (
    <SheetShell open={open} onClose={onClose} title="Message preview" description="Nothing has left this device.">
      <blockquote className={quoteBox}>{d.text}</blockquote>
      <p className="text-sm text-ink-muted [overflow-wrap:anywhere]">
        Includes: {d.includes.map((i) => (i === "person" && lead.shareName ? `${lead.shareName}'s name` : INCLUDES[i])).join(", ")}. Leaves out: your
        calendar and the original message.
      </p>
      <p className="text-sm text-ink-muted">
        {d.recipientLabel ? `For: ${d.recipientLabel}, as you typed it. ` : ""}You pick the person and the app in the share sheet. I can't see who you
        choose or whether it's sent.
      </p>
      <div className="grid gap-2">
        {share ? (
          <button type="button" className={btnPrimary} onClick={() => go(share)}>
            Open the share sheet
          </button>
        ) : null}
        {discard ? (
          <button type="button" className={btnSecondary} onClick={() => go(discard)}>
            {actionLabel(discard, lead)}
          </button>
        ) : null}
        <button type="button" className={btnSecondary} onClick={onClose}>
          Close
        </button>
      </div>
    </SheetShell>
  );
}
