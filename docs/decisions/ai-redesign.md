# AI Redesign: choices, photo rules, comparison, device projects and editing (D95–D100)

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

## D97: designs kept on this device (MASTER §3.3 Run again, §3.4 versions, §3.5 projects)

The owner said accounts, database and storage come later, so projects live only in this browser or app, in their own
IndexedDB database `gharplan-redesign` (`apps/web/src/redesign/design-projects.ts`), separate from drawings and Room
photo sessions. Nothing is uploaded except the AI call itself.

| MASTER rule | D97 on the device |
|---|---|
| Project created on the first upload, named "<type> · <date>" | created just before the first paid call (the type is known then); a photo that never gets a design is not kept |
| Rename 1–80, duplicate (copy-on-write), favourite | same; images are immutable records shared by id, so Duplicate copies only the small records |
| Delete with in-page confirmation and a 10 s Undo; purge ≤ 30 days | same confirmation and Undo; removed for good after 10 s, or when the list is next shown, or when a new design is started |
| Dashboard: search, sort recent/name, filter by mode, cards, empty state with a 3-step guide | same; "balance, plan and running jobs" wait for accounts and credits |
| Free ≤ 10 projects, ≤ 500 versions per project | same numbers, checked **before** any paid call |
| Version tree; open any version; branch; delete re-parents | same; the photo is the root and cannot be deleted |
| Run again: same parameters, sibling version | same; OpenAI gives a new picture each call, but we cannot set a seed, so "never byte-identical" is likely, not guaranteed |
| Variants Free 1, Starter ≤ 2, Pro ≤ 4 | a 1–4 choice; each picture is a separate paid call, one after the other; plans are not decided yet |
| Partial success charges only successes | pictures already made are kept and the page says "2 of 3 pictures were made and kept" |

Where the browser cannot keep data (no IndexedDB, some private modes) the page works from memory and says designs will
be lost on leaving. A picture is stored at the photo's frame size label (it is always shown stretched over the photo,
as in D95) with a thumbnail of at most 240 px. Risk: if the device storage is full after a paid call, that picture
cannot be saved; the page shows the "no space left" message.

## D98: editing a version (MASTER §3.4 editing tools)

**Edit this version** opens the tools under the result. Each edit is ONE paid OpenAI call to the same
`/api/room-ai/design` endpoint with an `action` field (no new server function), and the answer is saved as a child of
the edited version (`action: 'edit'`, with the request and the mark kept so **Run again** repeats it exactly).

| Tool | Mark | What is sent besides the picture |
|---|---|---|
| Replace, Add | needed | one of 16 items or "Something else" (3–200 letters), optional material (8) and colour |
| Remove | needed, 0.2 %–60 % of the picture | nothing |
| Recolour | needed | a colour or one of 4 finishes, and "keep the light and shadows" |
| Declutter | none | light tidy / full clear-out |
| Furnish | none | minimal / standard / full, and the edited version's preset style |
| Lighting | none | daylight / golden hour / warm evening / cool night |
| Refine | optional | 3–300 letters of the user's own words |

Marking: Brush, Box and Erase over the picture (one finger draws; a second finger drops the stroke so pinch-zoom never
paints), brush size 5–200 px, Undo step, Clear, Invert, and the marked share in %. The mark is one byte per photo
pixel (the Room photo `MaskHistory`), at least 0.2 % of the picture. With a mark the room goes as PNG and the mark as a
same-size alpha PNG (transparent = edit), as OpenAI requires; without one the room goes as JPEG. The server checks
every field per tool (unknown or extra fields are refused), validates the PNG mask (8-bit RGBA, CRC-checked, same
size) and measures its share again.

**Only the marked area changes:** with a mark, the app keeps the edited version's own pixels outside the mark and the
AI answer inside it (`compositeInMask`), so nothing outside can drift even if the model changes it. Without a mark
(Declutter, Furnish, Lighting, Refine without a mark) the whole picture is the AI answer; the fixed prompts ask it to
keep walls, windows, doors and the camera, but that is a request to the model, not a guarantee.

On a failure the mark stays, so the user can tap Apply again; after a success it is cleared for the next edit.

**MASTER items not built in D98, with reasons:**
- *Automatic wall/object detection for marking*: not in D98 (marking by hand). **Corrected and added in D99** below:
  the D98 note wrongly said fal.ai was not used; D92 already uses fal.ai for SAM 2 tap-to-select in Room photo.
- *Colour accuracy ΔE ≤ 10 for Recolour*: the colour is sent as a hex value in the prompt; the model is not
  guaranteed to hit it, and we do not measure it. Said honestly here, not claimed.
- *Material library P2 (photos of real materials)*: later; only the 8 material words are sent.

## D99: Tap (AI) with Meta SAM 2 through fal.ai (owner, 2026-12-07)

The owner chose Meta's SAM 2 through a fal.ai key for finding walls. The marking bar of every tool that uses a mark
gets **Tap to select (AI)** (only in AI test mode): one tap on a wall, floor or object sends the **shown version's
picture** (JPEG, photo size) and the tapped point to the existing D92 endpoint `/api/room-ai/segment`, which runs
`fal-ai/sam2/image` with the Vercel setting `FAL_KEY`. The returned surface is added to the mark as one step (Undo
step removes it; Brush/Erase can correct it). A drag of 10 screen pixels or more is not a tap. "Nothing found",
"not set up" and the other provider problems are said in words; a wrong code asks for it again. The consent text now
also names fal.ai and SAM 2.

Honest limits: SAM 2 finds the **surface under the finger**, not "all walls" by itself; two walls need two taps. Each
tap is one fal.ai call; its price is not verified (D86 used an estimate of US$0.01). No live fal call was made by
Claude; the browser tests use a stand-in answer.

## D100: drop, turn and crop the photo (MASTER §3.2; owner "Continue", 2026-12-07, Batch 4)

- **Drop:** on a computer a photo can be dropped on step 1; it goes through exactly the same checks as a chosen one
  (type, 25 MB, short side ≥ 512 px, ≤ 3 : 1). The hint shows only with a mouse.
- **Turn left / right and Crop**, before the first design only (every version is tied to the photo afterwards). The
  crop is a dragged rectangle on the photo; "Use this part" is enabled only while the part still follows the photo
  rules (short side ≥ 512 px of the working photo, ≤ 3 : 1). Turning and cropping change the working pixels on the
  device (`PhotoTools.tsx`); nothing is uploaded.
- Limits, said plainly: the working photo is at most 1536 × 1024, so a small photo (for example 768 × 512) cannot be
  cropped at all; the camera is the phone's own picker (no in-app camera).
- **Encoding fix (found by the D100 browser test):** after a turn, Chrome's `canvas.toBlob` (and
  `OffscreenCanvas.convertToBlob`) waited 1.0 s or 5.0 s before encoding: it is scheduled for an idle moment with a
  fallback. Measured: 5 of 8 runs over the test's 5 s limit; the same encode with `toDataURL` took about 16 ms. The
  shared `toBlob` in `visualizer/result-export.ts` now encodes synchronously and builds the Blob from the data URL, so
  every photo encode (Room photo, AI test mode, AI Redesign) starts at once. After the fix: D100 6/6 and the D92 tap
  test 4/4 on repeat. Not checked on a real phone; there the synchronous encode holds the screen while it runs (its length
  on a budget phone is not measured yet).

## D102: 👍/👎 on a design (MASTER §3.11 result feedback; owner "Batch 4 continue karo", 2026-12-15)

- Under the result, "Is this design useful?" with **Good** and **Not good**. For "Not good", optional reasons: the
  room layout changed, looks unreal, wrong style, visible mistakes, something else (the five of MASTER §3.11).
  Tapping the chosen button again removes the answer.
- The answer is stored **with the version** in the device store (`DesignVersion.feedback`, IndexedDB
  `gharplan-redesign`). Older versions without it stay valid. The photo cannot be rated. Duplicate copies it with
  the version. Reasons are kept once each, in a fixed order, and only with "Not good"; a damaged record is refused
  like any other damaged version.
- **Nothing is sent.** There is no server, account or analytics behind it (those are later). It helps the person
  remember which versions worked; it does not teach the AI anything. The screen says this in one line.
- Not built from §3.11: the rating prompt (needs a store listing and counting downloads) and the help centre contact form
  (needs a server). The FAQ and intro cards are separate Batch 4 items.

## D103: first-run intro cards (MASTER §3.11 first run; Batch 4, 2026-12-15)

- The first time a **new design** screen opens in AI Redesign, three short cards appear above step 1: start with one
  photo, pick a style, compare and keep (the third says the AI is paid and the photo is sent only on Make design).
  Every card has **Skip**. The last card's main button is **Choose a photo**, which opens the photo picker (the
  "Upload" first action). No paywall, no account.
- The cards sit in the page, not in a pop-up, so the steps below stay usable; choosing a photo closes them.
- Remembered on this device (`localStorage` key `gharplan.redesign.introSeen.v1`) once skipped, finished or a photo is
  chosen. If storage is blocked, the cards simply show again next time. An opened design never shows them.
- Pictures: the app's own line icons (no copied or stock images).
- **"Try a sample"** is not offered: it needs sample photos, which wait for the owner's own 6 photos.

## D104: questions and answers (MASTER §3.11 help centre, FAQ part; Batch 4, 2026-12-15)

- Eight short questions at the end of the AI Redesign page (list and design screens), each opening on its own
  (native `details`/`summary`, 48 px rows): cost, what is sent and to whom, where designs are kept, why the room
  changed too much, which photos work, how to delete, whether the picture is exact, and where 👍/👎 goes.
- Answers say only what the app does today: paid AI in test mode with the owner's code and no user prices yet;
  OpenAI and fal.ai (SAM 2) as in the consent text; 10 designs on the phone, no account; 25 MB and 512 px photo rules;
  10-second Undo. A test checks these numbers and quoted button names against the real constants and labels, so the
  answers fail the build if the app changes and the FAQ does not.
- Not built: the contact form, reference numbers and reply times (they need a server and e-mail). No licence answer:
  the owner has not decided personal vs commercial use yet.

## Not built (owner: later)

Accounts, cloud storage and database, credits and prices, payment, admin, emails, monthly AI cost cap, sample photos,
real-phone tests.
