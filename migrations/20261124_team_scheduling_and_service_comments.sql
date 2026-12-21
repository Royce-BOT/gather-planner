begin;

do $$
begin
  if pg_catalog.to_regclass('public.gather_planners') is null
     or pg_catalog.to_regclass('public.gather_members') is null
     or pg_catalog.to_regprocedure('gather_private.gather_can_access(uuid,boolean)') is null
     or pg_catalog.to_regprocedure('gather_private.gather_valid_date(text)') is null then
    raise exception 'Run the Gather member approval, public view, and audit hardening migrations before team scheduling.';
  end if;
end;
$$;

create table if not exists public.gather_service_comments (
  id bigint generated always as identity primary key,
  church_id uuid not null references public.gather_planners(id) on delete cascade,
  service_id text not null check (service_id ~ '^[A-Za-z0-9_-]+$'),
  author_id uuid references auth.users(id) on delete set null,
  author_name text not null check (char_length(author_name) between 1 and 120),
  message text not null check (char_length(btrim(message)) between 1 and 2000),
  created_at timestamptz not null default pg_catalog.transaction_timestamp()
);

create index if not exists gather_service_comments_thread
  on public.gather_service_comments(church_id, service_id, created_at, id);

create or replace function gather_private.gather_set_comment_author()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.author_id is null or new.author_id is distinct from (select auth.uid()) then
    raise exception 'A signed-in team member must post the service comment.' using errcode = '42501';
  end if;
  select coalesce(nullif(pg_catalog.btrim(m.full_name), ''), nullif(pg_catalog.btrim(u.email), ''), 'Team member')
    into new.author_name
    from public.gather_members m join auth.users u on u.id = m.user_id
    where m.church_id = new.church_id and m.user_id = new.author_id
      and m.status = 'approved' and u.email_confirmed_at is not null;
  if not found then
    raise exception 'An approved, verified church member is required.' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function gather_private.gather_set_comment_author() from public, anon, authenticated;
drop trigger if exists gather_service_comment_author on public.gather_service_comments;
create trigger gather_service_comment_author before insert on public.gather_service_comments
  for each row execute function gather_private.gather_set_comment_author();

alter table public.gather_service_comments enable row level security;
alter table public.gather_service_comments force row level security;
revoke all on public.gather_service_comments from public, anon, authenticated;
grant select (id, church_id, service_id, author_name, message, created_at)
  on public.gather_service_comments to authenticated;
grant insert (church_id, service_id, author_id, message)
  on public.gather_service_comments to authenticated;
grant usage, select on sequence public.gather_service_comments_id_seq to authenticated;

drop policy if exists gather_service_comments_read on public.gather_service_comments;
create policy gather_service_comments_read on public.gather_service_comments
  for select to authenticated
  using (gather_private.gather_can_access(church_id, false));

drop policy if exists gather_service_comments_post on public.gather_service_comments;
create policy gather_service_comments_post on public.gather_service_comments
  for insert to authenticated
  with check (
    author_id = (select auth.uid())
    and gather_private.gather_can_access(church_id, false)
    and exists (
      select 1
      from public.gather_planners p
      cross join lateral pg_catalog.jsonb_array_elements(case
        when pg_catalog.jsonb_typeof(p.data->'services') = 'array' then p.data->'services'
        else '[]'::jsonb end) as service(item)
      where p.id = gather_service_comments.church_id
        and service.item->>'id' = gather_service_comments.service_id
    )
  );

-- Public visitors receive schedules only. Staffing, availability, blackout
-- dates, internal notes, and service conversations remain behind membership RLS.
create or replace function public.gather_public_planner(p_church_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce((
    select pg_catalog.jsonb_build_object(
      'services', coalesce((
        select pg_catalog.jsonb_agg(
          pg_catalog.jsonb_build_object(
            'id', s.item->'id', 'title', s.item->'title',
            'date', s.item->'date', 'time', s.item->'time',
            'theme', case when pg_catalog.jsonb_typeof(s.item->'theme') = 'string'
              then s.item->'theme' else '""'::jsonb end,
            'location', case when pg_catalog.jsonb_typeof(s.item->'public_location') = 'string'
              then s.item->'public_location' else '""'::jsonb end,
            'program', coalesce((
              select pg_catalog.jsonb_agg(
                pg_catalog.jsonb_build_object('title', i.item->'title', 'minutes', case
                  when pg_catalog.jsonb_typeof(i.item->'minutes') in ('number', 'string')
                       and (i.item->>'minutes') ~ '^[1-9][0-9]{0,2}([.]0{1,8})?$'
                    then (i.item->>'minutes')::numeric::integer else null end)
                || case when i.item->'public_assignment' = 'true'::jsonb
                              and pg_catalog.jsonb_typeof(i.item->'person') = 'string'
                  then pg_catalog.jsonb_build_object('person', i.item->'person') else '{}'::jsonb end
                order by i.ordinal
              )
              from pg_catalog.jsonb_array_elements(case
                when pg_catalog.jsonb_typeof(s.item->'program') = 'array' then s.item->'program'
                else '[]'::jsonb end) with ordinality as i(item, ordinal)
              where pg_catalog.jsonb_typeof(i.item) = 'object'
                and pg_catalog.jsonb_typeof(i.item->'title') = 'string'
                and pg_catalog.btrim(i.item->>'title') <> ''
                and case when pg_catalog.jsonb_typeof(i.item->'minutes') in ('number', 'string')
                              and (i.item->>'minutes') ~ '^[1-9][0-9]{0,2}([.]0{1,8})?$'
                  then (i.item->>'minutes')::numeric::integer <= 300 else false end
            ), '[]'::jsonb)
          ) order by s.ordinal
        )
        from (
          select source.item, source.ordinal,
            pg_catalog.row_number() over (partition by source.item->>'id' order by source.ordinal) as occurrence
          from pg_catalog.jsonb_array_elements(case
            when pg_catalog.jsonb_typeof(p.data->'services') = 'array' then p.data->'services'
            else '[]'::jsonb end) with ordinality as source(item, ordinal)
          where pg_catalog.jsonb_typeof(source.item) = 'object'
            and source.item->'is_public' = 'true'::jsonb
            and pg_catalog.jsonb_typeof(source.item->'id') = 'string'
            and (source.item->>'id') ~ '^[A-Za-z0-9_-]+$'
            and pg_catalog.jsonb_typeof(source.item->'title') = 'string'
            and pg_catalog.btrim(source.item->>'title') <> ''
            and pg_catalog.jsonb_typeof(source.item->'date') = 'string'
            and gather_private.gather_valid_date(source.item->>'date')
            and pg_catalog.jsonb_typeof(source.item->'time') = 'string'
            and (source.item->>'time') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
        ) s where s.occurrence = 1
      ), '[]'::jsonb)
    )
    from public.gather_planners p where p.id = p_church_id
  ), '{"services":[]}'::jsonb);
$$;

revoke all on function public.gather_public_planner(uuid) from public, anon, authenticated;
grant execute on function public.gather_public_planner(uuid) to anon, authenticated;
notify pgrst, 'reload schema';
commit;
