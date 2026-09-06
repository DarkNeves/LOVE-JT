-- Love JT: couple-owned Home foundation.
-- Run this once in the Supabase SQL editor before using posts or shared notes.

create extension if not exists pgcrypto;

alter table public.room
  add column if not exists relationship_start_date date;

-- Preserve existing anniversary data while moving the shared source of truth
-- to the couple room. user_1 wins only when both legacy values differ.
update public.room as r
set relationship_start_date = coalesce(
  (select u.anniversary_date::date from public.users u where u.user_id = r.user_1),
  (select u.anniversary_date::date from public.users u where u.user_id = r.user_2)
)
where r.relationship_start_date is null;

create table if not exists public.couple_posts (
  id uuid primary key default gen_random_uuid(),
  room_id text not null references public.room(room_id) on delete cascade,
  author_user_id text not null references public.users(user_id) on delete restrict,
  caption text not null check (char_length(btrim(caption)) between 1 and 2000),
  media_url text not null check (media_url ~ '^https://'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists couple_posts_room_created_idx
  on public.couple_posts (room_id, created_at desc);

create table if not exists public.couple_notes (
  id uuid primary key default gen_random_uuid(),
  room_id text not null unique references public.room(room_id) on delete cascade,
  author_user_id text not null references public.users(user_id) on delete restrict,
  message text not null check (char_length(btrim(message)) between 1 and 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Supabase Realtime ignores duplicate additions, so this block is safe to rerun.
do $$
begin
  alter publication supabase_realtime add table public.couple_posts;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.couple_notes;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.events;
exception when duplicate_object then null;
end $$;
