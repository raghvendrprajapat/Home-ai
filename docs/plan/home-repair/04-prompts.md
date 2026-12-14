# Copy-paste prompts (for the owner)

How to use:
1. Open a **new** Claude Code session on the `raghvendrprajapat/Home-ai` repository.
2. Pick the model named in the prompt's title.
3. Paste the prompt. Replace the `<...>` parts first.

The plan is already in the repository, so you do not need to attach any file.

---

## P1 — First builder session (Sonnet)

```
You are the builder for GharPlan's "Home repair check" section (decision D101).
Read, in this order: AGENTS.md; the header and the D85–D101 rows of docs/codex-start-here.md;
docs/plan/home-repair/README.md; docs/plan/home-repair/01-decisions.md; docs/plan/home-repair/status.md.
Then do card HR01 from docs/plan/home-repair/03-task-cards.md, following the session protocol in README.md exactly.
Read only the requirement sections the card lists. Do not read or ask for any other spec.
At the end give me the Owner summary in simple Hinglish: what works now, how I test it on my phone step by step,
what is not done, risks.
```

## P2 — Normal builder session (Sonnet)

```
GharPlan Home repair check: do the next card.
Follow docs/plan/home-repair/README.md (session protocol and "Never" list) exactly.
Read status.md to pick the card; read only the files and requirement sections the card names.
If the card is HIGH risk, stop after opening the PR and write "Ready for Opus review: <card>, PR #<n>".
If a "Stop if" condition is hit, write BLOCKED in status.md and tell me in simple Hinglish what you need from me.
End with the Owner summary in simple Hinglish.
```

## P3 — Continue an unfinished card (Sonnet)

```
GharPlan Home repair check: continue card <HRxx> on branch <branch name>.
Read docs/plan/home-repair/README.md, the card, and the open PR <#n> with its CI results.
Finish what is missing, fix failing checks (diagnose; never weaken a test), update status.md, then follow the protocol.
```

## P4 — Opus review of a HIGH card (Opus)

```
You are the independent reviewer for GharPlan's Home repair check (D101). Do not build new features.
Review PR #<n> (card <HRxx>) against docs/plan/home-repair/03-task-cards.md, 02-requirements.md and AGENTS.md.
Check specially:
(1) every test in the card exists and really tests the requirement (expected values not copied from the code's own output);
(2) safety only escalates, and electrical answers never carry repair steps, materials or costs;
(3) no secrets, no real AI calls in tests, logs contain no photos, text, keys or code;
(4) masking and injection handling;
(5) provider facts are verified with URLs and dates, and nothing is guessed.
Run pnpm check and the named browser suite. Post your findings as a PR comment ranked by severity.
Fix only clear, small, in-scope problems yourself (with tests), and push. Otherwise list what the builder must change.
Tell me in simple Hinglish: merge or not, and why.
```

## P5 — Milestone audit (Opus)

```
Audit milestone <M1..M5> of GharPlan's Home repair check (D101).
Compare the merged code with docs/plan/home-repair/02-requirements.md for the cards in that milestone, and with status.md.
Find: missing requirements, untested requirements, wrong status claims, drift from 01-decisions.md,
anything that breaks AGENTS.md rules. Run pnpm check and pnpm e2e:start --trace off.
Write the result in docs/plan/home-repair/audits/<milestone>.md and fix status.md if it is wrong.
Tell me in simple Hinglish what is good, what is wrong, and what to do next.
```

## P6 — Stuck (Opus)

```
A builder is stuck on GharPlan Home repair card <HRxx> (PR #<n> / branch <name>).
Read the card, the PR, the CI logs and status.md. Find the root cause. Fix it if it is inside the card's scope
(with tests, never weakening a test), or write a clear plan for the builder. Explain to me in simple Hinglish.
```

## P7 — Plan change (Opus)

```
I want to change the GharPlan Home repair plan: <describe the change in your words>.
Update docs/plan/home-repair/* (decisions, requirements, cards, status) consistently, record the decision in
docs/codex-start-here.md as a new D-number, open one PR with only these docs, and explain the effect in simple Hinglish
(what changes, which cards, new risks, new things you need from me).
```
