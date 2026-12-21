-- Telegram member count: one row per channel per IST day, overwritten by each sync that day.
create table if not exists member_counts (
  chat_id text not null,
  day date not null,
  value integer not null,
  synced_at timestamptz not null default now(),
  primary key (chat_id, day)
);
alter table member_counts enable row level security;
