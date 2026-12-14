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
