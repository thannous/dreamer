-- One aggregate row per Monday, no event log or personal join key.
create table analytics_private.noctalia_first_week (
  week date primary key check (extract(isodow from week) = 1),
  opened bigint not null default 0,
  saved bigint not null default 0,
  offer bigint not null default 0,
  checkout bigint not null default 0,
  plus bigint not null default 0,
  returned bigint not null default 0
);
alter table analytics_private.noctalia_first_week enable row level security;
revoke all on analytics_private.noctalia_first_week from public, anon, authenticated, service_role;

create function public.count_noctalia_first_week(p_week date, p_step text)
returns void language plpgsql security definer set search_path = '' as $$
declare today date := (now() at time zone 'UTC')::date;
begin
  if p_week is null or p_week not between today-13 and today or extract(isodow from p_week) <> 1
     or p_step is null or p_step not in ('opened','saved','offer','checkout','plus','returned') then
    raise exception 'invalid counter';
  end if;
  insert into analytics_private.noctalia_first_week as w
    (week, opened, saved, offer, checkout, plus, returned)
  values (p_week, (p_step='opened')::int, (p_step='saved')::int, (p_step='offer')::int,
    (p_step='checkout')::int, (p_step='plus')::int, (p_step='returned')::int)
  on conflict (week) do update set
    opened=w.opened+excluded.opened, saved=w.saved+excluded.saved, offer=w.offer+excluded.offer,
    checkout=w.checkout+excluded.checkout, plus=w.plus+excluded.plus, returned=w.returned+excluded.returned;
  delete from analytics_private.noctalia_first_week where week < today-65;
end;
$$;
revoke all on function public.count_noctalia_first_week(date,text) from public, anon, authenticated;
grant execute on function public.count_noctalia_first_week(date,text) to service_role;

-- Suppress both a small result and its small complement. Do not recover a
-- suppressed parent by publishing downstream results. Return is a side branch.
create view analytics_private.noctalia_journey_report as
with cohorts as (
  select *, saved >= 10 and opened-saved >= 10 as show_saved
  from analytics_private.noctalia_first_week
  where week+6 between (now() at time zone 'UTC')::date-58 and (now() at time zone 'UTC')::date-9
    and opened >= 10 and opened >= saved and saved >= offer and offer >= checkout
    and checkout >= plus and saved >= returned
), visibility as (
  select *, show_saved and offer >= 10 and saved-offer >= 10 as show_offer
  from cohorts
)
select '4.3.0'::text as version, 'production'::text as channel, week as start, week+6 as "end", opened,
  case when show_saved then saved end as saved,
  case when show_offer then offer end as offer,
  case when show_offer and checkout >= 10 and offer-checkout >= 10 then checkout end as checkout,
  case when show_offer and offer-checkout >= 10 and plus >= 10 and checkout-plus >= 10 then plus end as plus,
  case when show_saved and returned >= 10 and saved-returned >= 10 then returned end as returned
from visibility;
revoke all on analytics_private.noctalia_journey_report from public, anon, authenticated;
grant select on analytics_private.noctalia_journey_report to service_role;
