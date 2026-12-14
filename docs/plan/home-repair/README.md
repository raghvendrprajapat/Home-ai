# Home repair check (D101): builder rules

This folder is the complete plan for the **Home repair check** section of GharPlan. Builder sessions (Claude Sonnet) follow it card by card, and Claude Opus reviews them.

The owner's original requirement spec is **not** in this repository, and builders do not need it: everything needed is in these files. That spec contains competitor research, and clean-room rules keep it away from builders.

## Files

| File | What it is | When to read |
|---|---|---|
| [`00-owner-guide.md`](00-owner-guide.md) | Owner's guide (Hinglish) | Owner only |
| [`01-decisions.md`](01-decisions.md) | Owner decisions D101, architecture, conventions, definition of done | Every session, in full |
| [`02-requirements.md`](02-requirements.md) | Requirements R1–R17 | Only the R sections your card lists under **Covers** |
| [`03-task-cards.md`](03-task-cards.md) | Cards HR01–HR19 | Your card only, plus the card conventions at the top |
| [`04-prompts.md`](04-prompts.md) | Copy-paste prompts P1–P7 | Owner |
| [`05-owner-inputs.md`](05-owner-inputs.md) | What only the owner can give (O-R1…O-R9, gates) | When a card says **Stop if** |
| [`status.md`](status.md) | Live status of cards and requirements | Every session: read at the start, update at the end |

Also binding: [`AGENTS.md`](../../../AGENTS.md) (all rules) and [`docs/codex-start-here.md`](../../codex-start-here.md). From the latter, read the header plus the D85–D101 rows.

## Session protocol (every builder session)

1. **Check git:**
   - `git status`, then `git fetch origin main`.
   - Start from the latest `origin/main` on a new branch named after the card.
   - If another builder's branch for the same files is open, stop and tell the owner. Never run two builders at once.
2. **Read `status.md`:**
   - The next card is the lowest-numbered card that is `NOT_STARTED` and whose **Depends** are all `MERGED`.
   - If the owner named a card, do that one.
3. **Read for the card:**
   - `01-decisions.md`;
   - your card;
   - the R sections under **Covers**;
   - the **Look at** files.
4. **Plan, then build:**
   - Write a short plan in the session: files, tests, risks.
   - Do not ask for approval (D17). Continue unless the card says **Stop if**.
5. **Write tests with the code.** Expected values come from analysis or from the requirement text, never from running your own code and copying its output.
6. **Run checks:**
   - `pnpm check` (lint + types + unit tests).
   - The browser suite the card names: `pnpm e2e:start --trace off` for this section.
   - Report the real output.
7. **Update the records:**
   - `status.md`: card status, test counts, blockers.
   - `docs/decisions/home-repair.md`: routine decisions with reasons.
8. **Commit and push.** Commit as `HRxx: …`, push the branch, and open the PR with the Owner summary (AGENTS.md §5).
9. **Merge or hand over:**
   - **LOW/MEDIUM card:** merge when CI is green (D17).
   - **HIGH card:** write "Ready for Opus review: HRxx, PR #n" and stop; the owner runs P4.

## Never

1. **Tests:** never skip, weaken or delete a test, or change an expected value to make code pass. Never edit `tests/acceptance/**` or its MANIFEST.
2. **Claims:** never say "done", "passes" or "works" without the command output that shows it. Benchmarks stay `UNVERIFIED` or `BLOCKED` until a recorded run exists.
3. **Fake work:** no placeholder code that pretends to work, and no "TODO later" inside a feature you mark done.
4. **Guessing:** never guess APIs, model names, prices, limits or emergency numbers. Verify from official docs and record the URL and date, or stop.
5. **Dependencies:** no new dependency without recording it first in `docs/decisions/dependencies.md`. No GPL/AGPL. This plan needs none.
6. **Secrets:** never put a secret in code, tests, logs, the bundle, docs or chat. Never ask the owner to paste a key in chat.
7. **Money:** never make a real paid AI call from tests or CI. Never enable a paid service, payment, SMS or analytics.
8. **Competitors:** never copy names, texts, prompts, images or layouts from competitors. Never look up a competitor's app or website for this feature.
9. **Prices and safety copy:** never invent rupee rates, emergency numbers or safety instructions beyond `02-requirements.md`. Missing data means **BLOCKED**, not a guess.
10. **Scope:** never mix two cards in one PR, and never start work outside the card. Electrical stays safety-only (D101-3).
11. **Gated work:** never touch D36-gated scopes (accounts, cloud, sharing, billing, privacy pages, analytics, release packaging, real-phone tests) unless the owner authorizes it.

## When to stop and when to continue

- **Stop:**
  - a **Stop if** condition is met;
  - a HIGH card is ready for review;
  - a needed owner input is missing;
  - `pnpm check` fails for a reason you cannot fix inside the card after two honest attempts. Write the diagnosis in the PR and in `status.md`.
- **Continue without asking:** routine choices inside the card, such as names, small layout, test structure and file splits. Record them in `docs/decisions/home-repair.md`.

## Commands

| Command | What it does |
|---|---|
| `pnpm install --frozen-lockfile` | Install dependencies |
| `pnpm check` | Lint, typecheck and unit tests. Required before every commit. |
| `pnpm e2e:start --trace off` | Start-screen and section browser suites, including `tests/e2e-start/repair.spec.ts` |
| `pnpm build` | Build the web app |
| `pnpm dev` | Run the web app locally |

## Owner

- Raghvendr is not a programmer.
- Write the Owner summary in simple English: what works, how to test on the phone step by step, what is not done, and risks.
- Never ask him to read or edit code.
