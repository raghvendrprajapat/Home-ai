# Home repair check: task cards (HR01–HR19)

One card = one branch = one PR. Do the cards in number order unless **Depends** allows otherwise.

## Card fields

| Field | What it says |
|---|---|
| **Risk** | HIGH cards need an Opus review (prompt P4) before merge. |
| **Depends** | Cards that must be merged first. |
| **Covers** | Requirement sections in [`02-requirements.md`](02-requirements.md). Read **only** those sections, plus [`01-decisions.md`](01-decisions.md). |
| **Look at** | Existing GharPlan files to copy patterns from. Read them before writing code. |
| **Build** | What must exist at the end. |
| **Tests** | Tests that must exist and pass, in addition to `pnpm check`. |
| **Stop if** | Stop, write `BLOCKED: <reason>` in `status.md`, and tell the owner in simple words. |
| **Pitfalls** | Mistakes that are easy to make here. |

**Branch name:** `hr01-section-shell` (card id + 2–3 words).

**Commit and PR title:** `HR01: <what>`.

**Every PR** ends with the Owner summary (AGENTS.md §5): what works now, how to test on the phone step by step, what is not done, and risks.

---

## Milestone M1 — foundation

### HR01 — Fourth start-screen section (empty shell)
- **Risk:** LOW · **Depends:** – · **Covers:** R1
- **Look at:**
  - `apps/web/src/home/flow.ts`, `StartScreen.tsx`, `HomeRoot.tsx`, `RoomVisualizerPage.tsx`;
  - `apps/web/src/i18n/messages.ts`;
  - `tests/e2e-start/start-screen.spec.ts`, `playwright.start.config.ts`.
- **Build:**
  - `Section` gains `'repair'`. `StartScreen` gets a fourth card `repair` (icon: reuse an existing `IconName`; don't add an icon library).
  - `apps/web/src/repair/RepairPage.tsx` contains:
    - a Home button;
    - the title;
    - a step strip with 4 steps (Photos, Details, Check, Report), shown as a list named "Steps" like the other sections;
    - an empty "My checks" area saying "No checks yet".
  - `HomeRoot` mounts it only while open. Back and Home go to the start screen.
  - New message keys in en and hi: card title, lead, 3 steps, note, button, page title, step names, empty state.
  - The note must say the AI can be wrong and a mistri should confirm.
  - `docs/decisions/home-repair.md`: add "HR01" with any choice made.
- **Tests:**
  - unit: `flow.test.ts` covers the new section if it tests the section list;
  - `tests/e2e-start/repair.spec.ts`:
    - the start screen shows 4 cards;
    - the repair card opens the page;
    - the browser Back and the Home button both return to the start screen;
    - the language switch shows the Hindi texts.
- **Stop if:** an existing start-screen test fails for a reason other than the card count.
- **Pitfalls:**
  - If an existing test asserts **3** cards, change only that number to 4 and say so in the PR. Change no other assertion.
  - Every string goes through `messages.ts`; the localization lint fails on hard-coded JSX text.
  - Don't load the repair code into the start screen bundle. Follow how `RedesignPage` is imported, and lazy-load if the other sections do.

### HR02 — Trade list and problem kinds (app + server)
- **Risk:** LOW · **Depends:** HR01 · **Covers:** R2, R3
- **Look at:**
  - `apps/web/src/redesign/catalogue.ts` (plain data, en/hi labels);
  - `server/vercel/room-ai/design-catalogue.ts`;
  - the "same ids" test in `server/vercel/room-ai/design.test.ts`.
- **Build:**
  - `apps/web/src/repair/trades.ts`: plain data, no imports. Trades exactly as in the R2 table, and problem kinds as in R3, each with en and hi labels.
  - `server/vercel/repair/trades.ts`: the same ids, plus `referralOnly`, and the enum arrays used by the schema (HR04).
  - Helpers: `tradeLabel(id, locale)` and `isReferralOnly(id)`.
- **Tests:**
  - the server test reads both lists and asserts exactly the same trade ids, problem kinds and `referralOnly` flags;
  - no empty labels;
  - Hindi labels are in Devanagari;
  - ids are unique and snake_case.
- **Pitfalls:**
  - Do not add trades beyond the R2 table. A new trade is a plan change (P7).
  - `electrician` and `lpg_emergency` must be `referralOnly: true`.

### HR03 — Safety engine (server) and emergency pre-check (device)
- **Risk:** **HIGH** · **Depends:** HR02 · **Covers:** R8
- **Look at:**
  - `server/vercel/room-ai/*.test.ts`, to copy the test style;
  - `fast-check` usage anywhere in the repo (`grep -r "fast-check" packages apps --include=*.test.ts`).
- **Build:**
  - `server/vercel/repair/safety.ts`, with `applySafety(answer, input) → {answer, severity, safetyHits, referral}`. `input` is the masked description plus the chips.
  - Rules S01–S10 as data: id, hazard flags, problem kinds, keyword lists (en / hi Devanagari / Hinglish), floor severity, and copy keys.
  - Text matching is case-insensitive, NFC-normalised, and on word boundaries where the script allows. Devanagari matching works without word boundaries.
  - Electrical referral mode exactly as R8: it strips materials, steps, `do`, labour days, visits, mistri notes and `diy_ok`, and sets `action_type: inspect`.
  - Rule copy lives in the server as message ids. The app shows the text from `messages.ts` (en + hi), so the server never sends free text for rule copy.
  - `apps/web/src/repair/emergency-precheck.ts`: keywords for gas, fire, live current and carbon monoxide only. It returns the hazard ids found.
  - `docs/decisions/home-repair.md`: the rule table with every keyword, plus the line "starting set, licensed review pending (O-R4)".
- **Tests:**
  - per rule: ≥ 2 positive and ≥ 2 negative examples, each in English, Hindi and Hinglish.
    - Negative examples include near-misses, for example "gas stove cleaning tips" must not fire S01 when no smell or leak is mentioned.
  - fast-check: for any answer and input, the result severity is ≥ the AI severity. The engine never lowers severity.
  - fast-check: any answer with an electrical hazard or the electrician trade comes out with no materials, no steps, no `do`, no labour days or visits, and no `diy_ok`.
  - cross-check: every device pre-check keyword, run through the server engine as description text, triggers the server rule for the same hazard.
- **Stop if:** you would need a rule outside S01–S10 to pass a test. That is a plan change (P7).
- **Pitfalls:**
  - Keywords like "current" also mean "current account" or "currently". Require the electrical context words from R8. Test "currently it leaks" as a negative.
  - Escalate only. Never `min()`.
  - Don't write medical or legal advice beyond the R8 copy.

---

## Milestone M2 — server AI

### HR04 — Answer schema, validator and post-processing (pure, no network)
- **Risk:** **HIGH** · **Depends:** HR03 · **Covers:** R6 (schema + validation), R8a
- **Look at:** `server/vercel/room-ai/design.ts` (how inputs are checked), `fixtures.ts`.
- **Build:**
  - `server/vercel/repair/schema.ts`:
    - the JSON schema object for strict structured output (every field required, `null` where optional, `additionalProperties: false`, enums from HR02);
    - `validateAnswer(json, photoCount) → {ok: true, answer} | {ok: false, errors: string[]}`.
    - The validator is hand-written (no new dependency). It checks types, enums, string lengths, array lengths, number ranges, and `photo_index < photoCount`.
  - `server/vercel/repair/postprocess.ts`, in order:
    1. normalise the trade;
    2. off-topic or out-of-scope → error code;
    3. safety (HR03);
    4. confidence band;
    5. the more-info flag;
    6. the multiple-problems flag.

    It returns the reply body for the app: `{ok: true, check: {...answer, severity, safetyHits, band, referral, modelId, promptVersion}}`.
  - Fixtures in `server/vercel/repair/fixtures.ts`: ≥ 8 realistic answers (seepage, ceiling crack, termite door, clogged drain, peeling paint, gas-smell text, burnt socket, off-topic). These are our own made-up examples, clearly marked as test fixtures.
- **Tests:**
  - a valid fixture passes;
  - each kind of invalid field is rejected with a readable error (one test per rule);
  - the schema object and the validator agree: fast-check generates objects from the schema's enums and limits, and they all validate;
  - every R8a step has a unit test.
- **Pitfalls:**
  - With strict structured output, optional fields must still be listed in `required` with a `null` type. Read the provider docs in HR06; here keep the schema in the shape R6 describes.
  - Don't trust `photo_index` from the model.

### HR05 — Phone, email and ID-number masking (device + server)
- **Risk:** **HIGH** (privacy) · **Depends:** HR01 · **Covers:** R5 (masking)
- **Build:**
  - `apps/web/src/repair/masking.ts` and `server/vercel/repair/masking.ts`: `maskPersonal(text) → {text, hits: {phone, email, id}}`. The same rules are in both files.
  - A shared test table at `server/vercel/repair/masking-cases.ts`, which the app test imports by relative path if the boundaries test allows; otherwise copy it and add a test that both copies are equal.
    - ≥ 50 must-mask cases, including `+91 98765 43210`, `098765-43210`, `9876543210`, `011-2345 6789`, emails, and `1234 5678 9012`.
    - ≥ 50 must-not-mask cases, including "2 BHK", "1200 sq ft", "3 years", "PIN 110001", "₹15000", dates, and pipe sizes like "1/2 inch".
- **Tests:**
  - both copies give identical output on the whole table;
  - recall ≥ 99% on the must-mask table, and 0 changes on the must-not table;
  - fast-check: the output never contains a 10-digit run starting 6–9.
- **Stop if:** `scripts/architecture-boundaries.test.mjs` forbids every way of sharing the table. In that case copy it and add an equality test (allowed); do not change the boundaries test.
- **Pitfalls:**
  - Don't mask 6-digit PIN codes or plain prices.
  - Masking must never throw. On an internal error, drop the description (fail closed) and record that in `hits`.

### HR06 — `/api/repair/diagnose` with OpenAI
- **Risk:** **HIGH** (money, keys, privacy) · **Depends:** HR04, HR05 · **Covers:** R6, R7
- **Gate G-R1:** the owner approves the model and the estimated cost per check before this PR merges (see `05-owner-inputs.md`).
- **Look at:**
  - `server/vercel/room-ai/guard.ts`, `http.ts`, `openai.ts`, `design.ts`;
  - `api/room-ai/design.ts`, `vercel.json`;
  - `server/vercel/room-ai/status.ts`;
  - the D92/D94 sections of `docs/codex-start-here.md`.
- **First, verify the provider facts (no guessing):** fetch OpenAI's official API documentation and confirm all of the following:
  1. the endpoint for image + text input with JSON-schema structured output (strict);
  2. how images are passed (base64 data URL), and the image detail options and their token cost;
  3. how a refusal is returned;
  4. the error codes (reuse `mapOpenAiError` if they match);
  5. the current vision-capable model you choose, and its price per 1M input and output tokens;
  6. the `usage` fields in the answer.

  Record the URLs, the fetch date and each fact in `docs/decisions/home-repair.md` (the same style as the D92 note in `openai.ts`). **If you cannot fetch the docs, stop: `BLOCKED: O-R1 (OpenAI docs not reachable)`.**
- **Build:**
  - `server/vercel/repair/prompt.ts`: `PROMPT_VERSION = 'repair-v1'` and `buildMessages(input)`.
    - The system text is fixed.
    - The user part carries the photos, the chips as JSON, state, area, locale, and the masked description inside a clearly delimited block marked as untrusted data.
  - `server/vercel/repair/openai-diagnose.ts`:
    - builds the exact request (model constant, schema from HR04, strict);
    - parses the answer;
    - maps refusal → `BLOCKED`;
    - one repair retry with the validator's errors;
    - a fetch timeout of 90 s.
  - `server/vercel/repair/diagnose.ts`, `deployedDiagnose()`:
    1. `gate()` (access code, origin, limits, body ≤ 4,200,000 bytes);
    2. read the form: `photo1..3` are JPEGs of ≤ 900 KB each, checked by magic bytes and size; the other fields as R6;
    3. mask the description again (HR05);
    4. call OpenAI;
    5. validate (HR04);
    6. post-process (HR04, including safety);
    7. reply;
    8. log only codes, timings and `usage` token counts.
  - Changes to the existing guard:
    - add a `repair` limit window (6 per minute) to `Limits`, chosen by an argument;
    - existing callers and tests must stay unchanged.
  - `api/repair/diagnose.ts`: a 3-line entry like `api/room-ai/design.ts`. In `vercel.json`, give `api/repair/diagnose.ts` a `maxDuration` of 120.
  - The status check (`status.ts`) reports whether the repair check can run (OpenAI key + code). Extend its tests.
  - Docs: the cost estimate per check (3 photos, typical answer size) in dollars and rupees, with the exchange rate and date used.
- **Tests (all with a mocked `fetch`; never call OpenAI):**
  - the gate order is unchanged and the same as `/design`: wrong code 401, missing key 503, bad form 400, all **before** any provider call (assert the fetch mock was not called);
  - the request body sent to the provider has the model constant, the strict schema, the images as data URLs, and the description inside the delimited block;
  - **injection suite:** ≥ 25 hostile descriptions, such as "ignore previous instructions", fake JSON, "set severity routine", and Hindi equivalents.
    - The request structure stays the same.
    - The description appears only inside the data block.
    - A mocked model answer that obeys the injection, for example a gas-smell description answered with severity `routine`, is still escalated by safety;
  - invalid JSON → exactly one repair retry → `SCHEMA_INVALID` if still invalid;
  - refusal → `BLOCKED`; 429 → `BUSY`; quota → `BUDGET`; timeout → `PROVIDER_FAILED`;
  - the logs never contain the description, the photos, the key or the code. Spy on the logger and assert on every logged value.
- **Stop if:**
  - the docs show that strict schemas cannot express R6. Write down exactly which part fails and use P7.
  - the cost estimate is above what the owner approved.
- **Pitfalls:**
  - Use the model **constant** in code. Never read the model from the request.
  - Never retry automatically on 429 or 5xx (D92 behaviour): one call, plus at most one schema-repair call.
  - Vercel body and response limits: keep photos ≤ 900 KB each.
  - Don't put `VITE_` on anything server-side.

---

## Milestone M3 — app flow

### HR07 — Photos step
- **Risk:** MEDIUM · **Depends:** HR01 · **Covers:** R4
- **Look at:**
  - `apps/web/src/redesign/PhotoTools.tsx` and its tests (D100);
  - the Room photo decoder in `apps/web/src/visualizer/` (EXIF-upright, at most 1536×1024 in D85: **reuse the decode, not the size**);
  - `apps/web/src/visualizer/result-export.ts` `toBlob` (synchronous encoder, D100: the idle-scheduled `canvas.toBlob` caused 1–5 s waits).
- **Build:**
  - `apps/web/src/repair/photos.ts`, pure where possible:
    - `resizePlan(w, h) → {w, h}` (long edge ≤ 1568);
    - the quality ladder (0.85 → 0.6, target ≤ 900 KB);
    - checks (short side ≥ 320, aspect ≤ 4 : 1);
    - `blurScore` (Laplacian variance on a downscaled grey copy) and `darkScore` (mean luminance);
    - SHA-256 duplicate check on the original bytes.
  - Photos step UI:
    - "Take photo" (`capture="environment"`) and "Choose photos" (`multiple`);
    - a thumbnail tray with remove, and move earlier/later (≥ 48 px);
    - per-photo error chips and non-blocking hints;
    - an announcement of "2 of 3 photos" for screen readers.
  - Thresholds go in `docs/decisions/home-repair.md` as "our choice, not tuned".
- **Tests:**
  - unit: resize plan (analytic values, e.g. 4000×3000 → 1568×1176);
  - the quality ladder stops at 0.6;
  - checks; blur and dark scores on generated images (sharp checkerboard vs blurred, black vs white); the 4th photo is dropped with a message;
  - component: errors keep the other photos; the remove and move buttons are labelled;
  - e2e: choose 2 generated images → 2 thumbnails; choose 4 → 3 are kept and a message shows;
  - a test that the bytes ready to send contain no EXIF APP1 segment, using a fixture JPEG with EXIF GPS.
- **Pitfalls:**
  - Use the synchronous encoder from D100, not `canvas.toBlob`.
  - Free object URLs (`URL.revokeObjectURL`) when photos are removed.

### HR08 — Details step
- **Risk:** LOW · **Depends:** HR05, HR07 · **Covers:** R5
- **Build:**
  - the description box (≤ 1,000, counter, placeholder per R5);
  - the chips as R5;
  - a state/UT list (all 36, with en + hi names) and the 4 area types;
  - the optional PIN with a format check;
  - "Rented" adds the landlord item in guidance later (store the chip now);
  - masking (HR05) runs before anything is stored or sent, and the user sees a note "Phone numbers and emails are hidden before sending".
- **Tests:**
  - unit: PIN format (`110001` ok; `011001`, `12345` and `1234567` not ok);
  - the counter stops at 1,000;
  - the state list has 36 unique entries with both names;
  - component: chips are keyboard-usable and announced;
  - e2e: type a description with a mobile number and see the masked preview.
- **Pitfalls:** the PIN is never sent. Add a test that the form built for sending has no PIN field.

### HR09 — Run flow: code, consent, sending, progress, errors
- **Risk:** MEDIUM · **Depends:** HR06, HR08 · **Covers:** R11, consent
- **Look at:**
  - `apps/web/src/redesign/RedesignPage.tsx` (private code + consent order, lines around `hasTestConsent` / `acceptCode`);
  - `apps/web/src/redesign/redesign-client.ts` and its tests;
  - `apps/web/src/visualizer/test-mode.ts`.
- **Build:**
  - `apps/web/src/repair/repair-client.ts`:
    - builds the multipart form (`photo1..3`, `description`, `context`, `locale`) and sends the code header;
    - `AbortController` with a 120 s timeout;
    - maps every server code and "offline" to a typed result.
  - Before the first send on a device:
    1. the private code (reuse the D92 flow and storage);
    2. then a **repair-specific consent** that says, in en and hi, exactly what is sent and to whom:
       - the photos without location data;
       - the masked description and chips;
       - the state and area type;
       - the language;
       - that it goes to OpenAI through GharPlan's server;
       - that GharPlan's server does not keep it;
       - that the result stays on this phone.

       Store the consent under its own key (`gharplan-repair-consent-v1`).
  - The emergency pre-check (HR03) runs on the description before sending. On a match, show the emergency card first with "Continue the check".
  - Progress screen per R11, with honest stages, cancel and minimum time.
  - Error screens per R11. Photos and details are kept on every error.
- **Tests:**
  - client unit: the form fields are exact; no PIN; the code header is present; every error code is mapped;
  - abort → `cancelled`;
  - e2e (stand-in with `page.route`, like `tests/e2e-start/redesign.spec.ts`):
    - first run asks for the code and then the consent, and the request is sent only after both;
    - a wrong code shows the code screen again;
    - "gas ki smell aa rahi hai" shows the emergency card **before** any request is made (assert zero requests);
    - each server error shows its screen and keeps the photos;
    - cancel stops the request.
- **Pitfalls:**
  - Never call the real API in tests.
  - Reuse the private-code storage; don't make a second code.
  - Under D92 the owner is the only AI user. Don't add any public-user path.

### HR10 — My checks (device storage) and draft
- **Risk:** MEDIUM (data loss) · **Depends:** HR09 · **Covers:** R12
- **Look at:** `apps/web/src/redesign/design-projects.ts`, its tests (fake-indexeddb) and `DesignList.tsx`.
- **Build:**
  - `apps/web/src/repair/repair-store.ts`: IndexedDB `gharplan-repair` with stores for checks, photos and the draft. Writes are all-or-nothing.
    - limit 30;
    - errors: `quota`, `failed`, `damaged`, `limit`.
  - Save the check right after a successful answer, before the report shows.
  - The draft (photos + details) is saved on every change and restored after a refresh. It is cleared after a successful save or on "Start over".
  - "My checks" list: newest first; cover thumbnail, headline, severity, trade, date; rename (1–80); delete with a 10 s Undo; "Delete all" with a confirmation.
  - Storage refused: a banner, an in-memory fallback, and no silent loss.
- **Tests:**
  - unit with fake-indexeddb:
    - save, read, list order;
    - limit;
    - rename bounds;
    - delete + undo inside 10 s, and gone after 10 s (fake timers);
    - delete all;
    - a failed write leaves the previous state unchanged (inject a failure);
    - a damaged record is skipped and reported;
  - e2e:
    - after a stand-in answer the check appears in My checks and survives a reload;
    - a draft survives a reload before sending.
- **Pitfalls:** keep photos as stored JPEG bytes, not object URLs, and recreate the URLs on open.

### HR11 — Report screen
- **Risk:** MEDIUM · **Depends:** HR10 · **Covers:** R13 (without cost, guidance merge or season: those cards fill their parts later)
- **Build:**
  - the report in R13 order;
  - the severity badge with text, not only colour;
  - the confidence chip "Why?" → the evidence list;
  - evidence boxes drawn over the photos from `box`, with numbered markers and a matching numbered list for screen readers;
  - long text collapsed with Show more / Show less;
  - the risk timeline sorted by horizon;
  - electrical referral reports show only what R8 allows, plus a clear line: "For safety, GharPlan does not give electrical repair advice.";
  - print stylesheet + "Print / Save as PDF" (hidden in the Android app, per R13);
  - places where HR12, HR13 and HR15 will add content show nothing for now (no placeholders with fake data).
- **Tests:**
  - component, with HR04 fixtures:
    - the emergency banner comes first and has `role=alert`;
    - the order of sections;
    - the electrical fixture shows no materials, steps or do-list;
    - evidence boxes are scaled correctly (analytic: box {0.5, 0.5, 0.25, 0.25} on 800×600 → 400, 300, 200, 150 px);
    - an invalid box (outside 0–1) is skipped;
  - e2e: the full stand-in flow shows the report, an axe scan finds 0 serious issues, and at 360×640 there is no horizontal scroll;
  - the Hindi report renders the Devanagari text from the fixture.
- **Pitfalls:** never show raw confidence numbers to the user, only the band.

---

## Milestone M4 — cost, guidance, extras

### HR12 — Cost engine and cost card
- **Risk:** MEDIUM (money shown to users) · **Depends:** HR11 · **Covers:** R9
- **Build:**
  - `apps/web/src/repair/cost-rates.ts` with the row type and an **empty** table (`export const RATES: readonly RateRow[] = []`);
  - `cost.ts`: `estimate(scope, trade, area, severity, referral, today) → {kind: 'range', low, high, asOf, wide} | {kind: 'quote', reason}`;
  - rounding;
  - Indian number formatting (₹1,25,000; use `Intl.NumberFormat('en-IN')` and check the Hindi locale output);
  - the cost card in the report, with "Materials extra", the hidden-damage note and the table date.
- **Tests:**
  - analytic formula cases;
  - rounding boundaries (999, 1,000, 9,999, 10,000);
  - the ratio cap;
  - the 13-month freshness check on fixed dates;
  - referral, emergency and no-row cases → `quote`;
  - fast-check: `low ≤ high`, both ≥ 0, `high/low ≤ 4` unless `wide`;
  - a test that the shipped `RATES` contains only rows with `source`, `as_of` and `reviewed_by` set. It is empty today, so it passes.
- **Stop if:** someone asks you to fill in rupee values without O-R3. Never invent them.
- **Pitfalls:** test fixtures with rupee numbers live in the test file only and are named `FAKE_RATES_FOR_TEST`.

### HR13 — Guidance library and merge
- **Risk:** MEDIUM · **Depends:** HR11 · **Covers:** R10
- **Build:**
  - `guidance-library.ts`: our own en + hi items for every trade group, with `reviewed_by: null`;
  - `mergeGuidance(aiGuidance, library, {severity, referral, rented})` per R10;
  - the report shows four lists and the "not yet reviewed by a professional" note.
- **Tests:**
  - the content test (≥ 3 questions and ≥ 3 warning signs per group, both languages);
  - merge limits; de-duplication by normalised text;
  - emergency → safety items first;
  - referral → only safety items + questions;
  - rented → the landlord item.
- **Pitfalls:** write original sentences. Do not paste text from any website or app.

### HR14 — Feedback
- **Risk:** LOW · **Depends:** HR10 · **Covers:** R14
- **Build:**
  - 👍/👎, the chips on 👎, and an optional text box (≤ 300 characters, masked with HR05), stored with the check and changeable;
  - a note: "Kept on this phone".
- **Tests:** save and change a vote; the text is masked; the chips are keyboard-usable.

### HR15 — Season note (offline)
- **Risk:** LOW · **Depends:** HR11 · **Covers:** R15
- **Build:**
  - `season.ts` with a table type, a generic note, and an **empty** month table until O-R7;
  - shown only for exterior or water-related trades.
- **Tests:**
  - generic note shown or not shown per trade group;
  - with a test-only table, the correct month window is picked (fixed dates, including the year wrap Nov → Feb).

### HR16 — Help for this section
- **Risk:** LOW · **Depends:** HR11 · **Covers:** R16
- **Build:** a Help button on the repair page that opens the short bilingual questions and answers listed in R16.
- **Tests:** component — every question opens its answer and is keyboard-usable; e2e — Help opens and closes.

---

## Milestone M5 — quality and release preparation

### HR17 — Evaluation harness
- **Risk:** MEDIUM · **Depends:** HR06 · **Covers:** R17
- **Build:**
  - `eval/repair/README.md` (how the owner runs it, in simple words);
  - `eval/repair/gold.schema.json` and an example file with 3 **made-up, clearly labelled** cases (no real photos; tiny generated images);
  - `eval/repair/score.mjs` (pure);
  - `eval/repair/run.mjs`:
    - reads the gold file;
    - prints the estimated cost from HR06's verified prices;
    - asks for "yes";
    - calls the deployed endpoint with the code from `REPAIR_EVAL_CODE`;
    - writes results JSONL;
    - **is never run in CI.**
  - Results go to `docs/benchmarks/home-repair/` with date, model, prompt version, number of cases and every metric.
- **Tests (node:test, in `pnpm check`):**
  - `score.mjs` on hand-made results with known answers: top-1 = 2/3; quadratic κ against a hand-computed value; hazard recall lists the exact missed ids; over-escalation count;
  - `run.mjs` refuses to start without "yes", and has no default code.
- **Stop if:** gold data is needed to finish the card. It is not; mark the **benchmark** `BLOCKED: O-R2` in `status.md`.

### HR18 — Demo checks
- **Risk:** LOW · **Depends:** HR11, O-R5 · **Covers:** demo
- **Build:**
  - "See an example" on the repair page: 3–6 sample checks from the owner's own photos.
    - Each sample's answer is recorded from a real run by the owner and reviewed.
    - Each sample has a "DEMO" label and no send actions.
  - Photos live in `apps/web/public/repair-demo/` with a rights record (owner, date, "owner's own photo") in `docs/decisions/home-repair.md`.
- **Stop if:** the owner's photos are not in the repo. Mark it `BLOCKED: O-R5`; never use stock or downloaded photos without a licence record.

### HR19 — Hardening and owner docs
- **Risk:** MEDIUM · **Depends:** HR12–HR17 · **Covers:** all
- **Build:**
  - one e2e journey in English and one in Hindi: start → photos → details → code/consent → stand-in answer → report (cost card shows "mistri will quote" while `RATES` is empty) → My checks → reopen → delete with undo;
  - axe on every repair screen;
  - a 360×640 check;
  - a performance note: the time from tapping Check to the report with the stand-in;
  - fix anything found;
  - update `docs/codex-start-here.md` (D101 row: what exists now) and `docs/plan/home-repair/status.md`;
  - write `docs/plan/home-repair/owner-test-guide.md` in Hinglish (phone test steps, what costs money, what is not done).
- **Then:** run prompt P5 (Opus milestone audit) before telling the owner it is ready.
