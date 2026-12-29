/** The prototype stays out of the pilot, and the pilot stays out of it. */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(__dirname, "../../..");
const PROTO = join(ROOT, "prototypes/verified-replies");

function files(dir: string, ext: RegExp): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return name === "node_modules" ? [] : files(p, ext);
    return ext.test(name) ? [p] : [];
  });
}

const source = files(PROTO, /\.ts$/);

describe("isolation from the pilot", () => {
  it("the prototype imports only its own files", () => {
    for (const f of source) {
      const imports = [...readFileSync(f, "utf8").matchAll(/from\s+["']([^"']+)["']/g)].map(
        (m) => m[1],
      );
      for (const i of imports) expect(i, relative(ROOT, f)).toMatch(/^\.\/[a-z-]+$/);
    }
  });

  it("nothing in the app imports or mentions the prototype", () => {
    for (const f of files(join(ROOT, "src"), /\.(ts|tsx)$/)) {
      expect(readFileSync(f, "utf8"), relative(ROOT, f)).not.toMatch(
        /verified-replies|prototypes\//,
      );
    }
    for (const f of ["vite.config.ts", "capacitor.config.ts", "package.json", "tsconfig.json"]) {
      expect(readFileSync(join(ROOT, f), "utf8"), f).not.toMatch(/prototypes/);
    }
  });

  it("the prototype has no network, storage, environment or backend access", () => {
    const banned = [
      /\bfetch\s*\(/,
      /XMLHttpRequest/,
      /WebSocket/,
      /localStorage|sessionStorage|indexedDB/,
      /process\.env|import\.meta\.env/,
      /from\s+["'][^"']*supabase/i,
      /createClient/,
      /\brequire\s*\(/,
      /\bimport\s*\(/,
      /node:/,
    ];
    for (const f of source) {
      const code = readFileSync(f, "utf8");
      for (const b of banned) expect(code, `${relative(ROOT, f)} ${b}`).not.toMatch(b);
    }
  });
});
