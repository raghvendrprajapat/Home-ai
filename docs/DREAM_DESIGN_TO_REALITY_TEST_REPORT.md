# Dream design to reality: test report (D109)

Date: 2026-12-15. Builder: Claude Code. Every number below comes from a command that was actually run; nothing
here was tested on a real phone or against the real OpenAI service. The tests are the builder's own (a helper agent
wrote the scenario file), not independent fixtures.

## 1. What was built

| Card | PR | What it adds |
|---|---|---|
| DR0 | docs | Audit and implementation plan (`DREAM_DESIGN_TO_REALITY_AUDIT.md`, `…_IMPLEMENTATION_PLAN.md`) |
| DR1 | #175 | Visualizer layers and change records; the room session keeps them |
| DR2 | #176 | Offline plan model in `apps/web/src/visualizer/reality/`: change list, safety rule table, ft-in/metre sizes and areas, checks, budget tiers and material alternatives, guide safety pass and order, progress, the plan record saved with the session |
| DR3 | #177 | `POST /api/room-ai/plan` (AI test mode): `analyse` (room photo vs design), `inspiration` (colours and materials), `guide` (per-room guide). The server checks the gate, form and answer, removes prices, quantities and wiring text, and turns electrical work into the electrician card. The app client checks every answer again |
| DR4 | #178 | The 7-step planner screen inside the Room Visualizer, the planner consent text, Hindi + English text and phone layout |
| DR5 | this PR | 12 scenario tests, two reader fixes they found, decisions and this report |

How the planner covers the product parts:

| Part | Where | Status |
|---|---|---|
| Design comparison | Step 1 (room now vs approved design) + AI `analyse` | Done; the AI part is test mode only |
| What needs to change | Step 2: Visualizer records, customer ticks, AI suggestions; confirm / keep / not needed / undo | Done |
| Feasibility | Step 3 checks: missing sizes, openings too big, furniture fit, structural, professional, AI notes | Done |
| Step-by-step guide, phases A–D | Step 5, AI writes it; the app's safety pass and order | Done (test mode) |
| DIY / professional | Rule table minimum per kind; AI can only raise it; wiring → electrician card | Done |
| Materials list | Step 6, by task, "quantity not checked" note, no quantities or prices | Done |
| Budget tiers + alternatives | Step 4, relative cost words only | Done |
| Progress checklist | Step 7, saved on the phone | Done |
| Before/after connection | Steps 1 and 7 show room now vs goal; guide tasks link to changes | Done |
| Print / PDF export | — | Not done (owner: "abhi nahi") |
| Progress photos | — | Not done (P1) |

## 2. Tests that passed (actual output)

Local unit and component tests (Vitest, `npx vitest run` on the D109 files):

| File | Passed | Failed |
|---|---|---|
| `server/vercel/room-ai/plan.test.ts` | 44 | 0 |
| `server/vercel/room-ai/status.test.ts` | 9 | 0 |
| `apps/web/src/visualizer/layers.test.ts` | 5 | 0 |
| `apps/web/src/visualizer/room-sessions.test.ts` | 12 | 0 |
| `reality/changes.test.ts` | 16 | 0 |
| `reality/feasibility.test.ts` | 7 | 0 |
| `reality/guide.test.ts` | 16 | 0 |
| `reality/measure.test.ts` | 18 | 0 |
| `reality/model.test.ts` | 8 | 0 |
| `reality/options.test.ts` | 7 | 0 |
| `reality/plan-record.test.ts` | 5 | 0 |
| `reality/progress.test.ts` | 4 | 0 |
| `reality/reality-client.test.ts` | 8 | 0 |
| `reality/reality-planner-ui.test.tsx` | 2 | 0 |
| `reality/scenarios.test.ts` | 71 | 0 |
| **Total** | **232** | **0** |

Whole repository, `pnpm check` (lint + typecheck + all tests) with DR4 and DR5 in the working tree: exit 0,
Vitest `Test Files 162 passed (162)`, `Tests 1534 passed (1534)`. With DR4 only: exit 0, `161 passed (161)` files,
`1461 passed (1461)` tests, plus the Node asset tests (32 passed, 0 failed).

Browser tests (Playwright, Chromium, local):

- `tests/e2e-start/reality-planner.spec.ts`: 3 passed.
  1. Without AI: change list from the Visualizer, room and change sizes, wall area 87 sq ft and floor 120 sq ft,
     checks, budget choice, progress 2 of 7 (29%), and after closing and reopening the plan is still there. No AI
     request was made.
  2. AI journey with faked `/api` answers: analyse → confirm the ceiling → guide. A task for an unknown change was
     dropped, DIY tiles were raised to "Skilled worker recommended", the electrical task became the electrician
     card, and progress showed 0 of 3.
  3. Inspiration photo (scenario 9): a non-picture file was refused, an empty reading showed its message, and a
     clear reading showed 2 colour swatches.
- Whole start-screen suite: 38 passed. Room-photo suite: 10 passed. AI test-mode suite: 5 passed.
- GitHub CI: all 10 checks green on DR1, DR2 and DR3 (Check, Acceptance, three browser shards, start screen, AI
  test mode, Cloud database, Android debug, Vercel preview). DR4 (#178): all 10 green after one re-run of "Android debug", whose first try failed on Maven Central "429 Too Many Requests" before anything was built. DR5 CI results are in its PR.

The 12 scenarios (`scenarios.test.ts`, the real app functions with fake AI answers; expected numbers worked out by
hand in comments):

| # | Scenario | Tests | What is shown |
|---|---|---|---|
| 1 | Only wall paint | 7 | One paint task, wall area minus door and window = 360 sq ft, phases in order, materials only from paint |
| 2 | Only flooring | 6 | Floor 120 sq ft with no height needed, floor-level check, AI "DIY" raised to professional recommended |
| 3 | Only laminate | 5 | Door/wardrobe laminate, front areas 21 and 42 sq ft, carpentry checks, budget tier lets it wait |
| 4 | Flooring + paint | 6 | Floor before paint, an AI dependency wins over the default order, the customer's correction changes the plan |
| 5 | Keeps all furniture | 6 | Kept furniture is never planned, sent as "keep", and a task only for it is dropped |
| 6 | Budget alternative | 5 | Essential work now at the lower level, optional work waits, costs as words only |
| 7 | Premium alternative | 4 | Everything now at the higher level, same design, the customer can still pick cheaper |
| 8 | Incomplete measurements | 6 | Bad lengths refused, each area names what is missing, the guide gets null areas, completing sizes shows areas |
| 9 | Low-quality inspiration | 4 | Garbage gives empty lists, partial readings keep only real values, nothing is added to the plan |
| 10 | AI not sure of a material | 5 | Low-confidence stays unconfirmed with a warning, no guide task until the customer confirms |
| 11 | Professional work | 6 | Ceiling and electrical flagged, electrician card has no steps or materials, the safety pass is idempotent |
| 12 | Impractical element | 7 | Furniture too wide, openings bigger than the wall (area 0), AI note shown as "needs checking" |
| — | Checklist across scenarios | 4 | No quantity, price or amount field anywhere in the guide, plan or payload |

Part 15 verify list:

| Check | Evidence |
|---|---|
| Only relevant tasks | Tasks without a confirmed change (and not general) are dropped: scenarios 1, 5, 10; browser test 2 |
| Sensible order | Phases A→D, dependencies respected, earliest open phase first: scenarios 1, 4, 11 |
| Materials match the design | Materials come only from tasks of confirmed changes: scenario 1; the customer's material choice is used: scenarios 4, 6 |
| Quantities not shown as exact | No quantity field exists (type and runtime checks); server removes amounts; UI shows "quantity not checked" |
| Professional work flagged | Rule-table minimum, electrician card: scenario 11; browser test 2 |
| User corrections respected | Edit kind, keep as it is, not needed: scenarios 4, 5, 10, 12 |
| Guide connected to the design | Each task links to change ids; the guide basis is the confirmed list |
| Mobile workflow understandable | 360 px screenshots of all 7 steps checked by eye; one step at a time with Back/Next. **Not tested by a real user or on a real phone** |

## 3. Tests that failed

No test fails now. Problems found during the build, each fixed with a test that now passes:

- Guide order let later-phase work jump ahead when dependencies formed a loop.
- An unknown AI confidence was not checked when merging proposals.
- Ceiling paint was measured as a wall.
- A change edit did not check the state value.
- Server: a price or quantity could join again after markup was removed; wiring words in a title, reason or output
  were not removed; `wiringRemoved` was only set for steps; a missing language was silently defaulted.
- Scenario tests (DR5): a bad inspiration colour could push a good one out of the six places, and `#aabbccdd` was
  cut to `#aabbcc` and accepted; an extra field (for example `quantity`) in an AI guide was kept on the phone.

## 4. Not tested

- **Real OpenAI answers.** Every AI test uses a fake answer. Quality of real comparisons, inspiration readings and
  guides is unknown until the owner sets the server key and tries it in AI test mode.
- **Real phones** (Low and Mid). Only a 360 px desktop browser view was checked.
- Hindi screens were checked by one component test and message keys only; no Hindi speaker has read them.
- A real customer using the planner from start to finish.
- Very large plans (close to the 20-change limit) on a slow phone.

## 5. Remaining limitations

- AI works only in AI test mode with the access code and the server's OpenAI key; there is no per-user AI limit yet
  (owner: later).
- Areas are a guide, not a buying list: no quantities, no prices, no shop links.
- No print/PDF/share of the plan; no progress photos.
- The plan lives only on this phone with the room session (no cloud save for it).
- Wiring is never explained; all electrical work goes to a licensed electrician.
- AI comparison can miss or invent changes; every AI change needs the customer's confirmation.

## 6. MVP readiness

**Ready for owner testing in AI test mode, not ready for release.** The offline part (change list, sizes, areas,
checks, budget, progress, saving) is built and tested in the browser. The AI part is built and checked against fake
answers only. Before calling it finished for customers: try real AI answers with the owner's key, test on the Low and
Mid phones, and have a Hindi reader check the text. Release gates (privacy page, billing, real-phone tests, final
review) stay closed under D36/D63.
