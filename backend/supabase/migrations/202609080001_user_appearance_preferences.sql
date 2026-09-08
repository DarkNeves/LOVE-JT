-- Love JT: per-user appearance preferences.
-- Apply manually in Supabase. Existing users and values are preserved.

alter table public.users
  add column if not exists appearance_mode text,
  add column if not exists primary_theme text,
  add column if not exists custom_primary_color text,
  add column if not exists home_relationship_card_filled boolean;

do $$
begin
  alter table public.users
    add constraint users_appearance_mode_check
      check (appearance_mode in ('light', 'dark', 'system')),
    add constraint users_primary_theme_check
      check (primary_theme in ('wine', 'pink', 'purple', 'blue', 'green', 'coral', 'lavender', 'red', 'deep-blue', 'custom')),
    add constraint users_custom_primary_color_check
      check (custom_primary_color is null or custom_primary_color ~ '^#[0-9A-Fa-f]{6}$');
exception when duplicate_object then null;
end $$;
