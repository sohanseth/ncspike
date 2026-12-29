/**
 * Rules for the v1.0 handoff preview (assignment 15). The preview's states, ways out and recipient fields are checked
 * against Claude Code's prototype from 14 (docs/35), which the app itself must never import.
 */
import { describe, expect, it } from "vitest";
import { FIXTURE_05, type TodayView } from "@/lib/today/contract-v1";
import { PREVIEW_STATES } from "@/lib/today/preview";
import {
  HANDOFF_KEYS,
  HANDOFF_STEPS,
  NEVER_SHARED,
  PEOPLE,
  REQUEST_STATES,
  fallbackText,
  handoffActions,
  handoffActivity,
  handoffFor,
  handoffStatus,
  handoffWeekLine,
  nextHandoffStep,
  noticeText,
  recipientPayload,
  recipientStatus,
  requestText,
  type Handoff,
  type HandoffActionKind,
} from "@/lib/today/handoff-preview";
import { defaultDraft } from "../../prototypes/verified-replies/device";
import { MEMBERSHIPS, H1, SAM_VIEW, privateStrings } from "../../prototypes/verified-replies/fixtures";
import { TRANSITIONS, next, type MachineEvent } from "../../prototypes/verified-replies/machine";
import { REQUEST_PAYLOAD_FIELDS } from "../../prototypes/verified-replies/payload";
import { FORBIDDEN_CLAIMS } from "../../prototypes/verified-replies/status";

const urgent = FIXTURE_05.urgent as TodayView;
const at = (key: string, who?: string): Handoff => {
  const step = HANDOFF_STEPS[key];
  if (!step) throw new Error(key);
  const h = handoffFor(PREVIEW_STATES[step.view] as TodayView, key, who);
  if (!h) throw new Error(`${key}: nothing shown`);
  return h;
};
const all = HANDOFF_KEYS.map((k) => [k, at(k)] as const);
const words = (h: Handoff, v: TodayView) => {
  const st = handoffStatus(h, v);
  return [st.label, ...st.lines, ...st.evidence.map((e) => e.text), handoffWeekLine(h, v) ?? "", ...handoffActivity(h, v).map((e) => e.summary), ...handoffActions(h, "15:30").map((a) => a.label)];
};
const viewOf = (key: string) => PREVIEW_STATES[HANDOFF_STEPS[key]?.view ?? ""] as TodayView;

describe("handoff preview rules", () => {
  it("uses exactly the 14 states of the prototype", () => {
    expect([...REQUEST_STATES].sort()).toEqual([...new Set(TRANSITIONS.flatMap((t) => [t.from, t.to]))].sort());
  });

  it("the quiet case: shows nothing unless a pickup changed, and nothing when the switch is off", () => {
    for (const key of ["quiet", "manual", "unknown", "disconnected", "firstUse", "nothingFound"]) {
      for (const step of HANDOFF_KEYS) expect(handoffFor(PREVIEW_STATES[key] as TodayView, step), `${key}/${step}`).toBeNull();
    }
    expect(handoffFor(urgent, null)).toBeNull();
    expect(handoffFor(urgent, "not-a-step")).toBeNull();
  });

  it("never picks or suggests a person: nobody is asked until the adult chooses", () => {
    const h = at("ready");
    expect(h.request).toBeNull();
    expect(handoffStatus(h, urgent).lines.join(" ")).toContain("I never pick or suggest a person");
    expect(handoffActions(h).map((a) => a.kind)).toEqual(["ask"]);
    expect(handoffActions(h)[0]?.label).not.toMatch(/Alex|Priya|Jordan/);
    expect(PEOPLE.map((p) => p.name)).toEqual([...PEOPLE.map((p) => p.name)].sort());
    // The same people the 14 fixture has in Maya's household, minus the adult themselves.
    expect(PEOPLE.map((p) => p.name).sort()).toEqual(MEMBERSHIPS.filter((m) => m.householdId === H1 && m.displayName !== "Sam").map((m) => m.displayName).sort());
  });

  it("the exact message matches the prototype's and is built only from approved details", () => {
    const h = at("waiting");
    expect(requestText("Alex", h.details, urgent)).toBe(defaultDraft(SAM_VIEW, "Alex"));
    expect(requestText("Alex", h.details, urgent)).toBe("Hi Alex, could you collect Maya from the main gate at 3:15 pm today?");
  });

  it("the recipient gets only the permitted fields and none of the parent's private details", () => {
    const h = at("waiting");
    const payload = recipientPayload("Alex", h.details, urgent);
    for (const field of Object.keys(payload)) expect(REQUEST_PAYLOAD_FIELDS).toContain(field);
    const secret = privateStrings(SAM_VIEW);
    const given = [
      ...Object.values(payload),
      noticeText("Alex", false, h.details),
      noticeText("Alex", true, h.details),
      ...all.map(([k, x]) => (x.request ? recipientStatus(x.request, viewOf(k)) : "")),
    ];
    for (const text of given) for (const s of secret) expect(text, s).not.toContain(s);
    // The notice after a time change carries no time at all.
    expect(noticeText("Alex", true, h.details)).not.toMatch(/\d/);
    expect(NEVER_SHARED.length).toBeGreaterThan(0);
  });

  it.each(all)("%s: never claims read, seen, free, sorted, done, delivered or collected", (key, h) => {
    for (const text of words(h, viewOf(key))) for (const claim of FORBIDDEN_CLAIMS) expect(text).not.toMatch(claim);
    if (h.request) for (const claim of FORBIDDEN_CLAIMS) expect(recipientStatus(h.request, viewOf(key))).not.toMatch(claim);
  });

  it.each(all)("%s: offers only ways out the state table allows", (_key, h) => {
    const event: Partial<Record<HandoffActionKind, MachineEvent>> = { retry: "retry", cancel: "cancel", reassign: "reassign", count_yes: "count_yes" };
    for (const a of handoffActions(h, "15:30")) {
      const e = event[a.kind];
      if (e && h.request) expect(next(h.request.state, e), `${a.kind} from ${h.request.state}`).not.toBeNull();
      // A new request can only start once the old one has ended; telling someone only after it ended.
      if (h.request && (a.kind === "ask" || a.kind === "tell")) expect(["cancelled", "replaced", "outdated", "revoked"]).toContain(h.request.state);
    }
    expect(handoffActions(h).filter((a) => a.primary).length).toBeLessThanOrEqual(1);
  });

  it("keeps delivery unknown apart from waiting, yes, no, cancelled, expired and failed", () => {
    const labels = ["deliveryUnknown", "waiting", "accepted", "declined", "cancelled", "expired", "failed", "queued", "unclear"].map((k) => handoffStatus(at(k), urgent).label);
    expect(new Set(labels).size).toBe(labels.length);
    expect(handoffStatus(at("deliveryUnknown"), urgent).label).toBe("Delivery unknown");
    expect(handoffStatus(at("deliveryUnknown"), urgent).lines[0]).toContain("I can't tell yet whether it reached Alex");
    expect(handoffStatus(at("waiting"), urgent).lines.join(" ")).toContain("I can't tell whether Alex has opened it");
    expect(handoffStatus(at("failed"), urgent).lines).toContain("Nobody else has been asked.");
  });

  it("explains the noon fallback before sending and applies it after", () => {
    const h = at("ready");
    const text = fallbackText("Alex", h.details, "2027-01-12T12:00:00Z", urgent).join(" ");
    expect(text).toContain("until 12 noon");
    expect(text).toContain("Nobody else is asked for you");
    expect(text).toContain("before 3:15 pm");
    const expired = handoffStatus(at("expired"), urgent);
    expect(expired.label).toBe("No reply from Alex by 12 noon");
    expect(expired.needsYou).toBe(true);
  });

  it("a yes never implies the child was picked up", () => {
    const st = handoffStatus(at("accepted"), urgent);
    expect(st.label).toBe("Alex said yes");
    expect(st.lines[0]).toBe("Collection not confirmed.");
    expect(st.evidence.map((e) => e.kind)).toEqual(["signed_in"]);
    // Reporting is offered only once the pickup time has come, and it is always the adult's own report.
    expect(handoffActions(at("accepted"), "09:10").map((a) => a.kind)).not.toContain("report_collected");
    expect(handoffActions(at("accepted"), "15:20").map((a) => a.kind)).toContain("report_collected");
    const reported = handoffStatus(at("reported"), urgent);
    expect(reported.lines[0]).toBe("You say the pickup happened.");
    expect(reported.evidence.map((e) => e.kind)).toEqual(["signed_in", "your_note"]);
  });

  it("tells the parent's own note apart from a signed-in reply", () => {
    const v = viewOf("manualNote");
    const st = handoffStatus(at("manualNote"), v);
    expect(st.label).toBe("No reply from Alex by 12 noon");
    expect(st.evidence).toEqual([{ kind: "your_note", text: "Your note at 12:04 pm, not a reply from Alex" }]);
    expect(st.label).not.toContain("said yes");
    expect(handoffActivity(at("manualNote"), v).map((e) => e.by)).toContain("note");
    expect(handoffActivity(at("accepted"), urgent).filter((e) => e.by === "reply")).toHaveLength(1);
  });

  it("lets the adult recover from an unclear or late reply", () => {
    const unclear = at("unclear");
    expect(handoffStatus(unclear, urgent).lines[0]).toBe("Alex wrote: “yes but I'll be late”");
    expect(handoffStatus(unclear, urgent).needsYou).toBe(true);
    expect(handoffActions(unclear).map((a) => a.kind)).toEqual(["reassign", "cancel"]);
    const late = at("lateYes");
    expect(handoffStatus(late, urgent).lines.join(" ")).toContain("It doesn't count unless you accept it");
    expect(handoffActions(late)[0]).toMatchObject({ kind: "count_yes", primary: true });
    expect(nextHandoffStep("count_yes", late.request)).toBe("accepted");
  });

  it("a new notice reopens the decision: the old yes stops counting and nothing is resent", () => {
    const v = viewOf("timeChanged");
    const h = at("timeChanged");
    const st = handoffStatus(h, v);
    expect(h.request?.forTime).toBe("15:15");
    expect(h.details.time).toBe("15:30");
    expect(st.needsYou).toBe(true);
    expect(st.lines).toContain("Alex's yes was for 3:15 pm and no longer counts.");
    expect(st.lines).toContain("The pickup is now 3:30 pm. Nothing has been sent again.");
    expect(handoffActions(h).map((a) => a.label)).toEqual(["Tell Alex", "Ask Alex again for 3:30 pm"]);
    expect(requestText("Alex", h.details, v)).toContain("3:30 pm");
    // A request sent after the change is for the new time.
    expect(handoffFor(v, "waiting")?.request?.forTime).toBe("15:30");
  });

  it("choosing to collect yourself cancels a live request and says the other person hasn't been told", () => {
    const resolved = FIXTURE_05.resolved as TodayView;
    expect(handoffFor(resolved, "ready")).toBeNull();
    const h = handoffFor(resolved, "accepted");
    expect(h?.request?.state).toBe("cancelled");
    const st = handoffStatus(h as Handoff, resolved);
    expect(st.label).toBe("Cancelled: you're collecting Maya");
    expect(st.lines).toEqual(["Alex hasn't been told.", "Alex's yes no longer counts."]);
    expect(handoffActions(h as Handoff).map((a) => a.kind)).toEqual(["tell"]);
  });

  it.each(all)("%s: Today, Week and Activity say the same thing", (key, h) => {
    const v = viewOf(key);
    const st = handoffStatus(h, v);
    if (!h.request) {
      expect(handoffWeekLine(h, v)).toBeNull();
      expect(handoffActivity(h, v)).toEqual([]);
      return;
    }
    expect(handoffWeekLine(h, v)).toContain(st.label);
    const entries = handoffActivity(h, v);
    expect(entries.map((e) => e.at)).toEqual([...entries.map((e) => e.at)].sort().reverse()); // newest first, like Activity
    expect(entries[entries.length - 1]?.id).toBe("approved");
    expect(entries.filter((e) => e.by === "reply")).toHaveLength(h.request.replies.length);
  });

  it("uses the chosen person's name throughout", () => {
    const h = at("waiting", "Priya");
    expect(words(h, urgent).join(" ")).not.toContain("Alex");
    expect(handoffStatus(h, urgent).label).toBe("Asked Priya");
  });
});
