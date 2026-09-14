-- Love JT: per-user general application background color.
-- Apply manually in Supabase. Existing users receive the white default.

alter table public.users
  add column if not exists app_background_color text not null default '#FFFFFF';

do $$
begin
  alter table public.users
    add constraint users_app_background_color_check
      check (app_background_color ~ '^#[0-9A-Fa-f]{6}$');
exception when duplicate_object then null;
end $$;
