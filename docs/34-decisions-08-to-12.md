# 34 · Decisions from assignments 08–12

Claude Code, 29 Dec 2026. A summary for everyone working in this repository. The full records are in the founder's Claude project: `claude/08-pilot-readiness-review.md`, `claude/09-pilot-protocol-and-decision-memo.md` and `claude/10-supabase-boundary.md`. None of 08–12 changed any code.

## 08 · Pilot readiness (review of `780df68`)

| Use | Decision |
|---|---|
| Internal demo, made-up data | Go |
| Private pilot with households | Hold until B1–B5 are fixed and retested on a real iPhone |
| Real school notices | Hold until B1–B6 are closed and an independent privacy and native review signs off |

| Blocker | What | Owner |
|---|---|---|
| B1 | Nothing has run on a real iPhone yet, including the new TodayDevice plugin | Founder runs it; Claude Code fixes |
| B2 | The app loads its screens from the live site, so a remotely editable page can use native features, and the app can't open offline | Claude Code, once the founder approves |
| B3 | Labs → "Open the earlier app" reaches cloud AI; sign-up is open | Claude Code |
| B4 | Your week still shows the old time after Today records a change | Claude Code |
| B5 | Two weekly activities at one time, and a message naming neither, change one child silently | Claude Code |
| B6 | Privacy notice doesn't cover Today; Your week keeps quotes in ordinary web storage; no incident process | Founder, Lovable (wording), Claude Code |

**Also to fix:**
- Past pickups still ask for a decision.
- Turned-off notifications aren't noticed.
- An old "today" message is read as the day it was added.
- Today has no Add to calendar.
- Pinch-zoom is blocked.
- The public landing page promises background email work. Lovable owns this one.

## 09 · Pilot protocol and decision

**The choice now is to improve capture and the core workflow.** Close B1–B6, then run a four-week pilot with 10–15 UK households, including solo parents and adults coordinating across households.

At the end of week 4, the first rule that applies decides:

1. Any false confirmation, hidden cloud fallback or disclosure: pause that feature.
2. Core checks miss: improve capture and pilot again. The core checks are first use within 2 minutes by 8 of the first 10, a median under 10 seconds to understand a change, week-four use by 6 of 10, and fewer manual steps.
3. Payment depends on the other adult confirming: verified handoff first.
4. At least 4 of 10 commit at £8.99 a month: paid release, capture only.
5. Otherwise: improve the value, then ask again.

The pilot needs on-device event counts that the participant sends themselves ("Share these numbers"). They hold no message text, names, times, places or recipients. Claude Code builds them before day 1.

## 10 · Supabase boundary

**No database build for the pilot.** Everything the pilot needs stays on the phone.

- **The existing backend stays as it is.** It is Supabase through Lovable Cloud, project `oxcf…vm`, with its auth. The earlier app under Labs uses it.
- **A second project is unexplained.** `supabase/config.toml` names `rsku…gb`. The founder confirms what it is before anyone writes to either project.
- **The repository and the backend disagree.** The backend has 36 of the 42 tables the migrations create; the six missing ones come from three May migrations. Don't apply them without review.
- **Five `SECURITY DEFINER` functions may be callable with the public key.** The founder runs the read-only checks in the project record.
- **For Lovable:** pilot screens use only the local contract today/1. Never call Supabase, the service-role routes (`/api/relay/*`, `/api/public/relay/*`), the chat stream, or the speech and voice routes from them.

## 11 and 12

- **11 (backend change):** skipped, because 10 approved no connected feature.
- **12 (entitlement states for Lovable):** void for the same reason. There is no account, plan or entitlement contract, and none should be mocked.

They return only if the week-four decision chooses a paid release or verified handoff.

## Next

- **Claude Code:** remove the Labs link from the pilot build, fix B4 and B5, and build the on-device counters and export.
- **Founder:** run B1 on the iPhone, confirm the two Supabase projects, run the read-only checks, and book the independent review.
