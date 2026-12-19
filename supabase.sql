-- Snowball 雲端同步資料表。在 Supabase 後台 → SQL Editor 貼上整段，按 Run 執行一次。
-- Row Level Security：每個人只能讀寫自己的那一列。
create table if not exists public.snowball_state (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  data       jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.snowball_state enable row level security;
drop policy if exists "own row" on public.snowball_state;
create policy "own row" on public.snowball_state for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
grant select, insert, update, delete on public.snowball_state to authenticated;
revoke all on public.snowball_state from anon;
