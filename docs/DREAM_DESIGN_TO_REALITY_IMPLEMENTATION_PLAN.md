# Dream design to reality: implementation plan (D109)

Read first: `docs/DREAM_DESIGN_TO_REALITY_AUDIT.md`. Rules: `AGENTS.md`. Builder: Claude Code (Opus, with sub-agents as needed); the owner asked that the work runs to the end without stopping for decisions.

## Owner decisions (2026-12-15, D109)

| # | Decision |
|---|---|
| D109-1 | Only the **Room Visualizer** section. No other section changes. |
| D109-2 | "What changed" comes from **both** the Visualizer's own records (certain) and an **AI comparison** of original vs approved design (proposed; the customer confirms). |
| D109-3 | **Inspiration photo**: the customer can upload one; AI reads its colours and materials (test mode, paid). |
| D109-4 | **Electrical**: plug-in lamps and decor lights may appear as decor; wiring, switches, sockets, fixed lights, MCB/DB work show only "Call a licensed electrician" (no steps, no materials). |
| D109-5 | Measurements in **feet-inch by default, metre option**. |
| D109-6 | Materials show **area only** (sq ft + sq m); every material says "Quantity not yet verified". No counts, litres, brands, prices or product codes. |
| D109-7 | Plan and progress are **saved on this device** with the room session (builder's choice, owner said "best according to you"). No cloud. |
| D109-8 | The step-by-step guide is **written by AI per room**. Without AI the app shows a message and no steps; change list, areas, practicality, options and progress still work. |
| D109-9 | No new daily AI limit now (existing per-instance burst limits stay). No print/PDF now. |
| D109-10 | AI goes only through the existing **AI test mode** gate (owner's private code, allowed origins). Tests never call OpenAI. |

## Architecture

```
apps/web/src/visualizer/
  VisualizerView.tsx        + layers: "Add another change", area type select, change record per layer, button
  room-sessions.ts          + optional SavedOption.changes, optional RoomSession.plan (validated)
  reality/
    model.ts                change kinds, targets, rule table (DIY floor, needs measure, structural, phase)
    changes.ts              changes from layers; edit/remove/retain/add; AI proposals merge
    measure.ts              feet-inch ⇄ mm, metre, area (sq ft / sq m), sources
    feasibility.ts          rule-based warnings
    options.ts              budget tiers and material alternatives (relative words only)
    guide.ts                guide types, client-side safety pass, phase + dependency order
    progress.ts             checklist from guide or from changes; progress %
    plan-record.ts          the saved plan (versioned) + validation
    reality-client.ts       /api/room-ai/plan-analyse and /plan-guide calls (code header, timeouts)
    RealityPlanner.tsx      the 7-section screen
server/vercel/room-ai/
  plan-schema.ts            fixed enums and JSON schemas sent to OpenAI; answer validation
  plan.ts                   analyse + guide handlers; prompts fixed on the server; safety post-filter
api/room-ai/plan-analyse.ts, api/room-ai/plan-guide.ts
```

All data stays integer millimetres for lengths (AGENTS §4.2); areas are derived floats.

### Change model

- `ChangeKind`: `paint`, `wallpaper`, `wall-tiles`, `floor-tiles`, `marble-look`, `wood-flooring`, `laminate`, `wardrobe-finish`, `cabinet-finish`, `furniture`, `ceiling`, `lighting-decor`, `electrical`, `decor`, `other`.
- `Target`: `wall`, `floor`, `ceiling`, `wardrobe`, `cabinet`, `door`, `furniture`, `other`.
- `Change`: `{id, kind, target, existing, desired, source:'visualizer'|'ai'|'customer', confidence:'certain'|'high'|'medium'|'low', state:'proposed'|'confirmed'|'retained'|'removed', priority:'essential'|'optional'|'cosmetic', note}`. Visualizer changes are `certain` + `confirmed`; AI changes start `proposed` and need the customer's yes. `retained` = "keep as it is" (never planned).
- Rule table per kind: minimum help (`diy` < `pro-recommended` < `pro-required`), reason key, measurement needed (`wall-area`, `floor-area`, `ceiling-area`, `front-area`, `item-size`, none), `structural` flag, phase (A–D), default priority.
  - `paint`, `wallpaper`, `decor`, `lighting-decor`: DIY.
  - `laminate`, `wardrobe-finish`, `cabinet-finish`, `furniture`: professional recommended (carpentry).
  - `wall-tiles`, `floor-tiles`, `marble-look`, `wood-flooring`: professional recommended.
  - `ceiling`: professional required + structural/technical approval note.
  - `electrical`: professional required, electrician card only.
  - `other`: professional recommended until the customer says more.

### Layering in the Visualizer

- A `base` image (starts as the photo). "Add another change" makes the current result the new base, records the change, clears the area and returns to step 1. Before/after always compares the original photo with the latest result.
- "This area is" select (8 targets) sits in the Material step for every preview, and the AI preview maps it to wall/floor/other.
- A kept option stores its `changes` (list of layer records). Older sessions without them still open.

### AI endpoints (test mode)

- OpenAI Responses API with Structured Outputs (JSON schema, strict), images as base64 data URLs. Model and API facts verified from the official docs (URL + date in `docs/decisions/dream-to-reality.md`). `store: false`.
- `plan-analyse`: original JPEG, approved JPEG, optional inspiration JPEG, the known changes (kinds/targets only). Returns proposed changes (enums + short cleaned words + confidence), inspiration colours (hex) and materials (enum), practicality notes (enum + short words). Server validates against the enums; anything else is dropped.
- `plan-guide`: JSON only (no images): confirmed changes, retained items, areas, tier, language. Returns tasks with the 12 fields of the spec. Server post-filter (also unit-tested on the client copy):
  1. a task must map to a confirmed change id or be one of the fixed general tasks (measure, finalise, protect, prepare site, clean, inspect);
  2. help level raised to the rule-table minimum;
  3. electrical words (wire, wiring, switch, socket, MCB, DB, conduit, earthing…, Hindi too) in a non-electrical task → the task becomes the fixed electrician card; `electrical` changes are always that card;
  4. numbers with units in material names stay only as sizes the customer chose; no quantity field exists;
  5. order: phase A→D, then dependencies (cycles broken by phase order);
  6. limits on counts and text length.
- Both go through `gate()` with a new `plan` burst window. Logs carry codes and timings only.

### Screens (RealityPlanner, inside the Visualizer dialog)

Opened by **Make This Design a Reality** on the Result step (needs a result or a kept option). Seven sections, one per screen, with a step header "2 of 7", Back/Next and a progress bar:

1. **Your design**: original vs approved (choose which kept option), inspiration upload, "Find changes with AI" (test mode).
2. **What needs to change?**: cards Existing → Desired → Action, badges (essential/optional/cosmetic, professional, needs measurements, structural), confirm/remove/keep-as-is, add a change.
3. **Practicality**: room size + per-change sizes in feet-inch/metre, source per measurement, warnings.
4. **Options**: Budget-friendly / Balanced / Premium (relative cost words), alternatives per change.
5. **Step-by-step guide**: "Make my guide with AI" (test mode); phase groups, expandable task cards; electrician card; disclaimer.
6. **Materials and tools**: grouped by task, area shown, "Quantity not yet verified".
7. **Progress**: checklist with a progress bar; ticks saved on the device.

## Work order (one PR each, merge on green CI)

| Card | Scope | Tests |
|---|---|---|
| DR1 | Layers + area type + change records + session fields | unit (layers, session validation), e2e (two changes, reopened session keeps changes) |
| DR2 | `reality/` core: model, changes, measure, feasibility, options, guide safety + order, progress, plan record | unit + fast-check (ft-in round trip, area maths, order is a topological order, safety pass) |
| DR3 | Server endpoints + client | unit with fake fetch: gate, form checks, exact OpenAI body, answer validation, post-filter, logs never hold photos or text |
| DR4 | RealityPlanner UI + inspiration upload + consent | unit UI + e2e (offline flow on start screen; AI flow in AI test-mode suite with faked /api answers) |
| DR5 | The 12 scenarios + test report + decisions | scenario tests; `docs/DREAM_DESIGN_TO_REALITY_TEST_REPORT.md` |

## Definition of done

`pnpm check`, start-screen, default and AI test-mode browser suites green locally and in CI; no acceptance test touched; decisions recorded; the test report states what was tested and what was not (real phones, real OpenAI answers).
