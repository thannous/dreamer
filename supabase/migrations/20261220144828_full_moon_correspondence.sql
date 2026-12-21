-- Keep existing letters and their service-only access. A deleted letter takes its reply with it.
alter table public.moon_letters
  drop constraint moon_letters_body_check,
  add constraint moon_letters_body_check check (body is null or char_length(body) between 1 and 9000),
  add column reply text check (reply is null or char_length(reply) between 1 and 1200);
