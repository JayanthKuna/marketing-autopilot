# API limits and quotas

Researched 21 Dec 2026. Linked from BUILD_LOG.md.

We read each provider's current documentation and counted our own calls, so the design works inside free tiers. Free-tier limits can change without notice; re-check before a real launch.

## Gemini (text: writing, rewriting, brand review)
- **Model:** set by `GEMINI_TEXT_MODEL` on the server. The AI Studio dashboard for our free-tier project (21 Dec 2026) showed `gemini-3.5-flash-lite`, without grounding or context caching.
- **Quota against the 28-day peak on that dashboard:**

| Limit | Cap | Peak so far | Used |
|---|---|---|---|
| Requests per minute (RPM) | 15 | 10 | about 67% |
| Tokens per minute (TPM) | 250K | 11.1K | about 4.4% |
| Requests per day (RPD) | 500 | 46 | about 9.2% |

- **Why not `gemini-helium`:** the dashboard lists it at 5 RPM, 250K TPM and 20 RPD, which is 3x tighter per minute and 25x tighter per day. Too easy to exhaust when several reviewers use the app together.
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
- **The real risk is per minute, not per day.** Generating for several channels starts the writing calls at the same moment, and a busy hour has already reached 10 of 15 requests a minute. Two reviewers pressing Generate together can pass 15 and get HTTP 429 `RESOURCE_EXHAUSTED`. Retrying a 429 only uses up more of the per-minute quota, so the app does not retry it (see below).
- **Rate-limit and overload handling in the app:** the main model is tried twice (2 s wait between tries), then the fallback `gemini-2.5-flash-lite` (`GEMINI_FALLBACK_MODEL`) twice. A 429 skips straight to the fallback with no waiting. If both fail, a 429 shows "The AI is busy right now... wait about a minute and try again"; other errors (such as a 503 "high demand") show the error text. Worst case is 2 extra calls per request.
- **Advice for reviewers:** press Generate once and wait; if a 429 appears, wait about a minute. If the daily limit is hit, it resets at 13:30 IST. Daily use of the app stays far below 500.

## Other services
| Service | Limit (source) | How we stay inside it |
|---|---|---|
| Telegram Bot API | About 1 message per second to one chat; about 30 per second overall; bots can send files up to 50 MB (Bots FAQ). The FAQ gives no channel limit. | A few posts a day. Reactions are read every 5 minutes. 429 replies are retried after the wait Telegram asks for. |
| Cloudflare Workers AI (AI photos) | 10,000 "neurons" free per day, reset 00:00 UTC. flux-1-schnell costs 4.8 neurons per 512x512 tile plus 9.6 per step (pricing page). | We use 4 steps, so about 58 neurons for a 1024x1024 picture (our estimate, assuming that size): roughly 170 pictures a day. The founder disabled the key to save credits for the seniors' testing. Infographics use no credits. |
| Brevo email | The send API allows 1,000 requests per second and 3,600,000 per hour on every plan (API limits page). The free plan allows 300 emails a day. | The test list holds at most 10 emails, so one newsletter uses at most 10 of the 300. |
| LinkedIn (Share on LinkedIn) | 150 requests per member per day and 100,000 per app per day, counted in UTC (LinkedIn docs, page last updated Dec 2023). Access tokens last 60 days. | A post with a picture takes about 3 requests. Posts are few. |
| Supabase (free) | 500 MB database, 1 GB file storage, 50 MB per upload, 5 GB egress. A free project pauses after a week without activity (Supabase pricing). | The server touches the database every minute, so it does not pause. Uploads are capped at 3 MB. |
| Render (free web service) | 750 instance hours a month; sleeps after 15 minutes without traffic; about a minute to wake; 512 MB memory (Render docs). | One service running all month uses about 730 hours, so a second free service in the same workspace would run out. cron-job.org calls every minute so it never sleeps. |
| Vercel (Hobby) | Functions run up to 300 seconds; proxied requests time out after 120 seconds (Vercel limits page). The page gives no request-body size. | Browsers shrink pictures to 1600 px before upload, and the server refuses anything over 3 MB. |
| cron-job.org | Every minute at the fastest; no stated cap on the number of jobs; a request that takes over 30 seconds times out (FAQ). | One job, once a minute. The tick endpoint answers well inside 30 seconds. |
