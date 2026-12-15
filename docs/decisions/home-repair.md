# Home repair check (D101): decision record

This file is the running record for the Home repair check section. Each card adds a short dated entry for every routine decision it made, and for every provider fact it verified, with the URL and the fetch date.

The plan is in [`../plan/home-repair/`](../plan/home-repair/README.md).

## D101 (owner, 2026-12-14)

The owner attached their own clean-room requirement spec for a photo-based home-repair diagnosis product and asked for a plan detailed enough for Claude Sonnet to build it with Opus-level care. That spec has 56 features and a contractor marketplace, and targets US/Canada. Opus first planned it as a separate product. The owner corrected this: "वो अलग रेपो में नहीं, वो भी घर प्लान में एक फीचर की तरह होगा".

The owner then answered four questions:

| Question | Answer | Recorded as |
|---|---|---|
| Market | India (Hindi + English, rupees) | D101-2 |
| Electrical | Safety warning only; no electrical diagnosis, steps or costs (D1 stays) | D101-3 |
| Contractor part | Not now; homeowner part only, kept on the device | D101-4 |
| AI provider | OpenAI, using the existing Vercel key | D101-5 |

**Why the spec itself is not in the repository:**
- It contains sections on competitor research.
- Its own clean-room rules keep that material away from builders.
- The plan's `02-requirements.md` restates, in our own words and adapted to India, only the parts built now.

**Builder arrangement:** Claude Sonnet sessions build card by card, and Claude Opus reviews the HIGH cards and the milestones. Only one builder works at a time (AGENTS.md D52/D85 rule). Sonnet starts only after the owner says so, and not while another Claude session is building GharPlan.

## Card entries

### HR01 (2026-12-14)
- `Section` gains `'repair'`; the start screen gets a fourth card placed between AI Redesign and Home Planner (icon `materials`, an existing one; no icon library added).
- `RepairPage` is imported eagerly in `HomeRoot`, exactly like `RedesignPage` and `RoomVisualizerPage` (the card said "lazy-load if the others do"; they do not).
- The page reuses the existing `room-steps` list style and the `roomStepsLabel` key ("Steps" / "चरण"); only the new keys were added.
- No existing test needed a change: nothing asserted three cards.
- The Hindi texts are first drafts; the owner's Hindi check is O-R8.

### HR02 (2026-12-14)
- App list `apps/web/src/repair/trades.ts` (plain data, labels en + hi, group, referral-only flag) and server list `server/vercel/repair/trades.ts` (ids as `as const` tuples, `normalizeTrade`). `trades.test.ts` checks both lists are identical, as for the AI Redesign catalogue.
- Exactly the 21 trades of R2 and 14 problem kinds of R3; nothing added. Referral-only: `electrician` and `lpg_emergency` (D101-3).
- Hindi labels are first drafts (owner check O-R8).

### HR07 (2026-12-15), built before HR03–HR06 at the owner's request ("HR03 abhi rahne do")
- HR07 depends only on HR01, so it was built while the HIGH cards HR03–HR06 are still open. HR09 onwards still wait for HR06.
- `apps/web/src/repair/photos.ts` holds the pure rules; `photo-pipeline.ts` is the browser part; `PhotosStep.tsx` is the screen. `RepairPage` keeps the prepared photos in memory only and frees them when the page closes. Nothing is stored or sent yet.
- **Reuse:** the Room photo decoder (`decodeUpright` in `visualizer/photo-prep.ts`, now exported; its behaviour is unchanged) and the synchronous encoder `toBlob` from D100. The Room photo's own working size (1536 × 1024) is **not** reused; this feature draws at a long edge of at most 1568.
- **Size limit (our choice):** if quality 0.6 is still over 900 KB, the long edge shrinks (×0.85, ×0.72, ×0.61) and the quality steps run again; if nothing fits, the photo gets the "too large" message. R4 only describes the quality steps; the extra shrink keeps the request body small (3 photos × 900 KB).
- **Hint thresholds (our choice, not tuned on real photos):** "blurry" = variance of the 4-neighbour Laplacian below 50 on a grey copy with a long edge of at most 256 px; "dark" = mean brightness (Rec. 601 weights) below 50 of 255. A plain wall can be called blurry: the hint never blocks.
- **File types:** JPEG, PNG, WebP, and HEIC/HEIF; a HEIC the browser cannot open gets "This photo could not be opened. Choose a JPEG photo." Other types get "Choose a JPEG, PNG or WebP photo."
- **EXIF:** drawing through a canvas drops it. As a second guard, the prepared bytes are scanned for an APP1 "Exif" segment and a photo that has one is refused. The browser test builds a JPEG with an EXIF/GPS segment, checks that the fixture really has it, and checks that the prepared photo has none (independent scanner in the test, not the app's function).
- The duplicate hint is computed when drawing the list (equal SHA-256 of the original bytes), so it disappears when one of the two photos is removed.
- Hindi texts are first drafts (owner check O-R8).

### HR05 (2026-12-15), HIGH: privacy masking, built before HR03/HR04 (it depends only on HR01)
- `apps/web/src/repair/masking.ts` and `server/vercel/repair/masking.ts` are the same file. `masking.test.ts` compares them byte for byte and runs both on the shared table `server/vercel/repair/masking-cases.ts` (62 must-mask and 68 must-not cases). The server test imports the app file by relative path, exactly like `trades.test.ts`; the boundaries test allows it.
- `maskPersonal(text) → {text, hits: {phone, email, id, failed}}`. On any internal error or a non-text input the text is dropped (`''`, `failed: true`): fail closed.
- **Order:** e-mail, mobile, landline, 12-digit ID. Mobile and landline both become `[phone]`.
- **Mobile:** optional `+91` / `91` / `0` (brackets allowed), then 10 digits starting 6–9 with at most one space or hyphen between digits. Our addition: when the digits are split into groups, every group must have at least 2 digits (a lone leading `0` is fine). This keeps lists such as "7 5 3 1 0 0 0 0 0 0" and pipe-size lists unmasked.
- **Landline:** `0` + a 2–4 digit STD code written without a gap, then 6–8 digits with optional single spaces or hyphens. A date such as `01-03-2024 10:30` is not a landline because the STD code must be digits in a row.
- **ID-like:** `dddd dddd dddd`, `dddd-dddd-dddd` or 12 digits in a row. A 12-digit run that is also a valid `91` + mobile is masked as `[phone]` (mobile is tested first); both hide the digits.
- Digits must not touch other digits (a 9-digit or 11-digit run is left alone; 13+ digits too). Letters next to a number do not stop masking, so "abc9876543210xyz" is masked.
- **Our addition:** Devanagari digits ०–९ count as digits when matching, so "९८७६५४३२१०" is hidden. The matching runs on an ASCII-digit copy, and the replacement is cut into the original text, so other Devanagari numbers such as "२ BHK" stay as written.
- **Not covered (known limits):** numbers spelled in words ("nine eight seven…"), numbers with other separators such as dots or slashes, and 10-digit numbers with a single digit in the group pattern. The server masks again anyway (HR06).
- Test checks: all 62 must-mask cases exact (recall 100%), 0 changes in 68 must-not cases, properties (no maximal 10-digit run starting 6–9 survives, never throws, text without digits or `@` is unchanged, masking twice equals masking once). A deliberate bug in the mobile or ID rule makes these tests fail (checked by hand).
