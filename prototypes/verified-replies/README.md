# Verified caregiver replies: development prototype (assignment 14)

**Status: prototype validated, pending backend integration and verification.**

This folder is a local-only model of v1.0 verified coordination. It exists so the design can be tested before any backend work. The pilot doesn't use it, and no screen links to it.

- **In-memory only.** Nothing here touches a network, Supabase, browser storage or environment variables.
- **No real messages.** The one delivery channel is simulated: an in-app inbox for signed-in adults.
- **Made-up data only.** Two invented households in `fixtures.ts`.
- **Isolated.** Nothing in `src/` imports it. It imports only its own files. `tests/prototypes/verified-replies/isolation.test.ts` enforces both.

The design, state table, payload, statuses, assumptions, limitations and Supabase migration requirements are in `docs/35-verified-replies-prototype.md`.

## Files

| File | What it does |
|---|---|
| `types.ts` | Records, states, results |
| `machine.ts` | The transition table. It is the only way a request changes state |
| `store.ts` | Storage-independent interface, and the in-memory store with atomic version checks |
| `channel.ts` | The simulated in-app inbox |
| `payload.ts` | The only fields a recipient can receive |
| `device.ts` | Runs on the adult's phone: builds the minimum to send, and warns about private details |
| `service.ts` | The coordination service: every operation, delivery, expiry and views |
| `status.ts` | The only wording a screen may show |
| `fixtures.ts` | Two invented households, and the shared example from Briefs/05 |
| `time.ts` | London time helpers |

## Run

```
npx vitest run tests/prototypes
npx tsc --noEmit -p prototypes/verified-replies
```

## Remove

Delete `prototypes/verified-replies/` and `tests/prototypes/verified-replies/`. Nothing else depends on them.
