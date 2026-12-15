# Home repair check: status

**Update rule:** every card updates this file in its own PR. Status values:
- `NOT_STARTED`
- `IN_PROGRESS`
- `READY_FOR_REVIEW` (HIGH cards)
- `MERGED`
- `BLOCKED: <owner input or reason>`

Benchmarks stay `UNVERIFIED` or `BLOCKED` until a recorded run exists.

**Owner decision (2026-12-15, D101-7):** HR03 (safety engine) and HR05 (masking) are **not built for now**, and accounts, database, storage and verification come later. `DEFERRED` means the owner chose to wait. Cards that depend on a deferred card are `BLOCKED` and nobody starts them. HR09–HR19 depend on HR06 and stay `NOT_STARTED` behind the same chain. HR05's finished code is kept in closed PR #166 (commit 6c62d77), not merged.

## Cards

| Card | Title | Risk | Depends | Status | PR | Tests added (unit / e2e) | Notes |
|---|---|---|---|---|---|---|---|
| HR01 | Fourth start-screen section | LOW | – | MERGED | #163 | 2 unit / 3 e2e | Eager import like the other sections; no existing test changed |
| HR02 | Trades and problem kinds | LOW | HR01 | MERGED | #164 | 10 unit / 0 e2e | Hindi labels are drafts (O-R8) |
| HR03 | Safety engine + device pre-check | HIGH | HR02 | DEFERRED (owner, D101-7) | | | |
| HR04 | Schema, validator, post-processing | HIGH | HR03 | BLOCKED: HR03 deferred | | | |
| HR05 | Masking | HIGH | HR01 | NOT_STARTED | | | |
| HR06 | `/api/repair/diagnose` (OpenAI) | HIGH | HR04, HR05 | BLOCKED: HR03, HR05 deferred | | | Gate G-R1 |
| HR07 | Photos step | MEDIUM | HR01 | MERGED | #165 | 34 unit (24 rules + 10 screen) / 7 e2e | Built before HR03–HR06 at the owner's request; sends nothing |
| HR08 | Details step | LOW | HR05, HR07 | BLOCKED: HR05 deferred | | | |
| HR09 | Run flow, consent, progress, errors | MEDIUM | HR06, HR08 | NOT_STARTED | | | |
| HR10 | My checks + draft | MEDIUM | HR09 | NOT_STARTED | | | |
| HR11 | Report screen | MEDIUM | HR10 | NOT_STARTED | | | |
| HR12 | Cost engine + card | MEDIUM | HR11 | NOT_STARTED | | | Rates: O-R3 |
| HR13 | Guidance library | MEDIUM | HR11 | NOT_STARTED | | | Review: O-R4 |
| HR14 | Feedback | LOW | HR10 | NOT_STARTED | | | |
| HR15 | Season note | LOW | HR11 | NOT_STARTED | | | Months: O-R7 |
| HR16 | Help | LOW | HR11 | NOT_STARTED | | | |
| HR17 | Evaluation harness | MEDIUM | HR06 | NOT_STARTED | | | Data: O-R2 |
| HR18 | Demo checks | LOW | HR11 | NOT_STARTED | | | Photos: O-R5 |
| HR19 | Hardening + owner docs | MEDIUM | HR12–HR17 | NOT_STARTED | | | Then P5 audit |

## Requirements

| Req | Cards | Status | Benchmark |
|---|---|---|---|
| R1 Entry | HR01 | IMPLEMENTED (shell; Home/Back/Hindi tested) | – |
| R2 Trades | HR02 | IMPLEMENTED | – |
| R3 Problem kinds | HR02 | IMPLEMENTED | – |
| R4 Photos | HR07 | IMPLEMENTED (device checks, tests; hint thresholds not tuned) | – |
| R5 Details + masking | HR05, HR08 | NOT_STARTED (HR05 deferred) | – |
| R6 AI answer | HR04, HR06 | NOT_STARTED | – |
| R7 Prompt | HR06 | NOT_STARTED | – |
| R8 Safety | HR03 | DEFERRED (owner) | hazard recall: BLOCKED (O-R2) |
| R8a Post-processing | HR04 | NOT_STARTED | – |
| R9 Cost | HR12 | NOT_STARTED | BLOCKED (O-R3) |
| R10 Guidance | HR13 | NOT_STARTED | review: BLOCKED (O-R4) |
| R11 Progress, errors | HR09 | NOT_STARTED | – |
| R12 My checks | HR10 | NOT_STARTED | – |
| R13 Report | HR11 | NOT_STARTED | – |
| R14 Feedback | HR14 | NOT_STARTED | – |
| R15 Season | HR15 | NOT_STARTED | BLOCKED (O-R7) |
| R16 Help | HR16 | NOT_STARTED | – |
| R17 Evaluation | HR17 | NOT_STARTED | BLOCKED (O-R2) |

## Owner inputs

O-R1 … O-R9: none received yet (2026-12-14). See [`05-owner-inputs.md`](05-owner-inputs.md).
