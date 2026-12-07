# AI test mode: owner setup guide (D92)

This turns on **AI preview** and **Tap to select (AI)** in the Room photo tool for **you only**.
Nobody can use AI without your **private AI code** (the access code you make up). The code is needed even though you
are the only user, because the app's AI addresses on the internet are public: without the code anyone could use them
and spend your money. There is no login and no database yet; per-user
credits for customers come later with the backend.

Until you finish these steps nothing changes: the app works exactly as now and the offline Room photo preview keeps
working. You do not need to read or change any code.

**Golden rule:** keys and your AI code go only into the OpenAI website, the fal.ai website and Vercel's
Environment Variables page. Never paste a key into chat (including Claude or Codex), into GitHub, or into a file in
the project. Keep your AI code to yourself.

**Money:** every AI preview is paid from your OpenAI account and every tap-to-select from your fal account. The app
has no monthly limit of its own yet, so the budget limits in steps 1 and 2 are your real safety net.

About 30 minutes.

## 1. OpenAI key (for AI previews)

1. Open https://platform.openai.com and sign in (or sign up).
2. Open **Settings → Billing**. Add a small credit, for example **US$5**.
3. If you see **Limits** or **Usage limits / budget** in the billing or project settings, set a **monthly budget** of
   about US$5 and an email alert. (If OpenAI does not show this option for your account, the prepaid credit is the
   limit: previews stop when it is used up.)
4. Open **API keys** → **Create new secret key**. Give it a name like `gharplan-ai-test`. Copy the key (it starts with
   `sk-`) into your password manager. You paste it only in step 4.

## 2. fal.ai key (for Tap to select)

1. Open https://fal.ai and sign in (Google is fine).
2. In **Billing**, add a small credit, for example **US$5**.
3. If fal offers a **spending limit** or **budget alert**, set it to about US$5 per month.
4. In **Keys**, create an **API key** and copy it into your password manager.

(If you only want AI previews, you can skip fal. "Tap to select (AI)" then says that AI is not set up.)

## 3. Make up your private AI code

Make up a code of **at least 8 characters** that is hard to guess, for example `chai-garden-4721`. Write it in your
password manager. **Keep it to yourself** (do not send it to anyone). If you think someone else knows it, change it
(step 4) and redeploy.

## 4. Add the settings in Vercel

1. Open https://vercel.com, open the GharPlan project → **Settings → Environment Variables**.
2. Add these, one by one (Environment: **Production**; also tick **Preview** if you test preview links).
   If Vercel offers a **Sensitive** switch, turn it on for the first three.

| Name | Value |
|---|---|
| `OPENAI_API_KEY` | your OpenAI key from step 1 |
| `FAL_KEY` | your fal key from step 2 |
| `AI_ACCESS_CODE` | your private AI code from step 3 |
| `ALLOWED_ORIGINS` | your web address, for example `https://gharplan.vercel.app` (several addresses: separate with commas) |
| `VITE_ROOM_AI_TEST_MODE` | `1` |

3. **Do not** add `VITE_` in front of the first four names. (`VITE_` means "public, built into the app". The build
   stops on purpose if a key or the code is given a `VITE_` name.)

## 5. Redeploy

1. In Vercel open **Deployments**, click the three dots on the newest one → **Redeploy**. (Settings are used only by
   a new deployment.)
2. Check your settings: on your phone or computer open
   `https://<your address>/api/room-ai/status` (for example `https://gharplan.vercel.app/api/room-ai/status`).
   - It lists, in plain words, which settings this deployment has: `openaiKey`, `falKey` and `accessCode` are each
     `found` or `MISSING`, and `deployment` says `production` or `preview`. It never shows a key or the code.
   - `canMakeAiPreview` needs `openaiKey` and `accessCode`; `canTapToSelect` needs `falKey` and `accessCode`.
     When something is `MISSING`, the `todo` lines say what to add. A `preview` deployment only sees variables that
     have **Preview** ticked, so tick Preview too or use the production address.
   - If you see a Vercel error page (404 or "FUNCTION_INVOCATION_FAILED"), tell Claude what you saw (no keys needed).
   - This page cannot tell whether OpenAI or fal accept your key (a wrong key or no credit). Only a real AI preview
     shows that; the app then says "AI is not set up on the server yet" even though the page says `found`.
   - (Opening `/api/room-ai/edit` in a browser only shows `INVALID_REQUEST`; that proves the server runs but says
     nothing about your keys, so use the status page.)

## 6. Test on a phone (web)

1. Open the app address on the phone. Open **Room photo**, choose a room photo.
2. In section 2 ("Choose the material") you should now see **AI preview** with a yellow **AI test mode** label.
3. With the brush, paint over a wall. Choose a paint colour. Choose "This area is: A wall".
4. Tap **Make AI preview**. It asks for **your private AI code**: type it, tap **Use this code**. (This phone remembers it.)
5. Read the **Before you use AI** box and tap **I agree, continue**.
6. You see "Sending the photo… %", then "The AI is working. This can take up to 2 minutes." Keep the screen open.
   You can tap **Cancel AI preview** (if the photo was already sent, that preview may still be charged).
7. The result appears: only the area you painted changes; the rest of the photo stays exactly the same. It is kept as
   option **AI**.
8. Try **Tap to select (AI)**: tap a wall; it is added to the area. "Undo area change" removes it.
9. Try a wrong code once: tap **Forget code**, then **Make AI preview**, type a wrong code. You should see
   "That AI code is not right." (A wrong code costs nothing.) Then type the right code again.
10. Check the cost after the first previews: OpenAI → **Usage**; fal → **Usage/Billing**. Tell Claude roughly what one
    preview cost, so the plan for customer credits uses real numbers.

### 6b. Try AI Redesign (D95–D98, the third card on the start screen)

AI Redesign uses the same settings (`OPENAI_API_KEY`, `AI_ACCESS_CODE`, `VITE_ROOM_AI_TEST_MODE=1`); nothing new to add
in Vercel. The status page shows `"canRedesign": true` when they are found.

1. On the start screen tap **Open AI Redesign**.
2. **Choose photo** (a room, the front of a house, or a garden; on a computer you can also drop it on step 1). Before the
   first design you can **Turn left / Turn right** or **Crop** it. JPG, PNG, WebP or HEIC, up to 25 MB, and not tiny
   (the short side must be at least 512 pixels). iPhone HEIC photos may not open in Chrome; then share them as JPG.
3. Pick what it is (Inside a room / Outside of a building / Garden or outdoor space) and the type. For a garden you can
   also tick up to 6 things to include and a care level. Pick a **Style** (or **My own style** and write 3–300
   letters), and if you like a mood, colours and "How much should change?".
4. Tap **Make design**. The first time it asks for your private AI code and shows the "Before you use AI" box.
5. Wait (up to about 2 minutes). The result shows **Before / After**: drag the circle to compare, or pick **Side by
   side**, or tap **Full screen** (Close or the Back/Escape key leaves it).
6. **Make another version** makes one more paid picture with your current choices. Before tapping you can pick **How
   many pictures** (1–4); each picture is a separate paid call. **Run again** repeats the shown version's choices.
   Every picture is kept on this phone under **My designs** (up to 10 designs, 500 versions each), also after closing
   the app. There you can search, rename, copy, star and delete (with 10 seconds to Undo). **Save image** downloads
   the version shown.
7. **Edit this version** (under the result) changes one version. Pick a tool: **Replace**, **Add**, **Remove** or
   **Recolour** need you to mark the area first: choose **Box** and drag over it, or **Brush** and paint with one
   finger (**Erase**, **Undo step**, **Clear** and **Invert** help). The page shows how much is marked. **Declutter**,
   **Furnish** and **Lighting** work on the whole picture; **Refine** takes your own words. Tap **Apply edit**: the
   result appears as a new version under the one you edited, and only the marked part changes. **Tap to select (AI)**
   (needs `FAL_KEY`; the status page shows `"canTapToSelect": true`): tap a wall once and AI marks that wall for you.
8. Each tap of **Make design**, **Run again** or **Apply edit** is ONE OpenAI image call, paid from your OpenAI account. Check OpenAI → **Usage** after
   the first few and tell Claude roughly what one cost.

## 7. Android app (only when you want AI in the Android test app)

The Android app has no server of its own, so its build needs two **public** values (they are not secret, you may share
them in chat): `VITE_ROOM_AI_TEST_MODE=1` and `VITE_API_BASE_URL=https://<your web address>` (for example
`https://gharplan.vercel.app`). Ask Claude to build the Android test app with these two values. The Android app always
calls from `https://localhost`; the server already allows that address.

## 8. Turn AI off

- **Hide AI in the app:** in Vercel delete `VITE_ROOM_AI_TEST_MODE` (or set it to `0`) and redeploy. The AI test mode
  section disappears.
- **Stop all AI calls at once:** delete or change `AI_ACCESS_CODE` and redeploy. Every AI request is then refused
  ("not set up" or "code not right"), and nothing is charged.
- **Code leaked:** change `AI_ACCESS_CODE` in Vercel, redeploy, then type the new code on your phone.

## What to know

- GharPlan's server does not store photos. OpenAI may keep request data up to 30 days for abuse checks (it says it does
  not train on it); fal is asked to delete the uploaded photo after 1 hour.
- The server limits (6 previews a minute, and separately 6 AI Redesign pictures a minute, 30 taps a minute, 10 wrong codes in 10 minutes) are only a speed bump: Vercel
  may run several copies of the server. Your OpenAI/fal budget limits are the real limit.
- The privacy page is not updated yet (your decision: only when the app goes live). AI test mode is for your own
  testing only, not for customers.
