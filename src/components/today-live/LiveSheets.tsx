/**
 * The live Today's sheets (assignment 06, Claude Code): add a message, change details, share a message and note a
 * check. They copy the look of Lovable's sheets (src/components/today/TodaySheets.tsx) and use its button styles; they
 * exist because the preview's correction and draft sheets save nothing and the preview has no add or check sheet.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { btnPrimary, btnSecondary, btnText, label } from "@/components/today/DecisionCard";
import type {
  CorrectionSheetView,
  Field,
  ManualCheck,
  OccurrenceView,
} from "@/lib/today/contract-v1";

const panel =
  "max-h-[90dvh] gap-0 motion-reduce:animate-none! overflow-y-auto border-line bg-canvas p-5 text-ink max-md:bottom-0 max-md:top-auto max-md:max-w-none max-md:translate-y-0 max-md:rounded-t-2xl md:max-w-[560px] md:rounded-2xl lg:left-auto lg:right-0 lg:top-0 lg:h-dvh lg:max-h-none lg:max-w-[420px] lg:translate-x-0 lg:translate-y-0 lg:rounded-none";
const input =
  "min-h-11 w-full rounded-lg border border-line bg-canvas px-3 text-base text-ink focus-visible:outline-hidden focus-visible:ring-3 focus-visible:ring-action";

function Shell({
  open,
  onClose,
  title,
  description,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description: string;
  children: ReactNode;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  return (
    <Dialog open={open} onOpenChange={(next) => (next ? undefined : onClose())}>
      <DialogContent
        className={panel}
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          heading.current?.focus();
        }}
      >
        <DialogTitle
          ref={heading}
          tabIndex={-1}
          className="pr-8 font-display text-xl font-semibold outline-hidden"
        >
          {title}
        </DialogTitle>
        <DialogDescription className="mt-1 text-sm text-ink-muted">{description}</DialogDescription>
        <div className="mt-4 space-y-4">{children}</div>
      </DialogContent>
    </Dialog>
  );
}

export function AddMessageSheet({
  open,
  onClose,
  onRead,
  busy,
  sharedText,
  example,
  onExample,
}: {
  open: boolean;
  onClose: () => void;
  onRead: (text: string, from: string, kind: "pasted" | "shared" | "example") => void;
  busy: boolean;
  sharedText: (() => Promise<string | null>) | null;
  example: { notice: string; correction: string } | null;
  onExample: () => void;
}) {
  const [text, setText] = useState("");
  const [from, setFrom] = useState("");
  const [kind, setKind] = useState<"pasted" | "shared" | "example">("pasted");
  const [note, setNote] = useState("");
  useEffect(() => {
    if (!open) return;
    setText("");
    setFrom("");
    setKind("pasted");
    setNote("");
  }, [open]);
  return (
    <Shell
      open={open}
      onClose={onClose}
      title="Add a message"
      description="Paste or share only the message you want me to read. It stays on this phone."
    >
      <div>
        <label htmlFor="add-text" className="text-sm font-medium">
          The message
        </label>
        <textarea
          id="add-text"
          rows={5}
          value={text}
          onChange={(e) => setText(e.target.value)}
          className={`mt-1 py-2 ${input}`}
        />
      </div>
      <div>
        <label htmlFor="add-from" className="text-sm font-medium">
          Who it's from
        </label>
        <input
          id="add-from"
          value={from}
          onChange={(e) => setFrom(e.target.value)}
          placeholder="The school, the club, the group"
          className={`mt-1 ${input}`}
        />
      </div>
      <div className="flex flex-wrap gap-1">
        {sharedText ? (
          <button
            type="button"
            className={btnText}
            onClick={async () => {
              const t = await sharedText();
              if (t) {
                setText(t);
                setKind("shared");
              } else
                setNote(
                  "Nothing shared yet. In Messages or Mail, select the text, tap Share, then this app.",
                );
            }}
          >
            Use the last shared text
          </button>
        ) : null}
        {example ? (
          <>
            <button
              type="button"
              className={btnText}
              onClick={() => (
                setText(example.notice),
                setFrom("Oakfield Primary"),
                setKind("example")
              )}
            >
              Example notice
            </button>
            <button
              type="button"
              className={btnText}
              onClick={() => (
                setText(example.correction),
                setFrom("Oakfield Primary"),
                setKind("example")
              )}
            >
              Example correction (3:30 pm)
            </button>
          </>
        ) : (
          <button type="button" className={btnText} onClick={onExample}>
            Try it with made-up data
          </button>
        )}
      </div>
      {note ? <p className="text-sm text-ink-muted">{note}</p> : null}
      <button
        type="button"
        className={btnPrimary}
        disabled={busy || !text.trim()}
        onClick={() => onRead(text, from, kind)}
      >
        {busy ? "Reading…" : "Read it"}
      </button>
    </Shell>
  );
}

const FIELD_LABEL: Record<Field, string> = {
  time: "Time",
  date: "Date",
  person: "Who it's for",
  place: "Place",
  title: "Title",
};
const WRONG = { date: "Wrong date", name: "Wrong name", notReal: "Not real" } as const;

export function LiveCorrectionSheet({
  view,
  open,
  onClose,
  onSave,
  onNotReal,
}: {
  view: CorrectionSheetView | null;
  open: boolean;
  onClose: () => void;
  onSave: (
    changes: { field: Field; value: string }[],
    scope: "occurrence" | "series",
  ) => string | null;
  onNotReal: () => void;
}) {
  const [values, setValues] = useState<Record<string, string>>({});
  const [scope, setScope] = useState<"occurrence" | "series">("occurrence");
  const [error, setError] = useState("");
  const firstFocus = useRef<string | null>(null);
  useEffect(() => {
    if (!open || !view) return;
    setValues(Object.fromEntries(view.fields.map((f) => [f.field, f.value ?? ""])));
    setScope(view.defaultScope);
    setError("");
    // Reset when the sheet opens or the occurrence changes, not when the page rebuilds the same view (it does every minute).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, view?.occurrenceId, view?.revision]);
  if (!view) return null;
  return (
    <Shell
      open={open}
      onClose={onClose}
      title="Change"
      description="Edit what the message got wrong, then confirm."
    >
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          const changes = view.fields
            .filter((f) => (values[f.field] ?? "") !== (f.value ?? ""))
            .map((f) => ({ field: f.field, value: values[f.field] ?? "" }));
          const unsure = view.fields.filter(
            (f) => f.uncertain && !changes.some((c) => c.field === f.field),
          );
          const confirmAsIs = unsure.map((f) => ({ field: f.field, value: values[f.field] ?? "" })); // confirming a question
          const all = [...changes, ...confirmAsIs];
          if (!all.length) return setError("Nothing has changed.");
          const problem = onSave(all, scope);
          if (problem) setError(problem);
        }}
      >
        {view.fields.map((f) => (
          <div key={f.field}>
            <label htmlFor={`live-${f.field}`} className="text-sm font-medium">
              {FIELD_LABEL[f.field]}
            </label>
            {f.input === "choice" ? (
              <select
                id={`live-${f.field}`}
                value={values[f.field] ?? ""}
                onChange={(e) => setValues({ ...values, [f.field]: e.target.value })}
                className={`mt-1 ${input}`}
              >
                <option value="">{f.required ? "Choose one" : "Nobody in particular"}</option>
                {(f.choices ?? []).map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            ) : (
              <input
                id={`live-${f.field}`}
                type={f.input}
                required={f.required}
                maxLength={f.input === "text" ? 80 : undefined}
                value={values[f.field] ?? ""}
                onChange={(e) => setValues({ ...values, [f.field]: e.target.value })}
                ref={(el) => {
                  if (el && firstFocus.current === f.field) el.focus();
                }}
                className={`mt-1 ${input}`}
              />
            )}
            {f.fromMessage ? (
              <p className="mt-1 text-sm text-ink-muted">The message says: {f.fromMessage}</p>
            ) : null}
            {f.uncertain ? <p className="mt-1 text-sm text-uncertain">{f.uncertain.why}</p> : null}
          </div>
        ))}
        {view.scopes.length > 1 ? (
          <fieldset>
            <legend className="text-sm font-medium">Applies to</legend>
            <div className="mt-1 grid gap-1">
              {view.scopes.map((s) => (
                <label key={s} className="flex min-h-11 items-center gap-3 text-base">
                  <input
                    type="radio"
                    name="live-scope"
                    value={s}
                    checked={scope === s}
                    onChange={() => setScope(s)}
                    className="size-5 accent-(--action)"
                  />
                  {s === "occurrence" ? "Only today" : "Every week"}
                </label>
              ))}
            </div>
          </fieldset>
        ) : null}
        {error ? (
          <p role="alert" className="text-sm font-medium text-uncertain">
            {error}
          </p>
        ) : null}
        <button type="submit" className={btnPrimary}>
          Confirm change
        </button>
      </form>
      <div>
        <h3 className={label}>This isn't right</h3>
        <div className="mt-2 grid gap-2 sm:grid-cols-3">
          {view.wrongReasons.map((r) => (
            <button
              key={r}
              type="button"
              className={btnSecondary}
              onClick={() => {
                if (r === "notReal") return onNotReal();
                firstFocus.current = r === "date" ? "date" : "person";
                document.getElementById(`live-${firstFocus.current}`)?.focus();
              }}
            >
              {WRONG[r]}
            </button>
          ))}
        </div>
      </div>
    </Shell>
  );
}

const INCLUDES = { person: "name", time: "time", date: "date", place: "place" } as const;

export function ShareSheet({
  lead,
  open,
  onClose,
  onShare,
}: {
  lead: OccurrenceView | null;
  open: boolean;
  onClose: () => void;
  onShare: (recipient: string) => void;
}) {
  const [recipient, setRecipient] = useState("");
  useEffect(() => {
    if (open) setRecipient(lead?.draft.recipientLabel ?? "");
    // Reset when the sheet opens or the occurrence changes, not when the page rebuilds the same view (it does every minute).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, lead?.occurrenceId, lead?.revision]);
  if (!lead) return null;
  const d = lead.draft;
  return (
    <Shell
      open={open}
      onClose={onClose}
      title="Message preview"
      description="Nothing has left this device."
    >
      <blockquote className="rounded-xl border border-line bg-action-surface px-3 py-3 text-base leading-6">
        {d.text}
      </blockquote>
      <p className="text-sm text-ink-muted">
        Includes:{" "}
        {d.includes
          .map((i) => (i === "person" && lead.shareName ? `${lead.shareName}'s name` : INCLUDES[i]))
          .join(", ")}
        . Leaves out: your calendar and the original message.
      </p>
      <div>
        <label htmlFor="share-who" className="text-sm font-medium">
          Who you're sending it to (optional)
        </label>
        <input
          id="share-who"
          value={recipient}
          maxLength={40}
          onChange={(e) => setRecipient(e.target.value)}
          className={`mt-1 ${input}`}
        />
        <p className="mt-1 text-sm text-ink-muted">
          Only for your own reminder to check for a reply. You pick the person in the share sheet.
        </p>
      </div>
      <div className="grid gap-2">
        <button type="button" className={btnPrimary} onClick={() => onShare(recipient)}>
          Open the share sheet
        </button>
        <button type="button" className={btnSecondary} onClick={onClose}>
          Close
        </button>
      </div>
    </Shell>
  );
}

const STATEMENTS: { value: ManualCheck["statement"]; words: string; needsName: boolean }[] = [
  { value: "helper_agreed", words: "They said yes", needsName: true },
  { value: "helper_declined", words: "They can't", needsName: true },
  { value: "no_reply_yet", words: "No reply yet", needsName: false },
  { value: "time_confirmed", words: "I checked the time is right", needsName: false },
];

export function CheckSheet({
  lead,
  open,
  onClose,
  onSave,
}: {
  lead: OccurrenceView | null;
  open: boolean;
  onClose: () => void;
  onSave: (statement: ManualCheck["statement"], helper: string) => void;
}) {
  const [statement, setStatement] = useState<ManualCheck["statement"] | "">("");
  const [helper, setHelper] = useState("");
  useEffect(() => {
    if (!open) return;
    setStatement("");
    setHelper(lead?.draft.recipientLabel ?? "");
    // Reset when the sheet opens or the occurrence changes, not when the page rebuilds the same view (it does every minute).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, lead?.occurrenceId, lead?.revision]);
  const needsName = STATEMENTS.find((s) => s.value === statement)?.needsName ?? false;
  return (
    <Shell
      open={open}
      onClose={onClose}
      title="What did you find out?"
      description="Your own note. I can't see replies, so this is what you tell me."
    >
      <fieldset>
        <legend className="text-sm font-medium">What happened</legend>
        <div className="mt-1 grid gap-1">
          {STATEMENTS.map((s) => (
            <label key={s.value} className="flex min-h-11 items-center gap-3 text-base">
              <input
                type="radio"
                name="check"
                value={s.value}
                checked={statement === s.value}
                onChange={() => setStatement(s.value)}
                className="size-5 accent-(--action)"
              />
              {s.words}
            </label>
          ))}
        </div>
      </fieldset>
      {needsName ? (
        <div>
          <label htmlFor="check-who" className="text-sm font-medium">
            Who answered
          </label>
          <input
            id="check-who"
            value={helper}
            maxLength={40}
            onChange={(e) => setHelper(e.target.value)}
            className={`mt-1 ${input}`}
          />
        </div>
      ) : null}
      <button
        type="button"
        className={btnPrimary}
        disabled={!statement || (needsName && !helper.trim())}
        onClick={() => statement && onSave(statement, helper)}
      >
        Save my note
      </button>
    </Shell>
  );
}
