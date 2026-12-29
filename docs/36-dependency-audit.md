# 36 · Dependency audit and remediation

Claude Code, 29 Dec 2026.

**Rollback point:** the tag `pre-deps-2026-12-29` on `2df2cb6`.

**Status:** critical findings went from 14 to 6. None of the 6 is in what users run today. Each has an owner and a date in `security/audit-allowlist.json`. Every critical finding must be fixed before any pilot family joins.

## What Lovable's scan found, and why

Lovable's security scan reported "Critical vulnerabilities in application dependencies". The repo has four lockfiles:

- `bun.lock`: Lovable installs from this one. It was current on 27 Dec and already held fixed versions of TanStack Start (1.168.60), Capacitor iOS (8.7.2) and seroval.
- `package-lock.json`: last rebuilt in May. Two things still use it:
  - `npm install` on the Mac (docs/26);
  - `npm ci` in both GitHub checks.

  It still held the vulnerable versions: Capacitor iOS 8.3.2, TanStack Start 1.167.65 (a reflected cross-site scripting bug in server-function responses) and seroval 1.5.4.
- `bun.lockb` and `pnpm-lock.yaml`: older still. Nothing in the repo uses them.

Lovable's own list of findings isn't visible from here, so which file its scan reads is not confirmed.

## What changed

- **`package-lock.json`:** rebuilt from `package.json` with `npm install --package-lock-only`. There were no forced or major upgrades. Major versions changed only where `package.json` already asked for them, starting with Lovable's own config bump on 27 Dec. The rebuilt file matches `bun.lock` on 692 packages; the other 126 are newer patch releases within the same declared ranges.
- **`capacitor.config.ts`:** `server.url` now ends with a slash (`https://ncspike.lovable.app/`). This is Capacitor's own workaround for GHSA-7h4g-wwcm-g79w. 8.7.2 already fixes that issue, so this is a second line of defence.
- **`scripts/audit-gate.mjs` and `security/audit-allowlist.json`:** a check that fails on any critical finding that isn't listed with a reason, owner and fix-by date, or whose date has passed.

## Checks run, 29 Dec 2026

| Check | Result |
|---|---|
| Clean install from the rebuilt lockfile (`npm ci`) | 793 packages |
| Full test suite | 900 passed, 43 skipped. The same 9 relay failures as before, which need a local Postgres. Same result as before the change. |
| Type checks (the app, and the 14 prototype) | Clean |
| Web build (`vite build`) | Builds; not deployed |
| `npm audit`, all dependencies | Before: 14 critical, 25 high, 19 moderate, 1 low. After: 6 critical, 15 high, 19 moderate. |
| Audit gate | Passes today. Fails after 12 Jan if the first three remain. Fails on the old lockfile. |

## Capacitor on iOS and Android

| | Version now | GHSA-7h4g-wwcm-g79w (iframes reach the bridge; fixed in 8.3.9 and 8.7.0) | Proxy-path advisory (8.0.0 to 8.3.4) |
|---|---|---|---|
| @capacitor/ios (npm) | 8.7.2 | Fixed | Fixed |
| Native iOS bridge (Swift package, `ios/App/CapApp-SPM/Package.swift`) | exactly 8.7.2 | Fixed | Fixed |
| @capacitor/core in the web bundle (`bun.lock`) | 8.7.2 | Fixed | Fixed |
| @capacitor/android | 8.3.2 | **Affected** | **Affected** |

Not yet verified on a device:
- **iOS:** an Xcode build after `npm install` and `npx cap sync ios`, which is part of B1. In Xcode, the package list should show capacitor-swift-pm 8.7.2.
- **Android:** no Android build has been made. After the bump, `npx cap sync android` and a Gradle build need Android Studio on the Mac.

## The six critical findings left

| Package | Version | Problem | Where it runs | Real exposure | Fix | Owner | Fix by |
|---|---|---|---|---|---|---|---|
| @capacitor/android | 8.3.2 | Frames can reach app cookies and media; remote content at the app origin | The Android app | **None today.** No Android build is made or given to anyone. Any Android build before the fix would be exposed. | ^8.7.2 | Lovable, then Claude Code | 12 Jan |
| vite | 7.3.3 (and 5.4.21 inside Vitest) | Path traversal in the dev server's optimised dependencies; a Windows-only editor link | The dev server only. Never in the built app | **Possible.** Lovable's preview is a running dev server; whether outsiders can reach it is unverified. A local dev server on the Mac listens only on the Mac by default. | ^7.3.8 (patch, same major) | Lovable, then Claude Code | 12 Jan, first |
| cross-spawn | 7.0.6 | Command injection when spawning batch files | Build tools, on Windows only | **None.** Nothing here builds on Windows. | Comes with parent updates | Claude Code | 12 Jan |
| vitest | 2.1.9 | File read and run while the UI server listens; path traversal through a redirected mock | Test runs only | **Very low.** The UI server is never started, and the mock issue needs a hostile test file in the repo. | 4.1.12 or 5.x (major), with the full test run. Also move it to devDependencies, where it belongs. | Claude Code | 1 Feb |
| @vitest/ui | 2.1.9 | As vitest | Nothing: it is installed but no script runs it | **None in use** | Remove it | Claude Code | 1 Feb |
| tinypool | 1.1.1 | A prototype-pollution gadget that can lead to code execution | Vitest's worker pool, in test runs | **Very low.** The attacker would already need to change objects inside a test run. | Comes with the Vitest upgrade | Claude Code | 1 Feb |

## The 15 high findings: first-pass sorting

This is sorted by where each package runs. Checking each place in the code that uses them is still to do.

- **On the server (the published site's functions):**
  - zod 3.25.76: memory exhaustion while validating oversized collections. Used in 15 files. The fix is zod 4, a major upgrade.
  - nitro (a pinned beta), through env-runner, miniflare, undici, ws and sharp.

  Most of nitro's flagged parts (miniflare, env-runner) are the local emulator, not the deployed worker. Review 08 found that the pilot screens' requests carried no message content and never reached Supabase. It didn't list which server functions they call.
- **In the browser:**
  - @huggingface/transformers, flagged only through onnxruntime-node and sharp, which don't run in a browser;
  - protobufjs, used to parse model files;
  - nanoid, where the issue needs a size of zero or less (not yet checked at each call).
- **Build and tooling only:** postcss, source-map-js, brace-expansion, js-yaml, adm-zip and sharp.

## Schedule

These follow your order: security remediation, then B3–B5, then assignment 16. Nothing here uses forced major upgrades.

1. **Now:** Lovable updates `@capacitor/android` to ^8.7.2 (prompt below). Then Claude Code rebuilds `package-lock.json`, runs the full suite, the build and the gate. Then the iOS and Android native builds run on the Mac.
2. **By 12 Jan, a separate step:** Vite ^7.3.8. This is first among the upgrades because the dev-server issue may be reachable through Lovable's preview. Lovable updates it, then Claude Code repeats the same checks. cross-spawn should clear with it; if it doesn't, update it on its own.
3. **By 1 Feb, Claude Code:**
   - Vitest 4.1.12, a major upgrade, on its own branch with the full suite;
   - remove @vitest/ui;
   - move vitest to devDependencies.
4. **Before the pilot:** the high findings.
   - nitro's pin and zod 4 are separate assessments.
   - zod is a major upgrade across 15 files, so it only goes ahead after its own test run.
5. **Before any pilot family, a fresh audit:**
   - `node scripts/audit-gate.mjs` passes with no critical findings at all, so the allowlist is empty;
   - Lovable re-runs its Security scan;
   - both results are recorded here.

## Lovable prompt for step 1

> Claude Code handoff · security: Capacitor Android.
> Please update one dependency with bun: `@capacitor/android` to `^8.7.2`, so it matches `@capacitor/ios`, `@capacitor/core` and `@capacitor/cli`. It fixes GHSA-7h4g-wwcm-g79w and the Capacitor proxy-path advisory. Change nothing else: no other upgrades, no forced or major upgrades, and leave `package-lock.json` alone, because Claude Code rebuilds it. Then confirm the preview still builds, re-run the Security scan, and list every finding it still shows, with package names.

## Rollback

```
git checkout pre-deps-2026-12-29 -- package-lock.json capacitor.config.ts
```

Then delete `scripts/audit-gate.mjs`, `security/audit-allowlist.json` and this doc if you want them gone too.
