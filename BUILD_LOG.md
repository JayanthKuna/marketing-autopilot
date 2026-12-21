# BUILD_LOG

## What was built
Founder dashboard (Calendar, Studio, Activity & Insights) over a FastAPI + Supabase backend. Gemini writes posts for Telegram and email, a two-layer brand guardrail checks them, and a database-backed scheduler publishes via the official Telegram Bot API and Brevo.

## Key decisions
1. **Channels: Telegram + email (Brevo).** Both are free, need no app review, and official APIs. LinkedIn/Instagram need app review and expiring OAuth tokens, too slow for a tiny team. The channel registry (`backend/app/channels.py`) has a `publishable` flag so more channels can be added.
2. **The database is the queue.** `posts.scheduled_at` + status. A worker ticks every 30s in-process and also via `POST /internal/tick` from cron-job.org (keeps Render's free tier awake). Nothing depends on the browser.
3. **No double posting.** `claim_due_posts()` (`supabase/schema.sql`) uses `FOR UPDATE SKIP LOCKED`, so concurrent ticks never claim the same post. Email sends carry a Brevo idempotency key that stays the same across attempts (Brevo keeps keys 30 min). Any timeout after a request was sent, on either channel, goes to `needs_review` instead of being retried. Telegram has no idempotency key, so a post whose worker died mid-send becomes `needs_review` and is never auto-resent; the founder checks the channel and clicks Mark published or Retry.
4. **Failure handling.** `classify_http` splits errors: 429/5xx/connection failures are transient (retry at 1, 5, 15 min, honouring `retry_after`); 4xx (revoked token, bad chat id, bad content) are permanent and fail at once. Every final failure alerts the founder by Telegram DM and email, shows a red banner, and appears in Activity with a Retry button. Posts overdue by more than 2 hours go to `missed` instead of posting stale content. A manual Retry is a single attempt (no auto-backoff).
5. **Brand safety is a hard gate, run at generation, at approve/schedule, and again right before publish.** Layer 1 is deterministic (health claims, avoided words, "sugar-free", "baked" on non-baked products, emoji/hashtag/caps limits, competitors, customer quotes, subject length, placeholders). Layer 2 is a Gemini judge given the hard rules and product facts. The judge failing does not block publishing (layer 1 still applies) but does block auto-approval.
6. **Honest facts.** Only relevant `products.csv` rows are given to the model; it must not invent stats, offers or personal facts. Where the founder must supply a fact it writes `[FOUNDER TO CONFIRM: ...]`, which blocks approval until replaced.
7. **Approval and autopilot.** Auto-approve only for low-risk pillars, zero flags, judge ran and passed, and no price/offer language. Telegram on by default, email off. Founder story and Offers posts always need a human. "Plan my content" fills 1 Telegram post a week and 1 newsletter every 2 weeks (brand cadence), by pillar share.
8. **Performance without scraping.** Telegram's Bot API gives no view counts, so every post carries a tracked link (`/r/{code}`) and clicks are counted. Email opens, clicks and bounces arrive through token-protected Brevo webhooks (Brevo does not sign payloads). Telegram member count is snapshotted daily.
9. **Secrets server-side.** The browser talks only to Next.js; a route handler adds `X-API-Key` and proxies to FastAPI. Login is one founder password setting an httpOnly cookie, checked in `proxy.ts`.
10. **Images.** Per-generation toggle: none / AI image (Gemini image model, stored in a public Supabase bucket) / prompt for the designer. If the image model is unavailable the post silently becomes `prompt_only` and the UI shows the brief.

## LinkedIn (second extra channel)
- Publishes to a personal profile with the self-serve "Share on LinkedIn" product (`/v2/ugcPosts`, asset upload for pictures). Company-page and analytics permissions need LinkedIn approval.
- Founder connects once in Settings (OAuth). The token stays in the database, server-side. It lasts 60 days with no refresh for ordinary apps, so the app warns in the last 7 days. An expired or revoked token fails the post, alerts the founder and is not retried.
- LinkedIn has no idempotency key: an unclear outcome goes to `needs_review`. Posts are never auto-approved, and are visible to connections only unless `LINKEDIN_VISIBILITY=PUBLIC`.
- Likes and comments cannot be read with self-serve access, so only tracked link clicks are automatic.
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
- **Test audience:** at most 5 active addresses, enforced by the server; shown partly masked because testers share one login.
- **Tester guide:** the Telegram invite link and QR (read from Telegram, or `TELEGRAM_CHANNEL_INVITE_URL`), so nobody is added by hand.
- **Simulated failure:** testers cannot revoke our real tokens, so one click makes the next send fail with a server error (retried) or a revoked token (fails and alerts). It is labelled "Simulated" in the log and switches off after one use. It does not prove the platforms' real error replies, which the unit tests cover with faked responses.
- **Time picker:** scroll wheels in IST.

## Channel guidance per pillar
- The Studio shows each pillar's recommended channels and ticks them when a topic is chosen.
- Other channels get a caution, not a block: the file says "best" channels, and three of the five pillars have only one channel we can publish to.
- Off-channel drafts are written without a sales push, carry a "Channel fit" note and never auto-approve.
- AI topic suggestions were left out: the 30 supplied topics plus the founder's own are enough.

## Engagement tracking
- **Automatic:** tracked link clicks (all channels), Brevo email events, and Telegram reaction counts, which the bot reads every 5 minutes. No scraping.
- **Typed in by the founder:** LinkedIn views, likes, comments and shares (reading them needs a permission LinkedIn grants only to approved apps) and Telegram views (not available to bots).
- **Score used to rank posts:** 3 x clicks + 2 x (reactions, likes, comments, shares) + 1 x email opens. Views are left out because they would swamp the rest. Small samples are labelled as early signs.
- **Telegram members are read once a day,** on purpose: it changes slowly and we avoid needless API calls. Telegram gives only the count, not who the members are, and the count includes the bot and admins.

## Customer reviews: link check deliberately not built
- **Rule:** `brand_voice.md` bars customer names, photos or reviews without written permission, so anything that reads as a review is held. The writer is told never to produce one.
- **What you see:** when a post is held for this reason, the popup has a "Verify link" box marked *Preview, not active*. It shows where the step would sit. It sends and saves nothing, and never releases the post.
- **Why it was skipped:** Millet Mama is fictional, so it has no listings or real reviews to check against. A link alone would also prove little: not who wrote the review, and not that permission was given.
- **A real version would need:** the platform's official review API (no scraping), a match between the quoted text and the review, and a stored record of the customer's written permission.

## API limits and quotas (researched 21 Dec 2026)
We read each provider's current documentation and counted our own calls, so the design works inside free tiers. Free-tier limits can change without notice; re-check before a real launch.

### Gemini (text: writing, rewriting, brand review)
- **Model:** set by `GEMINI_TEXT_MODEL` on the server. The AI Studio dashboard for our free-tier project (21 Dec 2026) showed `gemini-3.5-flash-lite`, without grounding or context caching.
- **Quota against the 28-day peak on that dashboard:**

| Limit | Cap | Peak so far | Used |
|---|---|---|---|
| Requests per minute (RPM) | 15 | 10 | about 67% |
| Tokens per minute (TPM) | 250K | 11.1K | about 4.4% |
| Requests per day (RPD) | 500 | 46 | about 9.2% |

- **Why not `gemini-helium`:** the dashboard lists it at 5 RPM, 250K TPM and 20 RPD, which is 3x tighter per minute and 25x tighter per day. Too easy to exhaust when several testers use the app together.
- **How Google applies limits:** per Google Cloud project, not per API key, so a second key adds no capacity. Daily quotas reset at midnight Pacific time (13:30 IST in winter), not on a rolling 24 hours. Published free-tier caps are not guaranteed. On the free tier, prompts may be used to improve Google products, so we send only the made-up Millet Mama brand data from `data/`, never real customer details.
- **Calls our code makes (counted from the code):**

| Action | Gemini calls |
|---|---|
| Generate one post (write + brand review) | 2 (4 if the first draft is rejected and rewritten once) |
| Add an infographic | +2 (text + review) |
| Fix, shorten or make cheekier | 2 |
| Save edits, approve, schedule, retry | 1 each (brand review) |
| Publish (final check by the worker) | 1 |

One post that is generated, scheduled and published therefore uses about 4 calls, and up to about 8 with a rewrite. At 4 calls a post, 500 per day is roughly 125 posts a day; two channels per click is about 8 to 16 calls. The daily autopilot writes only the next 3 days, so it adds a handful.
- **The real risk is per minute, not per day.** Generating for several channels starts the writing calls at the same moment, and a busy hour has already reached 10 of 15 requests a minute. Two testers pressing Generate together can pass 15 and get HTTP 429 `RESOURCE_EXHAUSTED`. On an error the app retries up to 3 times after 2, 4 and 8 seconds, and each retry counts against the limit.
- **Advice for testers:** press Generate once and wait; if a 429 appears, wait about a minute. If the daily limit is hit, it resets at 13:30 IST. Daily use of the app stays far below 500.

### Other services
| Service | Limit (source) | How we stay inside it |
|---|---|---|
| Telegram Bot API | About 1 message per second to one chat; about 30 per second overall; bots can send files up to 50 MB (Bots FAQ). The FAQ gives no channel limit. | A few posts a day. Reactions are read every 5 minutes. 429 replies are retried after the wait Telegram asks for. |
| Cloudflare Workers AI (AI photos) | 10,000 "neurons" free per day, reset 00:00 UTC. flux-1-schnell costs 4.8 neurons per 512x512 tile plus 9.6 per step (pricing page). | We use 4 steps, so about 58 neurons for a 1024x1024 picture (our estimate, assuming that size): roughly 170 pictures a day. The founder disabled the key to save credits for the seniors' testing. Infographics use no credits. |
| Brevo email | The send API allows 1,000 requests per second and 3,600,000 per hour on every plan (API limits page). The free plan's daily sending cap could not be read from Brevo's pricing page; our earlier notes say 300 emails a day. | The test list holds at most 5 people. |
| LinkedIn (Share on LinkedIn) | 150 requests per member per day and 100,000 per app per day, counted in UTC (LinkedIn docs, page last updated Dec 2023). Access tokens last 60 days. | A post with a picture takes about 3 requests. Posts are few. |
| Supabase (free) | 500 MB database, 1 GB file storage, 50 MB per upload, 5 GB egress. A free project pauses after a week without activity (Supabase pricing). | The server touches the database every minute, so it does not pause. Uploads are capped at 3 MB. |
| Render (free web service) | 750 instance hours a month; sleeps after 15 minutes without traffic; about a minute to wake; 512 MB memory (Render docs). | One service running all month uses about 730 hours, so a second free service in the same workspace would run out. cron-job.org calls every minute so it never sleeps. |
| Vercel (Hobby) | Functions run up to 300 seconds; proxied requests time out after 120 seconds (Vercel limits page). The page gives no request-body size. | Browsers shrink pictures to 1600 px before upload, and the server refuses anything over 3 MB. |
| cron-job.org | Every minute at the fastest; no stated cap on the number of jobs; a request that takes over 30 seconds times out (FAQ). | One job, once a minute. The tick endpoint answers well inside 30 seconds. |

## Known limits
- We moved from Resend to Brevo: Resend without a verified domain only delivers to the account owner. Brevo (300/day free) sends to a list after verifying one sender, but replaces a Gmail sender address with its own domain and adds a "Sent with Brevo" footer. A real launch needs an authenticated domain.
- Telegram view counts are not available to bots (clicks are the proxy).
- Gemini model names are env-configurable. The free tier allows only 15 requests a minute on the model we tested, so two people generating at once can see a "busy" error; see "API limits and quotas".
- Render's free tier sleeps; the cron ping is required for on-time publishing.
- If both Telegram and Brevo are down, an alert cannot be delivered; it is still recorded and shown in the UI banner.
- The regex layer is intentionally conservative (e.g. "digestion", "gluten free" are blocked) and may reject harmless wording.

## Status
Code complete and unit-tested (24 tests: guardrails, worker idempotency/retry, error classification; frontend typechecks and builds). **Not yet run against real services**: that needs the Supabase, Gemini, Telegram and Brevo credentials. The end-to-end and failure scenarios in the plan still have to be exercised and their results recorded here.
