/**
 * One simulated delivery channel: an in-app inbox for signed-in adults. It sends nothing anywhere.
 *
 * - `send` is idempotent on its key, so a retried worker cannot deliver the same attempt twice.
 * - "delivered" here means the message reached the recipient's inbox. It never means read.
 * - Replies are attributed to the signed-in person who sent them (see `Auth`), not to whoever holds
 *   the token. A real SMS or email link would not give this; see docs/35, "Assumptions".
 */
import type { Payload } from "./payload";
import type { PersonId } from "./types";

export interface Sent {
  key: string;
  to: PersonId;
  payload: Payload;
}

export interface DeliveryChannel {
  send(key: string, to: PersonId, payload: Payload): Promise<"delivered" | "failed">;
}

export class SimulatedChannel implements DeliveryChannel {
  /** Everything that reached someone, in order. */
  readonly outbox: Sent[] = [];
  /** Every call, including failed and repeated ones. */
  readonly calls: Array<{ key: string; to: PersonId; result: "delivered" | "failed" }> = [];
  /** Recipients whose deliveries fail. */
  readonly failing = new Set<PersonId>();
  private readonly results = new Map<string, "delivered" | "failed">();

  async send(key: string, to: PersonId, payload: Payload): Promise<"delivered" | "failed"> {
    await new Promise<void>((r) => setTimeout(r, 0));
    const earlier = this.results.get(key);
    if (earlier) {
      this.calls.push({ key, to, result: earlier });
      return earlier;
    }
    const result = this.failing.has(to) ? "failed" : "delivered";
    this.results.set(key, result);
    this.calls.push({ key, to, result });
    if (result === "delivered") this.outbox.push({ key, to, payload: structuredClone(payload) });
    return result;
  }

  inboxOf(person: PersonId): Payload[] {
    return this.outbox.filter((s) => s.to === person).map((s) => s.payload);
  }
}
