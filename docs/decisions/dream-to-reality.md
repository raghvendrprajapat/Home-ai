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
