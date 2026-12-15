# Dream design to reality: audit of the existing Room Visualizer (D109)

Date: 2026-12-15. Author: Claude Code (builder). Scope: the **Room Visualizer** only. The owner said: "Yah jo prompt maine diya poora ka poora keval room visualizer section ke liye hai". AI Redesign, Home Planner and Home repair are not touched.

## 1. What exists today (read from the code, not assumed)

| Area | What the code does | Where |
|---|---|---|
| Photo intake | Room photo chosen, decoded on the device, resized to a working size; untyped/WhatsApp files accepted, HEIC explained (D106) | `visualizer/photo-prep.ts`, `RoomPhotoPanel.tsx` |
| Area | Brush, eraser, 4 corners (plane), AI tap-to-select (test mode); undo/redo/clear | `VisualizerView.tsx`, `mask.ts`, `homography.ts` |
| Material | Paint (library swatches + custom colour), tiles/sunmica photo or app finish (tile size, turn, grout), painting/frame with 4 corners | `VisualizerView.tsx`, `surface-engine.ts` |
| Result | Offline preview (`standInSurface`) or AI preview (test mode: `/api/room-ai/edit`, OpenAI image edit inside the mask only); before/after slider; save/share image | `surface-provider.ts`, `test-surface.ts`, `server/vercel/room-ai/edit.ts` |
| Options | Up to 4 kept options with labels; compare two options | `variants.ts` |
| Device saving | Session (photo, mask, plane, kept options) in IndexedDB `gharplan-room-photos`, max 10, Recent list | `room-sessions.ts` |
| Steps UI | Area → Material → Result (D108), sticky Next buttons | `VisualizerView.tsx`, `app.css` |
| AI gate | Private access code + consent per device; allowed origins; per-instance burst limits; secrets only in Vercel | `test-mode.ts`, `server/vercel/room-ai/guard.ts` |
| Details box | Customer's own words for the AI preview (D107) | `VisualizerView.tsx` `DetailsBox` |

## 2. Missing for "Make This Design a Reality"

1. **No record of what changed.** A result is only pixels; the app forgets which surface and which material made it. Kept options store only a JPEG and a label.
2. **One change at a time.** Every preview starts again from the original photo, so a design with "walls + floor" cannot be built. Test scenario 4 (flooring + wall paint) is impossible today.
3. **No area type beyond wall/floor/other**, and it is asked only inside the AI card. Wardrobe, cabinet, ceiling and furniture are unknown.
4. **No inspiration image** anywhere in the Visualizer.
5. **No measurements**, units, area maths or measurement source (estimated / customer / professional).
6. **No renovation knowledge**: no change list, no tasks, no DIY/professional classification, no material or tool list, no dependencies.
7. **No practicality checks** and no budget tiers or material alternatives.
8. **No progress checklist.**
9. **No AI text/vision endpoint.** The server only does image edits (OpenAI) and tap-to-select (fal.ai).

## 3. Design comparison findings

- The **reliable** source of "what changed" is the Visualizer itself: each layer knows its area type, material kind, material name and colour. That is exact and free.
- An **AI comparison** of original vs final (and inspiration) can add things the app cannot know (for example a changed light or furniture in an AI result). It is a guess, so it must arrive as "proposed, confidence X" and the customer confirms or removes it (owner choice: both sources).
- The plan must be built from the **approved design** (a kept option or the current result), never from the inspiration photo alone.

## 4. Renovation planning gaps

- The guide text is written by AI per room (owner choice). Without AI (no code, offline, error) the owner chose: **message only**, no steps; the change list, areas and checklist still work.
- Safety must not depend on the AI: DIY/professional floors, the electrical rule and "only tasks for confirmed changes" are enforced by app code after the AI answers.
- Electrical (owner, D109): plug-in lamps and decor lights are allowed as decor items; any wiring, switch, socket, MCB or fixed light work shows only "call a licensed electrician" with no steps or materials (D1/D101-3 spirit kept).

## 5. Material-list gaps

- No material data exists for quantities. Owner choice: **show area only** (sq ft and sq m from the customer's measurements); every material says "Quantity not yet verified". No brands, prices, product codes or coverage numbers.

## 6. UI/UX weaknesses relevant here

- The Result step has no "what next" action after a customer likes a design.
- The area type question is hidden in the AI card.
- Long text on a phone needs progressive disclosure: one section per screen, cards, expandable task details, a progress bar.

## 7. MVP priorities (P0 for this build)

1. Layered changes with a recorded change per layer, saved with kept options.
2. "This area is" for every change (wall, floor, ceiling, wardrobe, kitchen cabinet, door, furniture, other).
3. "Make This Design a Reality" button on the Result step.
4. Design summary with original, inspiration (upload) and approved design.
5. Change list: from the Visualizer (certain) + AI comparison (proposed) + customer additions; edit, remove, keep-as-is.
6. Measurements in feet-inch (metre option) with source; area only.
7. Practicality warnings (rule-based + AI notes marked "needs checking").
8. Budget-friendly / Balanced / Premium as variations of the same design (relative cost words only) and basic material alternatives.
9. AI step-by-step guide (test mode), app-enforced safety rules, ordered by phase and dependency.
10. Materials and tools checklist from the guide, area only.
11. Progress checklist with a progress bar, saved on this device with the room session.

Not now (owner): new daily AI limit, print/PDF, cloud, accounts, payment, P2 items.
