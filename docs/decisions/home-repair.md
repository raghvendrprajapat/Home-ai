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

### D101-7 (owner, 2026-12-15): HR03 and HR05 are not built for now
- **Decision:** the owner said "HR03 and 5 nahi banayenge" and that authentication, database, storage and verification come later.
- **HR05 (masking):** finished and tested, but the PR (#166) was closed without merge. The code stays in commit 6c62d77 for later.
- **HR03 (safety engine):** not started.
- **What this blocks:** HR04 (needs HR03), HR06 (needs HR04 and HR05), HR08 (needs HR05), and through HR06 everything from HR09 to HR19. Only HR01, HR02 and HR07 are merged.
- **Builder rule:** no card behind a deferred card is started, and no card is rewritten to skip a deferred one, until the owner changes this record. The plan's safety and privacy rules (R5 masking, R8 safety) are not dropped: they simply have no card building them now.
- **Standing:** accounts, database, storage and verification stay out of the Home repair check (consistent with D36 and D63 gates). The section keeps working only on the device.
- **Risk to remember:** an AI check that sends free text without masking (HR05) or without the safety rules (HR03) would break D101 rules S01–S10 and R5. It must not be built that way without a new owner decision.
