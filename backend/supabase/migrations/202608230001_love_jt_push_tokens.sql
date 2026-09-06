-- Love JT: isolated Expo push-token storage.
-- Apply manually after expo-notifications is added to the native app.

create extension if not exists pgcrypto;

create table if not exists public.user_push_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references public.users(user_id) on delete cascade,
  expo_push_token text not null unique,
  platform text not null check (platform in ('android', 'ios')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists user_push_tokens_user_idx
  on public.user_push_tokens (user_id);

-- Device tokens are server-only credentials. The backend service role bypasses RLS;
-- no frontend Supabase client may read or write this table directly.
alter table public.user_push_tokens enable row level security;
revoke all on table public.user_push_tokens from anon, authenticated;
grant select, insert, update, delete on table public.user_push_tokens to service_role;
