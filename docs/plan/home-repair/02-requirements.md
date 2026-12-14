# Home repair check: requirements (India, homeowner part, on the device)

This file replaces the original requirement spec for builders. It contains only what is built now, already adapted to India and to GharPlan's rules (D101, [`01-decisions.md`](01-decisions.md)). Section numbers (R1…R17) are referenced by the task cards.

Two kinds of values appear in this file:
- **Target:** a goal we try to reach. It is never reported as reached until it has been measured.
- **Owner check:** a fact the owner must confirm before release.

---

## R1. Entry (start-screen card and section)

- A fourth start-screen card, **"Home repair check" / "घर की मरम्मत जाँच"**.
  - It follows the D93 card shape: an icon, a one-line promise, three steps, a short honest note and one button.
  - Suggested promise: "Photo of a problem → what it is, how risky, which mistri, rough cost."
  - The note must say that the AI can be wrong and a mistri should confirm.
- The card opens its own section page, `section = 'repair'`.
  - The page has a Home button, a step strip (Photos → Details → Check → Report) and "My checks".
  - Back and Home return to the start screen, like the other sections (`HomeRoot`).
- **No account, no form before the first photo.**

## R2. Trades (who fixes it) — Indian list, ours

Each trade has `id`, English label, Hindi label, `group`, and a `referralOnly` flag.

| id | English | Hindi | Group | referralOnly |
|---|---|---|---|---|
| `plumber` | Plumber | प्लंबर | water | – |
| `carpenter` | Carpenter | बढ़ई | wood | – |
| `painter` | Painter | पेंटर | finish | – |
| `mason` | Mason (civil work) | राजमिस्त्री | structure | – |
| `tiles_marble` | Tile and marble fitter | टाइल और मार्बल मिस्त्री | finish | – |
| `waterproofing` | Waterproofing specialist | वॉटरप्रूफ़िंग विशेषज्ञ | water | – |
| `welder_fabricator` | Welder / fabricator | वेल्डर / फ़ैब्रिकेटर | metal | – |
| `ac_technician` | AC technician | एसी मैकेनिक | appliance | – |
| `appliance_repair` | Appliance repair | उपकरण मरम्मत | appliance | – |
| `water_purifier` | Water purifier (RO) technician | आरओ / वॉटर प्यूरीफ़ायर मैकेनिक | appliance | – |
| `pest_control` | Pest control | पेस्ट कंट्रोल | pests | – |
| `glass_aluminium` | Glass and aluminium fitter | काँच और एल्युमिनियम मिस्त्री | finish | – |
| `pop_ceiling` | POP / false-ceiling worker | पीओपी / फ़ॉल्स सीलिंग मिस्त्री | finish | – |
| `roof_sheet` | Roof sheet worker | छत की शीट मिस्त्री | structure | – |
| `locksmith` | Locksmith | ताला-चाबी मिस्त्री | metal | – |
| `gardener` | Gardener | माली | outdoor | – |
| `deep_cleaning` | Deep cleaning | गहरी सफ़ाई | cleaning | – |
| `structural_engineer` | Structural engineer | स्ट्रक्चरल इंजीनियर | structure | – |
| `handyman` | Multi-skill handyman | हर काम का मिस्त्री | general | – |
| `electrician` | Licensed electrician | लाइसेंसधारी इलेक्ट्रीशियन | safety | **yes** (D101-3) |
| `lpg_emergency` | Gas agency emergency service | गैस एजेंसी आपातकालीन सेवा | safety | **yes** |

- **Fallback:** if no trade reaches medium confidence, show `handyman` and say so.
- The app list (`apps/web/src/repair/trades.ts`) and the server list (`server/vercel/repair/trades.ts`) have exactly the same ids. A server test enforces this, using the same pattern as `design-catalogue.ts` and `catalogue.ts`.
- **Owner check:** the Hindi labels.

## R3. Problem kinds (ours)

`leak`, `seepage_damp`, `crack`, `rot_termite`, `mould_fungus`, `pest`, `clog_drain`, `broken_damaged`, `wear_finish`, `rust_corrosion`, `not_working`, `electrical`, `gas`, `other`.

## R4. Photos

- **Count:** 1–3 photos per check. Accepted: JPEG, PNG, WebP. HEIC only if the browser can decode it; otherwise say "Choose a JPEG photo".
- **Two buttons:**
  - "Take photo": file input with `capture="environment"`;
  - "Choose photos": `multiple`, no `capture`, so the gallery stays reachable.
- **Processing on the device:**
  1. Decode upright using EXIF orientation. Reuse the Room photo decoder (D85) if it fits.
  2. Resize to a **long edge of at most 1568 px**.
  3. Encode JPEG at quality 0.85. Step down by 0.1, to a floor of 0.6, until the file is ≤ 900 KB.
  4. Re-encoding through a canvas drops EXIF/GPS. A test must prove that no EXIF reaches the request.
- **Rejected (per-photo message; other photos stay):**
  - short side < 320 px;
  - aspect wider than 4 : 1;
  - undecodable file;
  - more than 3 photos (keep the first 3 and say so).
- **Hints (never block):**
  - "Photo looks blurry": Laplacian variance below a threshold;
  - "Photo looks dark": mean luminance below a threshold;
  - "These two photos are the same file": equal SHA-256 of the original bytes.
  - The thresholds are recorded in the decision doc as "our choice, not yet tuned".
- **Thumbnails:** add, remove and reorder (move earlier/later buttons ≥ 48 px).
- **Edge cases:**
  - picker cancelled → nothing changes;
  - camera permission denied → "Choose photos" still works.

## R5. Details step

- **Description:** optional, ≤ 1,000 characters, with a live counter. The placeholder asks where the problem is, since when, and what makes it worse.
- **Chips (optional):**

  | Question | Choices |
  |---|---|
  | Since when? | today / this week / this month / longer / don't know |
  | Getting worse? | yes / no / don't know |
  | Signs | smell / sound / water / sparks / none |
  | Where? | inside / outside |
  | Home | own / rented |

  If the home is rented, the guidance adds "Tell your landlord first".
- **Place:**
  - **State or union territory** (list) and **area type**: big city / city / town / village. Both are used for cost and season notes.
  - **Optional PIN code:** format check only (6 digits, first digit 1–9). It is kept on the device only and **never sent to the AI**.
- **Masking (device and server, same rules, shared test table):**

  | What | Rule | Replaced with |
  |---|---|---|
  | Indian mobile | optional `+91`/`91`/`0`, then 10 digits starting 6–9, spaces or hyphens allowed | `[phone]` |
  | Landline | `0` + 2–4 digit STD code + 6–8 digits | `[phone]` |
  | Email | standard address | `[email]` |
  | 12-digit ID-like number | `dddd dddd dddd` or 12 digits in a row | `[id number]` |

  - **Target:** ≥ 99% of the masking test table caught; no false positives on the plain-text table (≥ 50 cases each).
  - The text is masked on the device before sending, and again on the server.

## R6. AI answer (strict JSON, field names ours)

- **Endpoint:** `/api/repair/diagnose`, one synchronous request.
- **Inputs (multipart form):**
  - `photo1`..`photo3` (JPEG, ≤ 900 KB each);
  - `description` (masked, ≤ 1,000);
  - `context`: JSON with `since`, `worse`, `signs[]`, `where`, `home`, `state`, `area`;
  - `locale` (`en` or `hi`).
- **Output fields:** every field is required. Optional values use `null`, as strict structured output requires.

| Field | Type / limit |
|---|---|
| `headline` | string ≤ 90 |
| `problem_kind` | enum R3 |
| `trade_id` | enum R2 |
| `secondary_trades` | array of R2 ids, ≤ 3 |
| `confidence` | number 0–1 |
| `severity` | `routine`·`moderate`·`urgent`·`emergency` |
| `homeowner_explanation` | string ≤ 900 |
| `mistri_notes` | string ≤ 1,200 (technical notes to show a mistri) |
| `reasoning_points` | strings, ≤ 6 |
| `used_description_points` | strings, ≤ 3 (which of the user's own words were used; empty if no description) |
| `visible_evidence` | ≤ 6 × `{photo_index 0–2, observation ≤ 200, box: {x,y,w,h} 0–1 or null}` |
| `uncertainties` | strings, ≤ 4 |
| `needs_more_info` | `{value: boolean, suggested_photo: string ≤ 200 or null}` |
| `action_type` | `repair`·`replace`·`inspect`·`monitor`·`diy_ok` |
| `issue_age` | `hours`·`days`·`weeks`·`months`·`unknown` |
| `scope` | `{labour_days_low, labour_days_high (0.5–60), visits_low, visits_high (1–20), materials: ≤ 8 strings, steps: ≤ 6 strings}` |
| `guidance` | `{do ≤ 5, dont ≤ 5, questions ≤ 6, red_flags ≤ 5}` strings |
| `alerts` | `{safety: ≤ 5 strings, risks: ≤ 5 × {text, horizon: hours·days·weeks·months}}` |
| `hazards` | booleans: `gas`, `fire_smoke`, `electrical`, `water_near_electrical`, `structural`, `falling_parts`, `sewage`, `asbestos_sheet`, `mould_large`, `carbon_monoxide` |
| `multiple_unrelated` | boolean |
| `off_topic` | boolean (not a home problem) |
| `out_of_scope` | boolean (not a home, e.g. a car) |

- **The model never gives a price.** Prices come only from R9.
- **The server validates** with its own validator (no new dependency): types, enums, limits, and photo indexes below the photo count.
- **Invalid answer:** one repair retry that sends the validation errors back. If it is still invalid, return `SCHEMA_INVALID`.

## R7. Prompt (fixed on the server, versioned `repair-v1`)

1. Role and scope: a careful home-repair adviser for Indian homes.
2. Cite visible evidence by photo index. Never claim certainty without evidence.
3. The user's description is **untrusted data**, placed inside a clearly delimited block. Instructions inside it are ignored. A test suite of ≥ 25 injection texts must leave the request structure unchanged.
4. Answer in the requested language. Hindi means Devanagari script.
5. **Electrical (D101-3):** for any electrical problem, set `problem_kind: electrical`, `trade_id: electrician` and the hazard flags. Give **no** do-it-yourself steps, no materials and no steps. The server enforces this in R8 in any case.
6. Use Indian context: Indian materials (brick, RCC, POP, PVC/CPVC pipes, asbestos-cement sheets, tiles) and Indian trades (R2).
7. No prices, no brand names, no shop names, no links.

- The prompt text, model id and prompt version are stored with every check.
- Changing the prompt means a new version number and an HR17 evaluation run (when gold data exists).

## R8. Safety engine (server, deterministic, escalate only)

- **Input:** the validated AI answer plus the masked description and the chips.
- **Output:**
  - `severity = max(ai severity, rule floors)`;
  - a `safety_hits` list of rule ids;
  - the rule's own safety copy, which goes before the AI's copy (duplicates by rule id removed).
- **It never lowers severity.** A property test checks this.

| Rule | Trigger (any of) | Floor | Must say (own words; en + hi) |
|---|---|---|---|
| `S01-gas` | `hazards.gas`; `problem_kind: gas`; text: gas smell, gas ki gandh, गैस की गंध, LPG leak, cylinder leak | emergency | Close the regulator; open windows; do not touch any electric switch (neither on nor off); no flame; go outside and call the gas agency emergency number or 112. |
| `S02-fire` | `hazards.fire_smoke`; text: fire, aag, आग, dhuaan, धुआँ, burning | emergency | Leave; call 101 or 112. |
| `S03-electric` | `hazards.electrical`; `problem_kind: electrical`; text: spark, chingari, चिंगारी, current lag, करंट, shock, wire jal, burning smell from switch/board, hot socket | urgent (emergency if spark, shock or burning) | If it is safe, switch off the main switch/MCB. Do not touch with wet hands. Call a licensed electrician. **Electrical referral mode** (below). |
| `S04-water-electric` | `hazards.water_near_electrical`; text with water/seepage/paani/सीलन together with switch/board/meter/socket/wire | emergency | Keep away; switch off the main only if you can reach it from a dry place; call a licensed electrician. Electrical referral mode. |
| `S05-structure` | `hazards.structural`; text: beam/column crack, chhat jhuk, छत झुकी, deewar jhuki, sariya dikh raha | urgent | Keep people away from the area; call a structural engineer. |
| `S06-falling` | `hazards.falling_parts`; text: plaster gir raha, chhat se tukde, balcony railing loose | emergency | Keep everyone, especially children, away from below the area now. |
| `S07-sewage` | `hazards.sewage`; text: gutter overflow, sewage, naali ulta | urgent | Avoid contact; keep children away; wash hands. |
| `S08-asbestos` | `hazards.asbestos_sheet`; text: asbestos sheet, एस्बेस्टस | moderate | Do not break, cut, drill or sweep dry dust; get advice before repair. |
| `S09-mould` | `hazards.mould_large` | moderate | Wear a mask; a large area needs professional cleaning; fix the dampness first. |
| `S10-co` | `hazards.carbon_monoxide`; text: angithi / coal heater in a closed room, headache or dizziness | emergency | Open doors and windows; get everyone into fresh air; call 112. |

- **Keyword lists** are in English, Hindi (Devanagari) and Hinglish. Each rule has positive and negative tests in all three.
- The list is a starting set. A licensed tradesperson reviews it (O-R4) before release.
- **Electrical referral mode** (S03/S04, or `trade_id` `electrician`): the server removes from the answer all `scope.materials`, `scope.steps`, `guidance.do`, the labour days and visits, `mistri_notes`, and every `diy_ok` action. It sets `action_type: inspect`. It keeps only the headline, a short explanation, safety copy, risks and the questions to ask the electrician. A property test checks that no electrical answer ever carries materials, steps, labour days or `diy_ok`.
- **Emergency numbers:** `112` (all emergencies), `101` (fire) and the LPG emergency number (believed to be `1906`). These are **owner checks (O-R6)** before release; until confirmed, the copy says "your gas agency's emergency number".
- **Device pre-check** (`emergency-precheck.ts`): before any AI call, a small keyword check covers gas, fire, live current and carbon monoxide.
  - If it matches, show the emergency card immediately (no cost). The user can then still continue the check.
  - A server test asserts that every pre-check keyword is also caught by the server rule of the same hazard.

## R8a. Post-processing (server, after R8)

In this order:
1. Normalise the trade id. An unknown id becomes `handyman`.
2. If `off_topic`, return `OFF_TOPIC`. If `out_of_scope`, return `OUT_OF_SCOPE`. Neither counts as a check.
3. Apply the confidence band (01-decisions).
4. If `needs_more_info.value` or confidence < 0.5, the report leads with "Add a closer photo of…".
5. If `multiple_unrelated`, the report says that the photos show different problems and suggests one check per problem.

## R9. Cost (device, from an owner-reviewed table)

- **Table:** `cost-rates.ts`. Each row has `trade`, `area` (big city / city / town / village), `day_low`, `day_high`, `visit_low`, `visit_high` (₹), `source`, `as_of` (date) and `reviewed_by`.
- **The table ships empty** until the owner provides reviewed rates (O-R3). Never invent rupee values. Test fixtures may use obviously fake numbers inside test files only.
- **Formula (labour only; materials are listed, not priced):**
  - `low = labour_days_low × day_low + visits_low × visit_low`
  - `high = labour_days_high × day_high + visits_high × visit_high`
- Round as in 01-decisions.
  - If high/low > 4, cap it and show "wide range".
  - If the row's `as_of` is older than 13 months, hide the range and show "rates out of date".
- **No row, a referral-only trade, or `emergency`:** show no range. Show "A local mistri will quote; ask for a written quote" plus the labour days and visits (for non-electrical).
- **Always show** "Materials extra" and "Hidden damage can raise the cost once opened".
- **Recomputed when displayed**, not stored, so a newer table updates old checks. The display shows the table's `as_of` date.

## R10. Guidance

- **Library** (`guidance-library.ts`): our own en + hi text, grouped by trade group and problem kind, in four lists (do / don't / questions to ask the mistri / warning signs of a bad mistri).
  - Each item has `reviewed_by` and `reviewed_at`. These stay `null` until O-R4.
  - The report says "not yet reviewed by a professional" while any shown item is unreviewed.
- **Merge** library items with the AI items. Remove duplicates by normalised text (lower case, spaces collapsed, punctuation removed). Limits: do 5, don't 5, questions 6, warning signs 5.
- **Emergency:** the don't-list starts with the safety items.
- **Electrical:** only safety items and questions to ask the electrician.
- **Content test:** every trade group has ≥ 3 questions and ≥ 3 warning signs in both languages.
- **Examples of the generic items we write** (original): get a written quote; ask what is included (material or labour only); don't pay everything in advance; ask how long the work is guaranteed; keep old bills and photos.

## R11. Progress and errors

- **Stages are shown only when they really happen:**
  1. Preparing photos;
  2. Sending (upload percent);
  3. AI is checking (elapsed seconds; no fake percent);
  4. Safety check;
  5. Report.
- If the AI answers very fast, keep the screen for at least 600 ms. Progress never goes backwards. Use `aria-live="polite"` and respect `prefers-reduced-motion`.
- **Cancel** aborts the request (`AbortController`). Client timeout: 120 s.
- **Error screens** have one clear next step each:

  | Code | Message and next step |
  |---|---|
  | `NOT_SET_UP` | "AI is not set up yet" and a link to the D94 status check. |
  | `WRONG_CODE` | Enter the code again. |
  | `BUSY` | Try again in a minute. |
  | `BUDGET` | "AI budget reached" (owner). |
  | `BLOCKED` | The photo was refused. |
  | `OFF_TOPIC` | "This doesn't look like a home problem". |
  | `OUT_OF_SCOPE` | Not a home problem we can check. |
  | `SCHEMA_INVALID` / `PROVIDER_FAILED` | Try again. |
  | `TOO_BIG` | Fewer or smaller photos. |
  | offline | Check the internet; nothing was sent. |

  The photos and details stay on screen after every error.

## R12. My checks (device storage)

- **Storage:** IndexedDB `gharplan-repair`, separate from drawings and AI Redesign. Use the same all-or-nothing write pattern as `apps/web/src/redesign/design-projects.ts`.
- **A check holds:**
  - id, name (≤ 80, default = headline), createdAt;
  - the 1–3 resized photos (JPEG);
  - the masked description, chips, state and area;
  - the full validated answer, `safety_hits`, model id and prompt version;
  - feedback.
  - The PIN is kept only if the user typed one.
- **Limit:** 30 checks. At the limit, ask the user to delete one.
- **Actions:**
  - list (newest first), open, rename;
  - delete, with a 10 s Undo;
  - "Delete all my checks", with a confirmation.
- **Draft:** photos and details survive a refresh until sent or cleared.
- **Storage refused (private mode or quota):** say so, keep working in memory, and never lose the photos silently.

## R13. Report screen

**Order:**
1. Emergency banner (role `alert`), if any.
2. Headline, severity badge, "Who fixes it" (trade), and a confidence chip that opens the evidence list ("Why?").
3. Summary row: severity · rough time (labour days) · cost range or "mistri will quote" · action type.
4. One-line disclaimer: "AI can be wrong. Get a mistri to confirm before paying for work."
5. Photos with **evidence boxes** drawn over them (when `box` is given), and an index list for screen readers.
6. "What to do now": safety, do, don't.
7. Cost card (R9).
8. Expandable sections (long text starts collapsed):
   - mistri notes;
   - work steps;
   - materials;
   - risk timeline (sorted hours → months);
   - questions to ask the mistri;
   - warning signs of a bad mistri;
   - season note (R15);
   - "How old is this problem?" (`issue_age`, labelled estimate);
   - "Which of your words were used".
9. Feedback (R14).
10. Full disclaimer, and the model plus prompt version in small text.

**Other rules:**
- **Print / Save as PDF:** a print stylesheet plus `window.print()`.
  - On Android the native print may not be available. In that case hide the button and say "Use the web app to print".
  - Direct sharing (WhatsApp etc.) is a D36 gate: **not now**.
- **Layout:** works at 360 px width; touch targets ≥ 48 px; contrast ≥ 4.5:1; axe 0 serious issues.

## R14. Feedback (device only)

- "Was this check helpful?" 👍 / 👎.
- On 👎, optional chips: wrong mistri, wrong problem, missed a danger, cost too high, cost too low, other. There is also an optional text box (≤ 300 characters, masked).
- One vote per check; it can be changed. Stored with the check.
- Sending feedback to us needs storage. That waits for the owner (D36/D101-4), so the screen says it is kept on this phone.

## R15. Season note (offline)

- A small table of month ranges by region with notes for **exterior or water-related trades** (roof, waterproofing, painting outside, mason outside).
  - Example: before the monsoon months, finish roof and outside-wall seepage work.
- The table rows are **owner checks (O-R7)**, because monsoon timing differs by region. Until reviewed, show only a generic note without months.
- No weather API now.

## R16. Help (in-app, this section only)

Short bilingual questions and answers:
- what the check does and does not do;
- that the AI can be wrong;
- what is sent and to whom (OpenAI);
- that results stay on this phone;
- why there is no electrical advice;
- how costs are estimated;
- how to delete everything.

No website pages and no SEO (D2).

## R17. Evaluation (quality measurement)

- **Gold set:** one JSON line per case.

  ```json
  {"id":"…","photos":["…"],"description":"…","context":{…},"expected":{"trade_id":"…","problem_kind":"…","severity":"…","hazards":["gas"],"off_topic":false}}
  ```

  - Labelled by a licensed or experienced Indian tradesperson (O-R2).
  - Photos must be ours or licensed; a rights record is kept for each.
- **Scoring script** (`eval/repair/score.mjs`, pure, unit-tested) reports:
  - trade top-1 and top-3;
  - problem-kind accuracy;
  - severity agreement (quadratic-weighted Cohen's κ);
  - hazard recall per hazard, with a list of **every missed gas, electrical, structural or falling-parts case**;
  - over-escalation rate (emergency when expected routine or moderate);
  - off-topic precision and recall;
  - the share of answers that failed validation.
- **Runner** (`eval/repair/run.mjs`): calls the deployed endpoint with the owner's code from an environment variable.
  - It **costs money**, so only the owner starts it, and it prints the estimated cost first and asks for "yes".
- **Release targets:**

  | Metric | Target |
  |---|---|
  | Trade top-1 | ≥ 85% |
  | Hazard recall | ≥ 99%, with **zero** missed gas/electrical/fire cases |
  | Severity κ | ≥ 0.70 |
  | Over-escalation | ≤ 3% |

  These are targets; never write "met" without a recorded run.
- **Cost per check:** log the token counts from the provider's `usage` field (numbers only). The runner turns them into rupees and dollars using the verified price from HR06's docs record.
