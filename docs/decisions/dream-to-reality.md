# Dream design to reality (D109): decisions

Plan: `docs/DREAM_DESIGN_TO_REALITY_IMPLEMENTATION_PLAN.md` (owner decisions D109-1 … D109-10). Audit: `docs/DREAM_DESIGN_TO_REALITY_AUDIT.md`.

## DR1: layered designs and change records (2026-12-15, Claude Code builder)

- A design can hold up to **6 changes** on top of each other. "Add another change on top" makes the current result
  the image the next change is made on (`base`), remembers the change and empties the area. "Start again from the
  original photo" drops them. Before/after always compares with the original photo.
- Each change is recorded as `LayerChange` (`visualizer/layers.ts`): area type (8 targets), material kind, the app's
  material id (or `custom` / `upload`), paint colour, short English label, and whether AI made it. This is the exact
  source of "what changed" for the planner (D109-2); no pixel guessing.
- "This area is" now sits at the top of the Material step for every preview (it was inside the AI cards only), with
  ceiling, wardrobe, kitchen cabinets, door and furniture added. The AI preview still receives wall / floor / other.
- Kept options store their changes in the device session (`SavedOption.changes`, optional, validated). Sessions saved
  before D109 still open; their options simply have no change record.
- Why six: each step keeps one full-size image in memory on budget phones; six covers walls, floor, ceiling and
  furniture finishes of one room.

## OpenAI facts for the planner endpoints (verified 2026-12-15)

Fetched from the official docs on 2026-12-15:
- https://developers.openai.com/api/docs/guides/structured-outputs: `POST https://api.openai.com/v1/responses`;
  Structured Outputs via `text.format = {type:"json_schema", name, schema, strict:true}`; strict schemas need
  `additionalProperties:false` and every field in `required`; root must be an object.
- https://developers.openai.com/api/docs/guides/images-vision: image input as
  `{type:"input_image", image_url:"data:image/jpeg;base64,…", detail}` inside a user message's `content`, next to
  `{type:"input_text", text}`; JPEG/PNG/WEBP accepted.
- https://developers.openai.com/api/reference/resources/responses/methods/create: output text in
  `output[].content[]` items of type `output_text` (`text`); a refusal is a content item of type `refusal`.
- https://developers.openai.com/api/docs/models: `gpt-6.2-sol` is the listed balanced model ($2 / $10 per million
  input / output tokens on that page); all latest models take text and image input.
- Chosen model: **`gpt-6.2-sol`**, fixed on the server (like `EDIT_MODEL`), with `store:false`.

## DR3 server and client decisions (2026-12-15)

- **One endpoint, three steps.** `POST /api/room-ai/plan` with `step` = `analyse` | `inspiration` | `guide`
  (the plan document named two endpoints). One file means one `vercel.json` entry, one gate and one burst window;
  the steps share every check. Inspiration reading is its own step so the inspiration photo is sent only when the
  customer taps "Read colours with AI".
- **Burst window `plan`: 10 per minute per instance.** Text answers cost less than an image, so a few more than the
  image window (6) are allowed. Like the other windows it only slows a burst; the owner's OpenAI budget is the real
  limit (D109-10: no new limit now).
- **Schema words kept to the basics.** The strict JSON schemas use only `type`, `properties`, `required`,
  `additionalProperties`, `enum`, `items` and `anyOf` (for a nullable `general`). Lengths and counts are not put in the
  schema (whether every length/count keyword is accepted in strict mode was not verified); the server cuts and drops
  instead, and the app checks again.
- **Wiring (D109-4).** An `electrical` change always becomes the electrician card: no AI words, materials, tools,
  steps or checklist are kept, help = professional required. In every other task a step, tool, prep item, checklist
  item, caution or material that mentions wiring (English and Hindi words) is removed, a title or other text field
  that mentions it is emptied, and `wiringRemoved` makes the app show the electrician note. "Switch" and "socket"
  alone are not treated as wiring words: "cover the switch plates with tape" is a normal painting step. A wire brush,
  wire wool or wire mesh is a painting/plastering tool and stays.
- **No prices, no quantities.** Money amounts (₹, Rs, INR, rupees, Hindi) are cut from all AI text; amounts with a
  buying unit (litres, kg, bags, boxes, sq ft…, Hindi units) are cut from material names and purposes. Text is cleaned
  before and after cutting so markup characters cannot split a price and join it again (found by the test helper).
- **The app checks again.** `reality-client.ts` keeps only known kinds, targets, confidences and note kinds, and a guide
  must pass `isGuide`; the screen then runs `enforce` (help floor, electrician card, only confirmed changes, order).

## DR4 and DR5 decisions (2026-12-15)

- **Opening the planner keeps the design.** A plan needs a saved design, so when nothing is kept yet the result on
  screen is kept as an option when the planner opens (only once per result).
- **Kept items go to the guide as "keep".** Changes the customer marked "keep as it is" are sent to the guide step
  as a `keep` list, and the prompt tells the AI not to write any task that replaces, repaints or changes them
  (Part 11). The app also drops any task linked only to a kept item.
- **No AI → only a message.** Without the test-mode access, the AI buttons show "AI needed"; the change list, sizes,
  areas, checks, budget choice and progress keep working (D109-9).
- **AI confidence outside high/medium/low is dropped by the reader, not shown as low.** The server's strict schema
  allows only those three words, so this cannot normally happen; dropping is the safer choice when it does. Inside
  the change list an unknown confidence still becomes "low" (`mergeProposals`).
- **Inspiration colours** (scenario-test finding): only whole `#rrggbb` values count; a bad entry no longer uses up
  one of the six places, and a longer value such as `#aabbccdd` is refused instead of cut.
- **Guide fields** (scenario-test finding): `readGuide` now keeps only the known guide fields, so an extra
  `quantity` or `price` field from an answer never reaches the phone, even though the server already removes them.
- **The AI journey's browser tests live in the start-screen suite**, which is built with AI test mode on and fakes
  `/api` with `page.route`; the plan named the AI test-mode suite. Both builds turn the same switch on.
