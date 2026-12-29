#!/usr/bin/env node
/**
 * Dependency audit gate. Fails when npm audit reports a critical finding that isn't in
 * security/audit-allowlist.json, or is listed there past its fix-by date. Prints high findings
 * for information. Reads package-lock.json only; installs nothing and changes nothing.
 *
 *   node scripts/audit-gate.mjs
 *   node scripts/audit-gate.mjs --today 2027-01-13   (to check the dates)
 */
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";

const args = process.argv.slice(2);
const todayArg = args.indexOf("--today");
const today = todayArg >= 0 ? args[todayArg + 1] : new Date().toISOString().slice(0, 10);

const run = spawnSync("npm", ["audit", "--package-lock-only", "--json"], { encoding: "utf8" });
let audit;
try {
  audit = JSON.parse(run.stdout);
} catch {
  console.error("npm audit gave no readable result. Is the registry reachable?");
  process.exit(2);
}
const allow = JSON.parse(readFileSync(new URL("../security/audit-allowlist.json", import.meta.url), "utf8"));
const listed = new Map(allow.critical.map((e) => [e.package, e]));

const vulns = Object.entries(audit.vulnerabilities ?? {});
const critical = vulns.filter(([, v]) => v.severity === "critical").map(([n]) => n);
const high = vulns.filter(([, v]) => v.severity === "high").map(([n]) => n);

const problems = [];
for (const name of critical) {
  const entry = listed.get(name);
  if (!entry) problems.push(`${name}: critical and not in the allowlist`);
  else if (entry.fixBy < today) problems.push(`${name}: critical, fix was due by ${entry.fixBy}`);
}
const fixed = [...listed.keys()].filter((n) => !critical.includes(n));

console.log(`Audit on ${today}: ${critical.length} critical, ${high.length} high.`);
for (const name of critical) {
  const e = listed.get(name);
  console.log(`  critical ${name}${e ? `, accepted until ${e.fixBy}: ${e.reason}` : ""}`);
}
if (high.length) console.log(`  high: ${high.join(", ")}`);
if (fixed.length) console.log(`  no longer reported, remove from the allowlist: ${fixed.join(", ")}`);
if (problems.length) {
  console.error("\nGate failed:");
  for (const p of problems) console.error(`  ${p}`);
  process.exit(1);
}
console.log("\nGate passed.");
