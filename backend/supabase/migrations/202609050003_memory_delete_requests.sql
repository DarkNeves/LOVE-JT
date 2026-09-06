alter table public.couple_posts
  add column if not exists cloudinary_public_id text;

create table if not exists public.couple_post_delete_requests (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.couple_posts(id) on delete cascade,
  room_id text not null references public.room(room_id) on delete cascade,
  requested_by text not null references public.users(user_id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  responded_by text references public.users(user_id) on delete set null,
  created_at timestamptz not null default now(),
  responded_at timestamptz
);

create unique index if not exists couple_post_delete_requests_one_pending_idx
  on public.couple_post_delete_requests (post_id)
  where status = 'pending';

create index if not exists couple_post_delete_requests_room_status_idx
  on public.couple_post_delete_requests (room_id, status);

do $$
begin
  alter publication supabase_realtime add table public.couple_post_delete_requests;
exception when duplicate_object then null;
end $$;
