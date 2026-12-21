# BUILD_LOG

## What was built
Founder dashboard (Calendar, Studio, Activity & Insights) over a FastAPI + Supabase backend. Gemini writes posts for Telegram and email, a two-layer brand guardrail checks them, and a database-backed scheduler publishes via the official Telegram Bot API and Brevo.

## Integrations: social APIs, OAuth, scheduling, LLM
| Need | What we use | Auth |
|---|---|---|
| Telegram publishing and reactions | Telegram Bot API (`sendMessage`, `sendPhoto`, `getUpdates`, `getChatMemberCount`) | Bot token. No OAuth: a bot added as channel admin. |
| LinkedIn publishing | LinkedIn "Share on LinkedIn" (`/v2/ugcPosts`, asset upload for pictures, `/v2/userinfo`) | **OAuth 2.0 authorization-code flow**, scopes `openid profile w_member_social`. Token stored server-side, 60 days, no refresh, expiry warning in the last 7 days. |
| Email | Brevo transactional API and event webhooks (delivered, opened, clicked, bounced) | API key; webhooks protected by a secret token. |
| Text (LLM) | Google Gemini: `gemini-3.5-flash-lite`, automatic fallback to `gemini-2.5-flash-lite` | API key. Writes drafts, rewrites, and judges brand rules. |
| Pictures | Cloudflare Workers AI (Flux) for photos; Pillow for infographics | API token and account id. |
| Scheduling | Database queue (`posts.scheduled_at`), APScheduler in the backend, cron-job.org ping every minute | Ping protected by a secret header. |

No scraping and no automation of a logged-in browser anywhere; official APIs only.

## Tech stack and why
| Part | Choice | Why |
|---|---|---|
| Backend | FastAPI (Python) + APScheduler | Small, typed API. The scheduler runs in the same process, so there is no extra queue service to run or pay for. |
| Database and queue | Supabase (Postgres + Storage) | The posts table is the queue (decision 2), so a restart loses nothing. Storage holds public picture URLs. Free tier. |
| Frontend | Next.js 16, React 19, Tailwind | The browser only talks to Next.js, which adds the API key server-side (decision 9). Deploys free on Vercel. |
| Text AI | Gemini `gemini-3.5-flash-lite`, automatic fallback to `gemini-2.5-flash-lite` | Free tier and JSON output for structured drafts; the same model family judges brand rules (decision 5). Fallback: decision 11. |
| Pictures | Cloudflare Workers AI (Flux) for photos, Pillow for infographics | Free daily allowance. Code-drawn infographics keep lettering exact (see Pictures). |
| Publishing | Official APIs only: Telegram Bot API, Brevo, LinkedIn "Share on LinkedIn" | No scraping and no logged-in personal accounts, which the brief forbids. |
| Hosting | Render (backend), Vercel (frontend), cron-job.org | All free. cron-job.org pings every minute, which keeps Render awake so posts go out on time. |
| Tests | pytest (92 backend tests with faked platform replies), frontend lint, type-check and build | Failure paths (retries, duplicates, expired tokens) are tested without calling real services. |

Rule applied throughout: free tier first, official APIs only, and the simplest part that does the job.

## Key decisions
1. **Channels: Telegram + email (Brevo) first, then LinkedIn.** Telegram and Brevo are free, need no app review and have official APIs, so they came first. LinkedIn was added through its self-serve product (OAuth, personal profile). Instagram and LinkedIn Company Pages need app review, too slow for a one-day build. The channel registry (`backend/app/channels.py`) has a `publishable` flag so more channels can be added.
2. **The database is the queue.** `posts.scheduled_at` + status. A worker ticks every 30s in-process and also via `POST /internal/tick` from cron-job.org (keeps Render's free tier awake). Nothing depends on the browser.
3. **No double posting.** `claim_due_posts()` (`supabase/schema.sql`) uses `FOR UPDATE SKIP LOCKED`, so concurrent ticks never claim the same post. Email sends carry a Brevo idempotency key that stays the same across attempts (Brevo keeps keys 30 min). Any timeout after a request was sent, on either channel, goes to `needs_review` instead of being retried. Telegram has no idempotency key, so a post whose worker died mid-send becomes `needs_review` and is never auto-resent; the founder checks the channel and clicks Mark published or Retry.
4. **Failure handling.** `classify_http` splits errors: 429/5xx/connection failures are transient (retry at 1, 5, 15 min, honouring `retry_after`); 4xx (revoked token, bad chat id, bad content) are permanent and fail at once. Every final failure alerts the founder by Telegram DM and email, shows a red banner, and appears in Activity with a Retry button. Posts overdue by more than 2 hours go to `missed` instead of posting stale content. A manual Retry is a single attempt (no auto-backoff).
5. **Brand safety is a hard gate, run at generation, at approve/schedule, and again right before publish.** Layer 1 is deterministic (health claims, avoided words, "sugar-free", "baked" on non-baked products, emoji/hashtag/caps limits, competitors, customer quotes, subject length, placeholders). Layer 2 is a Gemini judge given the hard rules and product facts. The judge failing does not block publishing (layer 1 still applies) but does block auto-approval.
6. **Honest facts.** Only relevant `products.csv` rows are given to the model; it must not invent stats, offers or personal facts. Where the founder must supply a fact it writes `[FOUNDER TO CONFIRM: ...]`, which blocks approval until replaced.
7. **Approval and autopilot.** Auto-approve only for low-risk pillars, zero flags, judge ran and passed, and no price/offer language. Telegram on by default, email off. Founder story and Offers posts always need a human. "Plan my content" fills 1 Telegram post a week and 1 newsletter every 2 weeks (brand cadence), by pillar share.
8. **Performance without scraping.** Telegram's Bot API gives no view counts, so every post carries a tracked link (`/shop?r={code}`) and clicks are counted. The link is the official shop address (`SHOP_URL`) plus a short code; the shop page reports the code to the backend, so readers never see the backend address (older `/r/{code}` links still work). Email opens, clicks and bounces arrive through token-protected Brevo webhooks (Brevo does not sign payloads). Telegram member count is synced about every 10 minutes (one stored point per day for history).
9. **Secrets server-side.** The browser talks only to Next.js; a route handler adds `X-API-Key` and proxies to FastAPI. Login is one founder password setting an httpOnly cookie, checked in `proxy.ts`.
10. **Images.** Per-generation choice: none / AI photo (Cloudflare Workers AI, stored in a public Supabase bucket) / infographic, each with a "generate prompt for a designer" option. If the image service is not configured or its daily limit is reached, the post silently becomes `prompt_only` and the UI shows the brief, so a picture problem never blocks a post.
11. **Text AI that keeps working.** The free Gemini model sometimes answers 503 "high demand" or 429 "rate limit". The backend tries the main model (`gemini-3.5-flash-lite`) twice, then switches to `gemini-2.5-flash-lite` (setting `GEMINI_FALLBACK_MODEL`). A rate limit moves to the fallback at once, with no waiting; only if both fail does the founder see an error ("busy, wait a minute" for limits). The switch is logged. Both names are settings, so a model can be changed without a code change.
12. **Reviewer-safe by design.** One shared login, 10-email test audience, a failure simulator that fakes errors without touching real tokens, an AI rewrite cap of 2 per post (kept in the browser, so it is a usability limit, not a security one), and buttons that disable while an action runs.

## LinkedIn (second extra channel)
- Publishes to a personal profile with the self-serve "Share on LinkedIn" product (`/v2/ugcPosts`, asset upload for pictures). Company-page and analytics permissions need LinkedIn approval.
- Founder connects once in Settings (OAuth). The token stays in the database, server-side. It lasts 60 days with no refresh for ordinary apps, so the app warns in the last 7 days. An expired or revoked token fails the post, alerts the founder and is not retried.
- LinkedIn has no idempotency key: an unclear outcome goes to `needs_review`. Posts are never auto-approved, and are visible to connections only unless `LINKEDIN_VISIBILITY=PUBLIC`.
- Likes and comments cannot be read with self-serve access, so only tracked link clicks are automatic (see "Why views, likes and comments are not automatic" below).
- **Reviewers and visibility (decision, 21 Dec 2026):** with "connections only", a reviewer sees the post only if they are a first-degree connection, and the founder would have to accept each request by hand: a bad dependency for an evaluation. So visibility is now a switch in Settings (Connections only / Anyone with the link), stored in the database so no redeploy is needed. The env value `LINKEDIN_VISIBILITY` is only the default.
  - *Recommended for the evaluation window:* switch to "Anyone with the link", publish the test posts, and switch back to "Connections only" afterwards. The Reviewer guide shows the profile link and says whether posts are public.
  - *Risk accepted:* posts on a real personal profile become public while the switch is on. The test posts say they are for a fictional brand, and the founder chooses when to turn it on. A dedicated test profile would be safer, but LinkedIn's terms require real identities, so we do not create a fake one.
  - *Evidence even if a reviewer cannot open the post:* Activity shows the published LinkedIn post id, and the founder can add screenshots of the live post to this log.
  - *Connection requests:* the app cannot see or accept them (LinkedIn offers no API for that). LinkedIn emails the founder for each request; with the public switch there is no need to accept any.
- **Instagram was skipped:** it needs a professional account, a Meta developer app with publish permission and a public JPEG for every post. We chose one extra channel, and LinkedIn serves the founder-brand goal.

## Data we created (not supplied by the client)
The files in `data/` carry no dates, so we added our own in `backend/app/supplement/campaigns.json`. `data/` itself is unchanged.
- **Season windows:** monsoon topic T11 June to September, exam topic T12 February to March.
- **Launch and festival:** Ragi Choco Cookies launches 15 January 2027 (date from `topics.csv`; we assumed the year). The launch topic T24 runs until then and the Makar Sankranti gift box topic T28 until 14 January (verify the date). Before launch the writer and the reviewer are told the cookies are not on sale.
- **Why:** without dates the planner could schedule a monsoon post in December or sell a product that is not out yet. A real client must confirm or replace all of these.

## Channels and pillars
The planner places a pillar only on the channels `content_pillars.csv` lists for it (Telegram stands in for WhatsApp). With Instagram not built and Telegram capped at one post a week, "Snack moments" cannot reach its 25% share on listed channels alone.

## Content engine
- **Rhythm:** LinkedIn Monday, Wednesday and Friday; Telegram once a week; email every two weeks. Instagram's weekly target stays unmet because the channel is not built.
- **Suggest, then write:** the calendar fills 14 days with topics without using AI; drafts are written 3 days ahead, to stay within the free AI quota.
- **Share without Instagram:** every other Friday, LinkedIn offers a "Snack moments" topic marked *outside best channel*. It is never written or approved on its own.
- **Campaign posts we invented:** gift box on 29 and 31 December, cookie launch on 8, 12 and 15 January (`campaigns.json`).
- **Recipes we invented:** `supplement/recipes.csv`, for testing only, because the data has none. The newsletter may use only these. A real client must supply or approve recipes.
- **Never say:** checked while typing, shown in a popup on approve or publish, and again by the server before sending.

## Pictures
- **Choices:** AI photo (Cloudflare), infographic, upload, or a designer brief.
- **Infographics are drawn by code** (Pillow), not by an image model: models garble lettering, and words inside a picture could not be checked. The AI writes the title and points, they pass the brand check, then the backend draws them. They use no image credits.
- **Upload and edit** happen in the browser (crop, rotate, brightness, contrast, caption). The caption is rule-checked and the founder confirms the right to use the picture. The app cannot detect a face or a customer in a photo.
- Changing a picture on an approved post sends it back to draft.

## Screens and testing aids
- **Test audience:** at most 10 active emails, enforced by the server; shown partly masked because reviewers share one login.
- **Reviewer guide:** the Telegram invite link and QR (read from Telegram, or `TELEGRAM_CHANNEL_INVITE_URL`), so nobody is added by hand.
- **Simulated failure:** reviewers cannot revoke our real tokens, so one click makes the next send fail with a server error (retried) or a revoked token (fails and alerts). It is labelled "Simulated" in the log and switches off after one use. It does not prove the platforms' real error replies, which the unit tests cover with faked responses.
- **Time picker:** scroll wheels in IST.

## Channel guidance per pillar
- The Studio shows each pillar's recommended channels and ticks them when a topic is chosen.
- Other channels get a caution, not a block: the file says "best" channels, and three of the five pillars have only one channel we can publish to.
- Off-channel drafts are written without a sales push, carry a "Channel fit" note and never auto-approve.
- AI topic suggestions were left out: the 30 supplied topics plus the founder's own are enough.

## Engagement tracking
- **Automatic:** tracked link clicks (all channels), Brevo email events, and Telegram reaction counts, which the bot reads every 5 minutes. No scraping.
- **Typed in by the founder:** LinkedIn views, likes, comments and shares, and Telegram views. The "Add numbers" form on a post card saves them.
- **Why views, likes and comments are not automatic (decision, 21 Dec 2026):**
  - *Telegram views:* the Bot API has no field for a channel post's view count. The number you see in the Telegram app comes from Telegram's separate user-account (client) API, which needs a logged-in personal account. Driving a logged-in account from a script is exactly what the brief forbids, so we did not do it. Reactions are different: the bot can read reaction counts, so those are automatic.
  - *LinkedIn views, likes, comments:* reading them needs the `r_member_social` permission, which LinkedIn grants only to approved partner apps. The self-serve "Share on LinkedIn" product we use can publish but not read. Our research did not find a self-serve route, so the founder types the numbers.
  - *What we use instead:* tracked link clicks work on every channel and need no permission, so clicks carry the score. Typed-in numbers still count, and the Insights page labels small samples as early signs.
  - *A real version would need:* LinkedIn partner approval for the read permission, and for Telegram a published-channel analytics route (for example the admin's own Telegram statistics) or an approved data partner.
- **Score used to rank posts:** 3 x clicks + 2 x (reactions, likes, comments, shares) + 1 x email opens. Views are left out because they would swamp the rest. Small samples are labelled as early signs.
- **Telegram members (changed in version 3.0):** first read once a day to save API calls. That hid joins and leaves for up to a day, so the count is now synced about every 10 minutes from the scheduler tick (a time saved in the database, so it survives restarts), plus on a join or leave, plus a "Refresh metrics" button (45 second cooldown). One cheap call, about 144 a day at most.
  - *Real number, no arithmetic:* every sync calls `getChatMemberCount` and overwrites today's row (one row per channel per Indian-time day in `member_counts`), so history stays one point a day. We never add or subtract 1 per event.
  - *No webhook:* we read Telegram updates by polling, and a webhook would switch that off, so the poll also asks for `chat_member` updates next to the existing reaction updates.
  - Telegram gives only the count, not who the members are, and the count includes the bot and admins.

## Customer reviews: link check deliberately not built
- **Rule:** `brand_voice.md` bars customer names, photos or reviews without written permission, so anything that reads as a review is held. The writer is told never to produce one.
- **What you see:** when a post is held for this reason, the popup has a "Verify link" box marked *Preview, not active*. It shows where the step would sit. It sends and saves nothing, and never releases the post.
- **Why it was skipped:** Millet Mama is fictional, so it has no listings or real reviews to check against. A link alone would also prove little: not who wrote the review, and not that permission was given.
- **A real version would need:** the platform's official review API (no scraping), a match between the quoted text and the review, and a stored record of the customer's written permission.

## API limits and quotas
We researched each provider's free-tier limits and counted our own calls. The full tables (Gemini quota from our dashboard, calls per action, Telegram, Cloudflare, Brevo, LinkedIn, Supabase, Render, Vercel, cron-job.org) are in [MODEL_LIMITS.md](MODEL_LIMITS.md). The main finding: Gemini's per-minute cap (15) matters more than the daily one, so on a 429 the app stops and tells the user to wait a minute.

## Branding (21 Dec 2026)
- The supplied Millet Mama logo (AI-made) is cropped and resized into `frontend/public/` (`logo.png`, `logo-small.png`). It shows in the top bar and on the login page. A generated "MM" mark on the logo's green is the browser tab icon (`favicon.ico`); the logo has no standalone symbol, so this is our own simple mark and can be swapped.
- **Email header:** the logo is a small PNG that the backend serves at `/brand/logo.png` and the email links to by its public URL. We did not use SVG: Gmail and most email apps strip inline SVG or do not draw it, while PNG works everywhere. Images load when the reader allows them.
- **Not done by us (manual):** the Telegram channel photo (founder), the LinkedIn profile or banner picture, the Brevo sender logo (Brevo account settings, if wanted) and any bot profile picture (BotFather `/setuserpic`). The logo also is not drawn inside generated infographics yet; the infographic keeps its own green and gold colours.

## Studio image choices (21 Dec 2026)
- The image row is now **No image / AI photo / Infographic**. Choosing AI photo or Infographic opens a small dropdown: **Generate image** or **Generate prompt**.
- *Generate image* makes the picture now (AI photo, or the drawn infographic). *Generate prompt* makes no picture and writes a designer brief instead; for an infographic the brief covers title, key points and layout. This replaces the old separate "Prompt for designer" button, so each picture type has one place for both outputs.
- No database change: both prompt choices are stored as the existing `prompt_only` mode; a request field `image_kind` only shapes the wording of the brief.

## Calendar navigation (21 Dec 2026)
- Previous / Today / Next are one grouped control with labels and tooltips (they were bare arrows). Today is greyed out when you are already on the current month or week.
- In Week view the arrows now move by one week (before, they jumped a month); the heading shows "Week of 28 Dec – 3 Jan". In Month view they move by a month. Checked in a browser: Dec 2026, Jan 2027, back to Today, and week stepping across a month end.
- Already there: "+" on each day opens the Studio for that date, and clicking a post opens its detail card.

## Failure simulator wording (21 Dec 2026)
- The Reviewer guide panel is now titled "Failure simulator" with a **Simulation mode** badge, a dashed amber frame, and text that says the next post is made to *pretend* to fail (so it is not delivered), nothing real is broken, and it switches off after one use. The status line says "Simulation off. Posts are sent for real." when idle. We chose "simulation" over "sandbox" because nothing is isolated: it hits the real queue, so a sandbox label would overpromise.

## Known limits
- We moved from Resend to Brevo: Resend without a verified domain only delivers to the account owner. Brevo (300 emails/day free) sends to a list after verifying one sender, but replaces a Gmail sender address with its own domain and adds a "Sent with Brevo" footer. A real launch needs an authenticated domain.
- Telegram view counts are not available to bots (clicks are the proxy).
- Gemini model names are env-configurable and there is an automatic fallback (decision 11). The free tier allows only 15 requests a minute on the model we tested, so two people generating at once can still see a "busy" error; see [MODEL_LIMITS.md](MODEL_LIMITS.md).
- Render's free tier sleeps; the cron ping is required for on-time publishing.
- If both Telegram and Brevo are down, an alert cannot be delivered; it is still recorded and shown in the UI banner.
- The regex layer is intentionally conservative (e.g. "digestion", "gluten free" are blocked) and may reject harmless wording.

## Proof (screenshots from the live test accounts, 21 Dec 2026)
| What | Screenshot |
|---|---|
| **Email** (Brevo): the newsletter with the logo, AI picture, shop link and unsubscribe link | ![Email newsletter](docs/proof/email-newsletter.png) |
| **Telegram** channel post with AI picture, shop link, hashtags and a reaction | ![Telegram post](docs/proof/telegram-post.png) |
| **LinkedIn** post on the founder profile (connections only), published through the API, with the demo footer and a like and comment | ![LinkedIn post](docs/proof/linkedin-post.png) |
| **Failure alert by email:** the founder is told when a post fails (simulated revoked token, one for LinkedIn and one for Telegram) | ![Failure alert email](docs/proof/failure-alert-email.png) |
| **Demo shop** that every post links to (`/shop`), marked "Ordering Disabled" | ![Demo shop](docs/proof/demo-shop.png) |

Notes: the shop link in each post is the official shop address plus a click-tracking code (decision 8). The failure alerts come from the failure simulator, so they prove the alert path, not a real platform outage (see "Failure scenarios" below). The LinkedIn post on the profile shows "connections only"; a reviewer who is not a connection needs the public switch (see LinkedIn).

## Failure scenarios (from the brief's "How we'll test it")
The brief asks: schedule a post 10 minutes ahead, close the browser, and check it publishes; then check what happens when publishing fails (expired or revoked token, platform error): does anyone find out, does it retry, does it post twice?

| Scenario | How the app handles it | Unit test | Run live and recorded |
|---|---|---|---|
| Scheduled post publishes with the browser closed | Worker ticks in the backend and from cron-job.org | yes | **yes, tested live** |
| Revoked or expired token | Permanent failure: no retry, alert by Telegram DM and email, red banner, Retry button | yes | **simulated only** (alert email above) |
| Platform error (5xx or rate limit) | Transient: retries at 1, 5 and 15 minutes, then fails and alerts | yes | **simulated only**; the simulator's "server error" mode, result to confirm |
| No double posting (two workers at once) | `FOR UPDATE SKIP LOCKED` claim; Brevo idempotency key; unclear outcomes go to `needs_review` | yes | **yes, tested live** (one earlier "double email" turned out to be two of the founder's own addresses) |
| Post overdue by more than 2 hours | Marked `missed`, not posted late | yes | **yes, tested live** |

"Simulated" means the failure simulator made the next send fail on purpose. It does not prove the platforms' real error replies, which the unit tests cover with faked responses.

## Status
Code complete and unit-tested (92 backend tests: guardrails, worker idempotency/retry, error classification, LinkedIn, images, metrics, planning, reviewer; frontend lint and build pass). **Checked live:** Telegram, email through Brevo (several subscribers) and LinkedIn (posting to the founder profile, visible to connections) all publish end to end, and Cloudflare AI photos generate and attach. See "Proof" above. The simulated failure alerts were received by email and Telegram. Scheduled publishing with the browser closed, no double posting and the overdue-to-missed rule were also tested live (see "Failure scenarios"). The two failure modes are simulated only.
