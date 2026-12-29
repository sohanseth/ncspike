/**
 * Storage-independent interface, and an in-memory implementation for development.
 *
 * The contract a real backend must meet (see docs/35, "Moving to Supabase"):
 * - `run` executes the callback against current data and then commits every `put` together, or none.
 * - Each `put` names the version it expects (`null` = must not exist yet). If any record's version
 *   has moved since, the whole commit fails with VersionConflict and nothing is written.
 * - Versions start at 1 and go up by one per committed write.
 */

export type Table = "memberships" | "occurrences" | "requests" | "actions";

export interface Versioned<T> {
  value: T;
  version: number;
}

export interface StoreTx {
  get<T>(table: Table, id: string): Promise<Versioned<T> | null>;
  list<T>(
    table: Table,
    where?: (value: T) => boolean,
  ): Promise<Array<Versioned<T> & { id: string }>>;
  /** Buffered until the callback returns. */
  put<T>(table: Table, id: string, value: T, expectedVersion: number | null): void;
}

export interface CoordinationStore {
  run<R>(work: (tx: StoreTx) => Promise<R>): Promise<R>;
}

export class VersionConflict extends Error {
  constructor(
    readonly table: Table,
    readonly id: string,
  ) {
    super(`version conflict on ${table}/${id}`);
  }
}

interface Row {
  value: unknown;
  version: number;
}

const clone = <T>(v: T): T => structuredClone(v);

export interface MemoryStoreOptions {
  /**
   * Yield to other pending work between each read and before commit, so concurrent calls really
   * interleave in tests. On by default.
   */
  interleave?: boolean;
}

export class MemoryStore implements CoordinationStore {
  private readonly tables = new Map<Table, Map<string, Row>>();
  /** How many commits failed on a version check. Tests use this to prove the check ran. */
  conflicts = 0;
  commits = 0;
  private readonly interleave: boolean;

  constructor(options: MemoryStoreOptions = {}) {
    this.interleave = options.interleave ?? true;
  }

  private table(t: Table): Map<string, Row> {
    let m = this.tables.get(t);
    if (!m) {
      m = new Map();
      this.tables.set(t, m);
    }
    return m;
  }

  private async pause(): Promise<void> {
    if (this.interleave) await new Promise<void>((r) => setTimeout(r, 0));
  }

  async run<R>(work: (tx: StoreTx) => Promise<R>): Promise<R> {
    const writes: Array<{ table: Table; id: string; value: unknown; expected: number | null }> = [];
    const tx: StoreTx = {
      get: async <T>(table: Table, id: string) => {
        await this.pause();
        const row = this.table(table).get(id);
        return row ? { value: clone(row.value) as T, version: row.version } : null;
      },
      list: async <T>(table: Table, where?: (value: T) => boolean) => {
        await this.pause();
        const out: Array<Versioned<T> & { id: string }> = [];
        for (const [id, row] of this.table(table)) {
          const value = clone(row.value) as T;
          if (!where || where(value)) out.push({ id, value, version: row.version });
        }
        return out;
      },
      put: (table, id, value, expectedVersion) => {
        writes.push({ table, id, value: clone(value), expected: expectedVersion });
      },
    };
    const result = await work(tx);
    await this.pause();
    // Commit: synchronous from here, so nothing else can run in between.
    for (const w of writes) {
      const current = this.table(w.table).get(w.id);
      const version = current ? current.version : null;
      if (version !== w.expected) {
        this.conflicts++;
        throw new VersionConflict(w.table, w.id);
      }
    }
    // A record written twice in one step keeps the last value and goes up by one version.
    for (const w of writes) {
      this.table(w.table).set(w.id, { value: w.value, version: (w.expected ?? 0) + 1 });
    }
    if (writes.length) this.commits++;
    return result;
  }

  /** Test and documentation helper: everything the service holds, as plain JSON. */
  dump(): Record<string, Record<string, unknown>> {
    const out: Record<string, Record<string, unknown>> = {};
    for (const [t, rows] of this.tables) {
      out[t] = {};
      for (const [id, row] of rows) out[t][id] = clone(row.value);
    }
    return out;
  }
}
