# Home repair check: decisions and architecture (D101)

These decisions are final. A builder does not reopen them. If one blocks a card, stop and use prompt P7 (plan change).

## Owner decisions (2026-12-14)

| # | Decision | Source |
|---|---|---|
| D101-1 | Home repair check is a **feature inside GharPlan**, not a separate product or repository. It is the **fourth start-screen section** (D93 pattern), next to Room Visualizer, AI Redesign and Home Planner. | Owner: "वो अलग रेपो में नहीं, वो भी घर प्लान में एक फीचर की तरह होगा" |
| D101-2 | **Market: India.** English + Hindi (the app's existing `en`/`hi`), rupees, Indian homes, Indian trades and Indian city types. No US/Canada, no French, no dollars. | Owner answer: "India" |
| D101-3 | **Electrical: safety warning only.** When a photo or text shows an electrical problem or hazard, the check shows a safety banner and "call a licensed electrician" and nothing else. It gives no electrical diagnosis detail, no do-it-yourself step, no electrical cost and no electrical materials. D1 ("no electrical/wiring features") still stands; this is a safety referral, not an electrical feature. | Owner answer: "Sirf khatre ki chetavni" |
| D101-4 | **Homeowner part only, now.** Everything is kept on the device. No contractor marketplace, no leads, no pro accounts, no login, no payment, no SMS/OTP, no database, no cloud storage, no public share link, no analytics. These wait for the owner, as do all D36 gates. | Owner answer: "Abhi sirf homeowner wala"; standing rule "Payment, database, storage, authentication yah sab hum baad me karenge" |
| D101-5 | **AI provider: OpenAI**, using the `OPENAI_API_KEY` already set in Vercel (D92). No Anthropic or Gemini key is added. | Owner answer: "OpenAI" |
| D101-6 | AI calls go only through the existing **AI test mode** gate (D92): the owner's private access code, allowed origins, per-instance limits. Real AI calls happen only when the owner uses the app; automated tests never call OpenAI. | D92, standing rule "ask before enabling real paid AI calls" |

## What is in scope now (from the requirement spec, adapted)

The owner's requirement spec (a separate document, never committed to this repository) has 56 features. Only these are built now. The adapted requirements are in [`02-requirements.md`](02-requirements.md), so the builder does **not** need the original spec.

| Spec feature | Here | Card |
|---|---|---|
| F01 photo entry | Start-screen card + "Take photo / Choose photos" | HR01, HR07 |
| F02 photos, checks, resize | On the device; 1–3 photos | HR07 |
| F03 description | Text + chips, phone/email masking | HR05, HR08 |
| F04 location | State + area type (+ optional PIN, format check only, never sent) | HR08 |
| F06 AI diagnosis + trade | `/api/repair/diagnose`, OpenAI, strict JSON | HR04, HR06 |
| F07 cost, time, visits | Cost engine on the device from an owner-reviewed rate table | HR12 |
| F08 severity + safety | Deterministic safety engine on the server, emergency pre-check on the device | HR03, HR04 |
| F09 guidance | Curated Indian guidance library + AI items | HR13 |
| F10 weather / season | Offline season note only (no weather API yet) | HR15 |
| F11 progress | Honest staged progress for one request | HR09 |
| F12 save + resume | IndexedDB `gharplan-repair` | HR10 |
| F13 report | Report screen + print/save as PDF | HR11 |
| F15 feedback | 👍/👎 + chips, kept on the device | HR14 |
| F16 demo | Sample checks from owner-supplied photos | HR18 |
| F22 trades | Indian trade list | HR02 |
| F47 FAQ | In-app help for this section only | HR16 |
| F53 errors | In-section error states (no new web pages) | HR09, HR11 |
| SV-EVAL | Gold-set format + scoring script | HR17 |

**Not now (later, only when the owner asks):**
- F05 GPS;
- F10 live weather;
- F14 public share link;
- F17–F21, F23–F45, F54–F56: pros, leads, accounts, payment, admin, maps search, WhatsApp/SMS hand-off;
- F46, F49, F50: website and SEO. These are out of scope under D2.
- F48 legal pages. Owner rule: no privacy-page work until going live.
- F51, F52: analytics and experiments (gated).

## Architecture (fitted to GharPlan; follow existing patterns, add no new framework)

```
apps/web/src/repair/                  the section (React), plain data files, device storage
  RepairPage.tsx                       the page: Home button, step strip, steps, report, my checks
  trades.ts                            trade ids + en/hi labels (plain data, no imports)
  emergency-precheck.ts                tiny on-device keyword check for gas/fire/live current (before any AI call)
  photos.ts                            1–3 photos: decode, EXIF-upright, resize, blur/dark hint, duplicate check
  masking.ts                           Indian phone + email masking (same rules as the server copy)
  cost.ts + cost-rates.ts              cost engine + owner-reviewed rate table (empty until O-R3)
  guidance.ts + guidance-library.ts    curated do/don't/questions/red flags, en + hi
  season.ts                            offline season notes
  repair-client.ts                     POST /api/repair/diagnose (code header, abort, error codes)
  repair-store.ts                      IndexedDB `gharplan-repair`
  *.test.ts(x)                         unit/component tests next to the code
server/vercel/repair/                  server logic (Node, Vercel Functions)
  diagnose.ts                          handler: gate → validate form → OpenAI → validate → post-process → reply
  prompt.ts                            fixed, versioned prompt (`repair-v1`), description as quoted data
  schema.ts                            JSON schema sent to OpenAI + own validator (no new dependency)
  openai-diagnose.ts                   request builder + error mapping (verified OpenAI docs, see HR06)
  trades.ts                            server trade list (test keeps it equal to the app list)
  safety.ts                            deterministic safety rules (escalate only)
  postprocess.ts                       normalise, safety merge, electrical referral, confidence band
  masking.ts                           server copy of masking (test keeps both equal on a shared table)
api/repair/diagnose.ts                 3-line Vercel entry, like api/room-ai/design.ts
tests/e2e-start/repair.spec.ts         browser tests with page.route stand-ins (never real OpenAI)
eval/repair/                           gold-set format, scoring script, README (HR17)
docs/decisions/home-repair.md          the running decision record for this feature
docs/plan/home-repair/status.md        card and feature status (updated by every card)
```

**Rules that come from GharPlan and stay binding:** see `AGENTS.md`. Most important here:
- **No secrets anywhere** in code, logs, the bundle or chat. Server keys come only from Vercel `process.env`. `vite.config.ts` `publicEnvProblems` must keep refusing look-alike build variables.
- **No new dependency** without first adding name, version and licence to `docs/decisions/dependencies.md`. No GPL/AGPL. This plan needs **none**: the validator, masking and image checks are hand-written.
- **Every visible string** in both English and Hindi through `apps/web/src/i18n/messages.ts`. The localization lint (`scripts/localization.test.mjs`) rejects hard-coded JSX prose.
- `pnpm check` before every commit. Never skip, weaken or delete a test. Never edit `tests/acceptance/**` or its MANIFEST.
- **One card per branch and per PR.** Every PR ends with the "Owner summary" (AGENTS.md §5).
- **Never copy anything from a competitor:** no names, texts, prompts, images or layouts. The requirement spec is our own clean-room document. Its competitor sections are never used.

## Conventions for this feature

- **Ids:** `crypto.randomUUID()` for checks and photos. No server ids, because nothing is stored on a server.
- **Severity scale (ours):**

  | Level | Meaning |
  |---|---|
  | `routine` | Cosmetic or slow; fix within weeks. |
  | `moderate` | Getting worse; fix within days. |
  | `urgent` | Active damage; fix within 24–48 hours. |
  | `emergency` | Danger to life or property; act now. |

- **Confidence:** the model gives a number from 0 to 1. Users only see a band: low (< 0.5), medium (0.5 to < 0.75) or high (≥ 0.75).
  - These thresholds are **uncalibrated** until HR17 has data. The docs must say so.
- **Money:** whole rupees, shown with the Indian grouping (₹1,25,000). Ranges are rounded as follows:
  - to ₹50 under ₹1,000;
  - to ₹100 under ₹10,000;
  - to ₹500 above that.
- **AI request/response field names:** snake_case, as in `02-requirements.md` §R6.
- **Error codes** shown to the app reuse D92 where they fit (`NOT_SET_UP`, `WRONG_CODE`, `BUSY`, `BUDGET`, `BLOCKED`, `PROVIDER_FAILED`, `TOO_BIG`, `INVALID_REQUEST`). Add only these:
  - `OFF_TOPIC`: the photo is not a home problem;
  - `OUT_OF_SCOPE`: not a home, for example a car or a shop machine;
  - `SCHEMA_INVALID`: the answer stayed invalid after one repair retry.
- **Logs:** only codes, statuses, timings and token counts. Never photos, descriptions, prompts, keys or the access code. This matches D92.

## Definition of done for a card

1. Everything in the card's **Build** section exists.
2. Every test in **Tests** exists and passes. `pnpm check` is green locally.
3. The browser suite the card names passes. Use `pnpm e2e:start --trace off` for this section.
4. `docs/plan/home-repair/status.md` is updated: card status, features touched, test counts.
5. `docs/decisions/home-repair.md` gets a short entry for any routine decision the card made.
6. The PR has the Owner summary. CI is green. If the card is **HIGH** risk, an Opus review (prompt P4) has been done before merge.
