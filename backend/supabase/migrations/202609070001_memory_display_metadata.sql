alter table public.couple_posts
  add column if not exists display_aspect_ratio text,
  add column if not exists frame_position_x smallint not null default 50,
  add column if not exists frame_position_y smallint not null default 50,
  add column if not exists frame_zoom numeric(4, 2) not null default 1.00,
  add column if not exists moment_date date;

alter table public.couple_posts
  drop constraint if exists couple_posts_display_aspect_ratio_check,
  add constraint couple_posts_display_aspect_ratio_check
    check (display_aspect_ratio is null or display_aspect_ratio in ('1:1', '3:4', '4:3', '9:16', '16:9')),
  drop constraint if exists couple_posts_frame_position_x_check,
  add constraint couple_posts_frame_position_x_check
    check (frame_position_x between 0 and 100),
  drop constraint if exists couple_posts_frame_position_y_check,
  add constraint couple_posts_frame_position_y_check
    check (frame_position_y between 0 and 100),
  drop constraint if exists couple_posts_frame_zoom_check,
  add constraint couple_posts_frame_zoom_check
    check (frame_zoom between 1.00 and 3.00);
