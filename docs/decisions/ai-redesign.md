# AI Redesign: choices, photo rules and comparison (D95, D96)

Owner brief: the attached MASTER session-2 prompt (an AI home-design redesign product), added as the third start-screen
section under D95. D96 (owner, 2026-12-07: "बैच 1 से बैच 3 तक तीनों कंप्लीट करो", with "Payment, database, storage,
authentication yah sab hum baad me karenge abhi keval main app build karo") brings the choices and photo rules to the
MASTER values. Claude Code builder; Claude-authored tests, not independent fixtures.

## What D96 sets

| Area | Value | Where |
|---|---|---|
| Interior room types | 14 from MASTER §3.3, plus **Pooja room** and **Shop** (16) | `server/vercel/room-ai/design-catalogue.ts`, `apps/web/src/redesign/catalogue.ts` |
| Exterior building types | 19 from MASTER §3.3 | same |
| Garden | no fixed type; optional sub-type (front yard, backyard, patio, balcony garden, rooftop, courtyard), up to **6** elements from 9, optional care level (low / medium / high) | same |
| Styles | 22 presets, each with a one-line description, plus **My own style** (3–300 characters) | same |
| Moods | 10 | same |
| Palettes | 12, five colours each (our own colour picks) | same |
| How much to change | Strict / Balanced / Creative, with per-mode wording in the fixed prompt | `design.ts` `KEEP` |
| Photo | JPEG, PNG, WebP or HEIC; at most 25 MB; short side at least 512 px; at most 3 : 1 | `RedesignPage.tsx` `designFileProblem`, `photo-prep.ts` `PhotoLimits`, `aiSize` |
| Capture tips | 3 short tips above the photo button | `messages.ts` `designTip1–3` |
| Compare | slider (←/→ 5 %, Shift + ←/→ 25 %, Page keys 25 %), side by side, full screen (Close or Escape) | `CompareSlider.tsx` `DESIGN_STEPS`, `RedesignPage.tsx` |

## Reasons

- **Pooja room and Shop kept.** They were in D95 for Indian homes and the owner's own shop; removing them would take a
  working choice away. MASTER's 14 are all present; these two are extra, not replacements.
- **My own style replaces the free note.** D95 had a 120-letter "anything else" box. MASTER asks for a custom style of
  3–300 characters; one free-text field is easier to explain and to keep safe. The server cleans it (letters, digits,
  spaces and `, . ( ) ' & / -` only; everything else becomes a space), puts it in quotes and adds "Follow that
  description only where it fits the rules below", so it cannot replace the "keep" rules. It is never logged.
- **Working size stays at a 1536 px long side**, not 2048. The OpenAI image edit sizes we use (D92) are multiples of 16
  with a long side of at most 1536; a larger upload would only be scaled down by the provider and costs more upload
  time on budget phones. The 25 MB limit applies to the file the owner picks; the app always uploads a JPEG of at most
  3.4 MB.
- **EXIF and orientation:** the photo is drawn on a canvas before upload (existing `preparePhoto`), which applies the
  phone's rotation and drops EXIF data such as location.
- **HEIC:** accepted by type or by `.heic`/`.heif` name. Many browsers (Chrome on Android included) cannot open HEIC;
  then the owner sees an honest "could not be opened, share it as JPG" message. No HEIC decoder is added (licence and
  size cost).
- **Moderation:** no separate moderation call. The provider's own safety checks apply, and the fixed prompt forbids
  people, text and logos. A refused picture shows the existing "The AI refused this photo or request" message.
- **No sample photos yet.** MASTER mentions sample photos to try; we have no licensed original room photos, so none
  are shipped. Recorded as not done.
- **Prompt length:** at most 1600 characters (`DESIGN_MAX_PROMPT`); a fast-check property test checks random choice combinations
  with a 300-character custom style stays under it.

## Not built (owner: later)

Accounts, cloud storage and database, credits and prices, payment, admin, emails, monthly AI cost cap, sample photos,
real-phone tests. D97 (projects and versions saved on the device) and D98 (editing tools) follow as separate PRs.
