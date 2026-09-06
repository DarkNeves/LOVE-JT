create table if not exists public.couple_post_interactions (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.couple_posts(id) on delete cascade,
  user_id text not null references public.users(user_id) on delete cascade,
  liked boolean not null default false,
  favorited boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint couple_post_interactions_post_user_key unique (post_id, user_id)
);
