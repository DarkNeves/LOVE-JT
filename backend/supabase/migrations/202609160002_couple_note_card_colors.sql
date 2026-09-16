-- Love JT: optional shared-note card appearance.
-- Null values preserve the existing theme-driven presentation.

alter table public.couple_notes
  add column if not exists card_background_color text,
  add column if not exists card_text_color text;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'couple_notes_card_background_color_hex'
      and conrelid = 'public.couple_notes'::regclass
  ) then
    alter table public.couple_notes
      add constraint couple_notes_card_background_color_hex
      check (
        card_background_color is null
        or card_background_color ~ '^#[0-9A-Fa-f]{6}$'
      );
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conname = 'couple_notes_card_text_color_allowed'
      and conrelid = 'public.couple_notes'::regclass
  ) then
    alter table public.couple_notes
      add constraint couple_notes_card_text_color_allowed
      check (card_text_color is null or card_text_color in ('white', 'black'));
  end if;
end $$;
