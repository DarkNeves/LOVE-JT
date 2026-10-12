-- Additive catalog data only. Run once with the same deployment role used for system categories.
-- Does not alter tables, policies, user categories or previously applied migrations.
insert into public.finance_categories (code, name, type, sort_order)
values ('uber', 'Uber', 'expense', 31)
on conflict (code) where room_id is null do nothing;
