-- Add structured shared notes without removing the legacy message field.
alter table public.couple_notes
  add column if not exists title text,
  add column if not exists description text;

update public.couple_notes
set
  title = 'Recado para nós',
  description = coalesce(description, message)
where title is null or btrim(title) = '';

alter table public.couple_notes
  alter column title set not null;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'couple_notes_title_length') then
    alter table public.couple_notes
      add constraint couple_notes_title_length check (char_length(btrim(title)) between 1 and 120);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'couple_notes_description_length') then
    alter table public.couple_notes
      add constraint couple_notes_description_length check (description is null or char_length(description) <= 500);
  end if;
end $$;
