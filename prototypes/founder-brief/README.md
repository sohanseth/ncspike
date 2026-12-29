# Founder brief: development prototype (assignment 16)

This folder is a local-only model of the v1.1 weekday brief. The app doesn't use it.

- **In memory only, made-up data.** It has no network, storage, environment or model access. `tests/prototypes/founder-brief/isolation.test.ts` enforces that, and also checks that nothing in `src/` imports it.
- **The design and the measurements** are in `docs/37-founder-brief-prototype.md`.

| File | What it does |
|---|---|
| `types.ts` | Sources, notes, calendar entries, grants, the routine record, the brief, run records |
| `routine.ts` | Create the routine (household sources refused); the checks before every run; pause, resume, revoke |
| `brief.ts` | The rules brief: three priorities with dated evidence, unsettled items, draft actions |
| `runner.ts` | One run on first open: time limit, run record (counts only), revoke and delete |
| `fixtures.ts` | One invented founder, their work and family sources, and the answer key |
| `evaluate.ts` | Scores a brief against the answer key |

## Run

```
npx vitest run tests/prototypes/founder-brief
npx tsc --noEmit -p prototypes/founder-brief
```

## Remove

Delete `prototypes/founder-brief/` and `tests/prototypes/founder-brief/`.
