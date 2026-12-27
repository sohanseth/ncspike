/** Source, correction and draft sheets for the Today preview. Bottom sheet on a phone, dialog at 768, side panel at 1024. */
import { useRef, useState, type ReactNode } from "react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import type { Action, CorrectionSheetView, OccurrenceView, SourceRef } from "@/lib/today/contract-v1";
import { actionLabel, when } from "@/lib/today/preview";
import { btnPrimary, btnSecondary, label } from "./DecisionCard";

type Zone = { timeZone: string; today: string };
const panel =
  "max-h-[90dvh] gap-0 motion-reduce:animate-none! overflow-y-auto border-line bg-canvas p-5 text-ink max-md:bottom-0 max-md:top-auto max-md:max-w-none max-md:translate-y-0 max-md:rounded-t-2xl md:max-w-[560px] md:rounded-2xl lg:left-auto lg:right-0 lg:top-0 lg:h-dvh lg:max-h-none lg:max-w-[420px] lg:translate-x-0 lg:translate-y-0 lg:rounded-none";

function Shell({ open, onClose, title, description, children }: { open: boolean; onClose: () => void; title: string; description: string; children: ReactNode }) {
  const opener = useRef<HTMLElement | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  return (
    <Dialog open={open} onOpenChange={(next) => (next ? undefined : onClose())}>
      <DialogContent
        className={panel}
        onOpenAutoFocus={(event) => {
          // Focus moves to the title; remember the opener so focus can go back to it on close.
          opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
          event.preventDefault();
          heading.current?.focus();
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          if (opener.current?.isConnected) opener.current.focus();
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

export function SourceSheet({ source, why, zone, onClose }: { source: SourceRef | null; why: string; zone: Zone; onClose: () => void }) {
  return (
    <Shell open={!!source} onClose={onClose} title="Source" description="The words this rests on. The original is never edited.">
      {source ? (
        <>
          <blockquote className="rounded-xl border border-line bg-action-surface px-3 py-3 text-base leading-6">“{source.quote}”</blockquote>
          <dl className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-y-2 text-sm">
            <dt className="text-ink-muted">From</dt>
            <dd>{source.label}</dd>
            <dt className="text-ink-muted">Received</dt>
            <dd>{source.receivedAt ? when(source.receivedAt, zone) : "The message doesn't say"}</dd>
            <dt className="text-ink-muted">Added by you</dt>
            <dd>{when(source.addedAt, zone)}</dd>
          </dl>
          <div>
            <h3 className={label}>Why this is shown</h3>
            <p className="mt-1 text-base">{why}</p>
          </div>
          <button type="button" className={btnSecondary} onClick={onClose}>
            Close
          </button>
        </>
      ) : null}
    </Shell>
  );
}

const FIELD_LABEL = { time: "Time", date: "Date", person: "Who it's for", place: "Place", title: "Title" } as const;
const FIELD_TYPE = { time: "time", date: "date", person: "text", place: "text", title: "text" } as const;
const WRONG = { date: "Wrong date", name: "Wrong name", notReal: "Not real" } as const;
const input =
  "min-h-11 w-full rounded-lg border border-line bg-canvas px-3 text-base text-ink focus-visible:outline-hidden focus-visible:ring-3 focus-visible:ring-action";

export function CorrectionSheet({ view, open, onClose, onSave }: { view: CorrectionSheetView; open: boolean; onClose: () => void; onSave: () => void }) {
  const [scope, setScope] = useState<string>(view.defaultScope);
  return (
    <Shell open={open} onClose={onClose} title="Change" description="Edit what the message got wrong, then confirm.">
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          onSave();
        }}
      >
        {view.fields.map((f) => (
          <div key={f.field}>
            <label htmlFor={`correct-${f.field}`} className="text-sm font-medium">
              {FIELD_LABEL[f.field]}
            </label>
            <input id={`correct-${f.field}`} type={FIELD_TYPE[f.field]} defaultValue={f.value ?? ""} className={`mt-1 ${input}`} />
            {f.fromMessage ? <p className="mt-1 text-sm text-ink-muted">The message says: {f.fromMessage}</p> : null}
            {f.uncertain ? <p className="mt-1 text-sm text-uncertain">{f.uncertain.why}</p> : null}
          </div>
        ))}
        <fieldset>
          <legend className="text-sm font-medium">Applies to</legend>
          <div className="mt-1 grid gap-1">
            {view.scopes.map((s) => (
              <label key={s} className="flex min-h-11 items-center gap-3 text-base">
                <input type="radio" name="scope" value={s} checked={scope === s} onChange={() => setScope(s)} className="size-5 accent-(--action)" />
                {s === "occurrence" ? "Only today" : "Every week"}
              </label>
            ))}
          </div>
        </fieldset>
        <button type="submit" className={btnPrimary}>
          Confirm change
        </button>
      </form>
      <div>
        <h3 className={label}>This isn't right</h3>
        <div className="mt-2 grid gap-2 sm:grid-cols-3">
          {view.wrongReasons.map((r) => (
            <button key={r} type="button" className={btnSecondary} onClick={onSave}>
              {WRONG[r]}
            </button>
          ))}
        </div>
      </div>
    </Shell>
  );
}

const INCLUDES = { person: "name", time: "time", date: "date", place: "place" } as const;

export function DraftSheet({ lead, open, onClose, onAction }: { lead: OccurrenceView; open: boolean; onClose: () => void; onAction: (a: Action) => void }) {
  const d = lead.draft;
  const buttons = lead.actions.filter((a) => a.kind === "share_draft" || a.kind === "discard_draft");
  return (
    <Shell open={open} onClose={onClose} title="Message preview" description="Nothing has left this device.">
      <blockquote className="rounded-xl border border-line bg-action-surface px-3 py-3 text-base leading-6">{d.text}</blockquote>
      <p className="text-sm text-ink-muted">
        Includes: {d.includes.map((i) => (i === "person" && lead.shareName ? `${lead.shareName}'s name` : INCLUDES[i])).join(", ")}. Leaves out: your
        calendar and the original message.
      </p>
      <p className="text-sm text-ink-muted">
        {d.recipientLabel ? `For: ${d.recipientLabel}, as you typed it.` : "You choose who receives this when you share."}
      </p>
      <p className="text-sm text-ink-muted">The wording can't be edited in this preview.</p>
      <div className="grid gap-2">
        {buttons.map((a) => (
          <button
            key={a.kind}
            type="button"
            className={a.kind === "share_draft" ? btnPrimary : btnSecondary}
            onClick={() => {
              onClose();
              onAction(a);
            }}
          >
            {actionLabel(a, lead)}
          </button>
        ))}
        <button type="button" className={btnSecondary} onClick={onClose}>
          Close
        </button>
      </div>
    </Shell>
  );
}
