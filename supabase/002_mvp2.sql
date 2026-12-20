-- MVP 2. Run once in the Supabase SQL editor, after schema.sql. Safe to run again.

alter table posts drop constraint if exists posts_channel_check;
alter table posts add constraint posts_channel_check check (channel in ('telegram','email','linkedin'));

alter table posts drop constraint if exists posts_image_mode_check;
alter table posts add constraint posts_image_mode_check
  check (image_mode in ('none','generate','prompt_only','upload','infographic'));

-- One suggested post per channel per day.
create table if not exists plan_slots (
  id uuid primary key default gen_random_uuid(),
  slot_date date not null,
  channel text not null check (channel in ('telegram','email','linkedin')),
  topic_id uuid references topics(id) on delete set null,
  status text not null default 'suggested' check (status in ('suggested','drafted','skipped')),
  outside_best_channel boolean not null default false,
  post_id uuid references posts(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (slot_date, channel)
);

-- OAuth tokens (LinkedIn). Only the backend's service key can read them.
create table if not exists connections (
  provider text primary key,
  access_token text not null,
  expires_at timestamptz,
  account_urn text,
  account_name text,
  updated_at timestamptz not null default now()
);

alter table plan_slots enable row level security;
alter table connections enable row level security;
