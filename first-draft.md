# CLAUDE.md — Millet Mama Marketing Autopilot

## 1. Project Overview
Build **Millet Mama Marketing Autopilot**, an end-to-end marketing operations app for a 6-person Pune millet-snack startup. A founder must be able to view a month-at-a-glance content calendar, generate on-brand multi-channel content from `data/`, approve or auto-approve posts, schedule them to publish automatically with the browser closed, and monitor delivery/failures/performance.

## 2. Tech Stack & Architecture
- **Backend:** Python 3.12+, FastAPI, Uvicorn, Pydantic v2, APScheduler (`AsyncIOScheduler`), `supabase-py`, `httpx`, `resend`, `google-genai` (or `openai`).
- **Database:** Supabase (PostgreSQL). All DB writes/reads go through the FastAPI backend using `SUPABASE_SERVICE_ROLE_KEY`. **Never expose Supabase service keys or publishing API keys to the frontend.**
- **Frontend:** Next.js (App Router, TypeScript, Tailwind CSS). Communicates exclusively with FastAPI via `NEXT_PUBLIC_API_URL`.
- **Real Publishing Channels (Official APIs):**
  1. **Email Newsletter:** Resend API (`POST /emails`) to test subscriber list.
  2. **Telegram Channel:** Telegram Bot API (`sendMessage`) to a test channel.

## 3. Repository Layout
```text
.
├── CLAUDE.md
├── BUILD_LOG.md                 # Engineering decisions, API blockers, architecture notes
├── data/                        # PROVIDED INPUTS (Read-only! Never modify)
│   ├── company_profile.md
│   ├── brand_voice.md
│   ├── content_pillars.csv
│   ├── topics.csv
│   └── products.csv
├── supabase/
│   └── schema.sql               # Tables, enums, indexes, and atomic claim RPC
├── backend/
│   ├── .env.example
│   ├── requirements.txt
│   ├── app/
│   │   ├── main.py              # FastAPI app + APScheduler lifespan startup/shutdown
│   │   ├── config.py            # Pydantic Settings (loads .env)
│   │   ├── db.py                # Supabase client singleton
│   │   ├── models.py            # Pydantic request/response schemas
│   │   ├── services/
│   │   │   ├── brand_context.py # Loads & caches data/* files
│   │   │   ├── generator.py     # LLM multi-channel content generator (JSON output)
│   │   │   ├── guardrails.py    # 2-layer compliance gate (Regex + LLM Judge)
│   │   │   ├── publishers/
│   │   │   │   ├── base.py      # Abstract Publisher + PublishResult/PublishError
│   │   │   │   ├── email_resend.py
│   │   │   │   └── telegram_bot.py
│   │   │   ├── alerts.py        # Founder failure notification (Email/Telegram)
│   │   │   └── worker.py        # Background scheduler loop (runs every 30s)
│   │   └── routers/
│   │       ├── topics.py
│   │       ├── posts.py
│   │       ├── generate.py
│   │       └── analytics.py
│   └── tests/
│       ├── test_guardrails.py
│       └── test_worker_idempotency.py
└── frontend/
    ├── .env.local.example
    ├── package.json
    └── src/
        ├── lib/api.ts           # Typed fetch wrapper for FastAPI
        ├── types/index.ts
        ├── app/
        │   ├── layout.tsx       # Top nav: Calendar | Studio | Activity & Analytics
        │   ├── page.tsx         # Month/Week Calendar view
        │   ├── studio/page.tsx  # Topic picker, AI generate, Guardrail UI, Approve/Schedule
        │   └── activity/page.tsx# Publish logs, error inspection, Retry button, Metrics
        └── components/