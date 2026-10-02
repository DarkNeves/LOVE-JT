-- Love JT: per-user profile gallery presentation preference.
-- Reuses the existing users preference storage; no new table or RLS policy.

alter table public.users
  add column if not exists profile_gallery_layout text not null default 'dynamic';

do $$
begin
  alter table public.users
    add constraint users_profile_gallery_layout_check
      check (profile_gallery_layout in ('dynamic', 'grid'));
exception when duplicate_object then null;
end $$;

grant update (profile_gallery_layout) on table public.users to authenticated;
