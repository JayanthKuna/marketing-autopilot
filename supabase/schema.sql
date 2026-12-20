-- Millet Mama Marketing Autopilot: schema. Run once in the Supabase SQL editor.
-- All access goes through the FastAPI backend with the service-role key.

create extension if not exists pgcrypto;

do $$ begin
  create type post_status as enum
    ('draft','approved','scheduled','publishing','published','failed','needs_review','missed');
exception when duplicate_object then null; end $$;

create table if not exists topics (
  id uuid primary key default gen_random_uuid(),
  code text unique,
  pillar text not null,
  topic text not null,
  times_used int not null default 0,
  last_used_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists products (
  sku text primary key,
  name text not null,
  price_inr int not null,
  pack_size text,
  key_facts text,
  sweetened_with text
);

create table if not exists posts (
  id uuid primary key default gen_random_uuid(),
  topic_id uuid references topics(id) on delete set null,
  pillar text,
  channel text not null check (channel in ('telegram','email')),
  status post_status not null default 'draft',
  subject text,                       -- email subject line
  body text not null default '',
  hashtags text[] not null default '{}',
  image_mode text not null default 'none' check (image_mode in ('none','generate','prompt_only')),
  image_prompt text,
  image_url text,
  scheduled_at timestamptz,
  auto_approved boolean not null default false,
  risk_level text not null default 'high' check (risk_level in ('low','high')),
  guardrail_report jsonb,
  attempts int not null default 0,
  next_attempt_at timestamptz,
  locked_at timestamptz,
  published_at timestamptz,
  external_id text,
  error_kind text,                    -- transient | permanent | unknown_outcome | missed
  last_error text,
  link_code text unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists posts_due_idx on posts (status, next_attempt_at);
create index if not exists posts_sched_idx on posts (scheduled_at);

create table if not exists publish_attempts (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references posts(id) on delete cascade,
  attempt_no int not null,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  outcome text not null default 'started',   -- started | success | transient | permanent
  http_status int,
  error text,
  response jsonb
);
create index if not exists attempts_post_idx on publish_attempts (post_id, attempt_no);

create table if not exists subscribers (
  id uuid primary key default gen_random_uuid(),
  email text unique not null,
  name text,
  active boolean not null default true,
  unsubscribe_token text not null default encode(gen_random_bytes(16),'hex'),
  created_at timestamptz not null default now()
);

create table if not exists metrics_events (
  id uuid primary key default gen_random_uuid(),
  post_id uuid references posts(id) on delete cascade,
  type text not null,   -- delivered | opened | clicked | bounced | complained | link_click | subscribers
  value numeric not null default 1,
  meta jsonb,
  ts timestamptz not null default now()
);
create index if not exists metrics_post_idx on metrics_events (post_id, type);

create table if not exists alerts (
  id uuid primary key default gen_random_uuid(),
  post_id uuid references posts(id) on delete set null,
  kind text not null,
  message text,
  sent_via text,
  ok boolean not null default false,
  acknowledged boolean not null default false,
  ts timestamptz not null default now()
);

create table if not exists settings (
  id int primary key default 1 check (id = 1),
  auto_approve_telegram boolean not null default true,
  auto_approve_email boolean not null default false,
  missed_window_hours int not null default 2,
  telegram_max_per_week int not null default 1,
  email_min_days_between int not null default 14
);
insert into settings (id) values (1) on conflict do nothing;

-- Atomic claim: only one worker can move a due post to 'publishing'.
-- Also recovers posts whose worker died mid-send: they go to needs_review, never auto-resent.
create or replace function claim_due_posts(batch_size int default 5, stale_minutes int default 5)
returns setof posts
language plpgsql as $$
begin
  update posts set status = 'needs_review', error_kind = 'unknown_outcome',
         last_error = 'Worker stopped mid-publish; outcome unknown. Check the channel, then Mark published or Retry.',
         locked_at = null, updated_at = now()
   where status = 'publishing' and locked_at < now() - make_interval(mins => stale_minutes);

  return query
  with due as (
    select id from posts
     where status = 'scheduled'
       and coalesce(next_attempt_at, scheduled_at) <= now()
     order by coalesce(next_attempt_at, scheduled_at)
     limit batch_size
     for update skip locked
  )
  update posts p
     set status = 'publishing', locked_at = now(), attempts = p.attempts + 1, updated_at = now()
    from due where p.id = due.id
  returning p.*;
end $$;

-- Public bucket for generated images (URLs must be fetchable by Telegram and email clients).
insert into storage.buckets (id, name, public) values ('post-images','post-images', true)
on conflict (id) do nothing;

-- Lock every table: row-level security with no policies means only the backend's secret key can read or write.
alter table topics enable row level security;
alter table products enable row level security;
alter table posts enable row level security;
alter table publish_attempts enable row level security;
alter table subscribers enable row level security;
alter table metrics_events enable row level security;
alter table alerts enable row level security;
alter table settings enable row level security;
