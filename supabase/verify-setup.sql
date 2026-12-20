-- Run after all migrations and seed.sql in a fresh development database.
-- These checks read data only; they do not reset or modify the database.
begin;
set transaction read only;

do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'profiles', 'floors', 'rooms', 'timetables', 'bookings',
    'map_nodes', 'map_edges', 'qr_checkpoints'
  ] loop
    if not exists (
      select 1 from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relname = table_name
        and c.relkind = 'r' and c.relrowsecurity
    ) then
      raise exception 'Missing table or disabled RLS: %', table_name;
    end if;

    if not exists (
      select 1 from pg_policies p
      where p.schemaname = 'public' and p.tablename = table_name
    ) then
      raise exception 'Missing RLS policies: %', table_name;
    end if;
  end loop;

  if (select count(*) from public.floors) <> 6 then
    raise exception 'Expected exactly six seeded floors';
  end if;
  if exists (
    select 1 from public.floors
    where block not in ('Blok A', 'Blok B') or level not in (0, 2, 3)
      or name is distinct from case level
        when 0 then 'Aras Bawah' when 2 then 'Aras Dua' when 3 then 'Aras Tiga'
      end
  ) then
    raise exception 'Unexpected floor block, level, or label';
  end if;

  if (select count(*) from public.rooms) <> 45 then
    raise exception 'Expected exactly 45 confirmed rooms';
  end if;
  if exists (
    select 1 from public.rooms r
    left join public.floors f on f.id = r.floor_id
    where f.id is null or r.block is distinct from f.block
      or nullif(btrim(r.name_ms), '') is null
      or nullif(btrim(r.name_en), '') is null
      or r.code in ('MM7', 'MM8', 'MS1')
  ) then
    raise exception 'Invalid room directory data or floor assignment';
  end if;

  if not exists (select 1 from public.timetables) then
    raise exception 'Semester timetable seed is missing';
  end if;
  if exists (
    select 1 from public.timetables t
    left join public.rooms r on r.id = t.room_id
    where r.id is null
  ) then
    raise exception 'Timetable references a missing room';
  end if;

  raise notice 'PASS: fresh database directory, timetable presence, RLS settings, and policy presence';
end;
$$;

rollback;
