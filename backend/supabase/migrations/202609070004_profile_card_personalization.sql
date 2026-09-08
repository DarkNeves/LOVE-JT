-- Love JT: individual public profile-card personalization.
-- Apply manually in Supabase. Existing users and values are preserved.

alter table public.users
  add column if not exists profile_bio text,
  add column if not exists profile_tagline text,
  add column if not exists profile_card_style text not null default 'minimal',
  add column if not exists profile_card_color text;

do $$
begin
  alter table public.users
    add constraint users_profile_bio_length_check
      check (profile_bio is null or char_length(profile_bio) <= 240),
    add constraint users_profile_tagline_length_check
      check (profile_tagline is null or char_length(profile_tagline) <= 60),
    add constraint users_profile_card_style_check
      check (profile_card_style in ('minimal', 'romantic', 'colorful')),
    add constraint users_profile_card_color_check
      check (profile_card_color is null or profile_card_color ~ '^#[0-9A-Fa-f]{6}$');
exception when duplicate_object then null;
end $$;
