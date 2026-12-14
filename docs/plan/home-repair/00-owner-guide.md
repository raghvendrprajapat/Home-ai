# Owner guide: Home repair check (Raghvendr ke liye, simple Hinglish)

## Ye kya hai
GharPlan ki start screen par ek **chautha section** aayega: **"Home repair check / घर की मरम्मत जाँच"**.

User ghar ki kharabi ki 1–3 photo daalega. Kharabi jaise seelan, daraar, deemak, nali band, ya paint utarna. App batayega:
- problem kya lagti hai;
- kitna khatra hai: aam, jaldi, turant, ya emergency;
- **kaun sa mistri chahiye**: plumber, raj mistri, waterproofing wala, wagairah;
- kya karein aur kya na karein;
- mistri se kya poochhein, aur bure mistri ki pehchaan;
- mazdoori ka andaaza. Ye tabhi dikhega jab aap rates denge.

**Aapke faisle (14 Dec 2026):** India ke liye; bijli mein sirf khatre ki chetavni; abhi sirf homeowner wala hissa; AI OpenAI ka.

**Sab kuch phone par save hoga.** Abhi koi login, payment, database, cloud, contractor marketplace ya share link nahi hai. Ye sab baad mein, jab aap bolenge.

## Bijli ka rule
Agar photo ya text mein bijli ki problem dikhe (chingari, jala socket, paani ke paas taar), to app sirf itna bolega:
- "Khatra hai."
- "Surakshit ho to main switch / MCB band karein."
- "Licensed electrician bulayein."

Theek karne ka tareeka, saaman ya kharcha **kabhi nahi** batayega. Isliye aapka D1 rule ("bijli ka koi feature nahi") bana rehta hai.

## Kaun kya karega
| Kaun | Kaam |
|---|---|
| **Sonnet** | Har card ka code, tests aur PR |
| **Opus** | Khatre wale cards ka review (P4), har milestone ke baad jaanch (P5), aur jab kuch atak jaaye (P6) |
| **Aap** | Har PR ka "Owner summary" padhna, phone par test karna, aur neeche ki list (O-R1…O-R9) ka saaman dena |

## ⚠️ Zaroori niyam: ek waqt par ek hi builder
Abhi main (ye Claude session) GharPlan ka **Batch 4** kar raha hoon. Agar Sonnet aur main ek saath GharPlan mein kaam karein, to ek-doosre ka kaam kharab ho sakta hai. Isliye:
1. Pehle Batch 4 khatam hone dein, **ya** mujhe "Batch 4 roko" bolein.
2. Uske baad hi Sonnet shuru karein.

## Shuru kaise karein (step by step)
1. Claude Code mein **naya session** kholein, repository **Home-ai** chunein, aur model **Sonnet** chunein.
2. `04-prompts.md` se **P1** copy karke bhejein. Koi file attach nahi karni, kyunki plan repository mein pehle se hai.
3. Sonnet card HR01 banayega aur PR kholega. Uska "Owner summary" padhein.
4. **Har agla kaam:** naya session kholein aur **P2** bhejein.
5. Jab Sonnet likhe **"Ready for Opus review"**:
   - naya session **Opus** ke saath kholein;
   - **P4** mein card aur PR number daal kar bhejein.
6. **Har milestone ke baad** (M1…M5): Opus ke saath **P5** chalaayein.
7. Jab Sonnet bole **"BLOCKED: O-R3"** (ya koi aur O-R number):
   - `05-owner-inputs.md` mein dekhein ki kya chahiye;
   - **key kabhi chat mein na daalein.**

## Kitne kaam (cards)
19 cards hain, 5 hisson (milestones) mein:

| Milestone | Cards | Kya banega |
|---|---|---|
| M1 | HR01–HR03 | Start screen ka naya section, mistri ki list, khatre ke rules |
| M2 | HR04–HR06 | AI se jawab lena, server, aur phone number chhupana |
| M3 | HR07–HR11 | Photo, details, jaanch, "My checks" aur report screen |
| M4 | HR12–HR16 | Kharcha, salah ki list, 👍/👎, mausam note, help |
| M5 | HR17–HR19 | Quality naapne ka tool, demo, aur aakhri jaanch |

Har card ke liye shayad 1–2 Sonnet sessions lagenge. **Pakka samay nahi bata sakta.**

## Paisa (imaandaar baat)
- Tests mein OpenAI ko **kabhi** call nahi hota, isliye unka kharcha zero hai.
- Jab **aap** app mein asli check chalayenge, har check par OpenAI ka kharcha hoga.
  - Card HR06 OpenAI ki official price list se kharcha naap kar batayega.
  - Aapki "haan" (gate G-R1) ke bina woh card merge nahi hoga.
- OpenAI dashboard mein **monthly limit** zaroor lagaayein.

## Aapse kya chahiye (jaldi shuru kar sakte hain)
| Id | Kya chahiye |
|---|---|
| **O-R3** | Har mistri ki rozana mazdoori aur visit charge: bada shahar / shahar / kasba / gaon, source aur tareekh ke saath. Aap is business mein hain, to ye aap achhe se jutaa sakte hain. |
| **O-R5** | Ghar ki kharabi ki apni 3–6 photo, demo ke liye. Photo mein chehra ya ghar ka number na ho. |
| **O-R2** | Kisi anubhavi mistri se 100+ photo ka sahi jawab likhwana. Ye AI ki quality naapne ke liye hai. |
| **O-R4** | Launch se pehle licensed electrician, engineer aur plumber se safety aur salah ke texts check karwana. |
| **O-R6** | 112, 101 aur LPG emergency number (shayad 1906) ko official site par confirm karna. |

Poori list `05-owner-inputs.md` mein hai.

## Khatre aur seemayein
- **AI galat ho sakta hai.** App har report mein saaf likhega: "Mistri se confirm karwayein."
- **Kharche ka andaaza tabhi dikhega** jab aap rates denge. Tab tak app "mistri quote dega" likhega.
- **Quality naapi nahi gayi hai** jab tak O-R2 ka data nahi aata. Tab tak koi bhi "85% sahi" jaisa daawa nahi hoga.
- **Public launch abhi nahi hoga.** Uske liye lawyer, safety review, Hindi check aur aapki D36 permission chahiye.
