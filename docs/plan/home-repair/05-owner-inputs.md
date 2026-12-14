# What only the owner can give

When a card stops with `BLOCKED: O-Rx`, use this list. Keys are **never** pasted in chat; they go into Vercel's Environment Variables.

| Id | What | Needed for | When |
|---|---|---|---|
| **O-R1** | OpenAI: the existing `OPENAI_API_KEY` in Vercel (already there for D92). Approve the model and the cost per check (gate **G-R1**). Recommended: set a monthly budget limit in the OpenAI dashboard. | HR06 | Before the HR06 PR merges |
| **O-R2** | **Gold set:** real Indian home-problem photos with the right answer (trade, problem, severity, dangers) written by an experienced or licensed mistri. Our suggestion: about 100 for a first measurement and about 500 before a public release. These numbers are our choice, not a rule. The photos must be your own or have written permission. | HR17 results | Any time; needed before release |
| **O-R3** | **Rate table:** for each trade and each area type (big city / city / town / village), daily labour charge (low–high) and visit charge (low–high), with where it came from (your knowledge, 3 local quotes, etc.) and the date. | HR12 shows rupee ranges | Without it, the app says "mistri will quote" |
| **O-R4** | **Safety and guidance review:** a licensed electrician, a civil engineer and an experienced plumber/mason read the safety rules (R8) and the guidance texts (R10) and say they are correct. Record their names and the date. | Release | Before release |
| **O-R5** | **Demo photos:** 3–6 of your own photos of real home problems, such as seepage, a crack or a termite door. No people, faces or house numbers in them. | HR18 | Any time |
| **O-R6** | **Emergency numbers:** confirm 112, 101 and the LPG emergency number (we believe it is 1906) on official government or oil-company websites. | Release | Before release |
| **O-R7** | **Season months:** which months to warn about (monsoon, etc.) for your regions. | HR15 month table | Any time |
| **O-R8** | **Hindi check:** a Hindi speaker reads all new Hindi text. | Release | Before release |
| **O-R9** | **Lawyer (India):** disclaimer, consent text and data handling before any public release. The privacy page is built only when going live (your rule). | Release | Before release |

## Gates

| Gate | Rule |
|---|---|
| **G-R1** | The owner approves the model and the cost per check that HR06 measured from OpenAI's official price list, before HR06 merges. |
| **G-R2** | Public release needs all of: O-R2 measured with targets met, plus O-R4, O-R6, O-R8 and O-R9. Release itself is also a D36 gate (release packaging, privacy and real-phone tests need your permission). |
