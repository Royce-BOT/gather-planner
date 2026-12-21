-- Apply after 20261124_team_scheduling_and_service_comments.sql.
-- Additive: no planner documents, memberships, or existing versions are rewritten.
begin;
do $$ begin
  if pg_catalog.to_regprocedure('gather_private.gather_lock_church(uuid)') is null
     or pg_catalog.to_regclass('public.gather_service_comments') is null then
    raise exception 'Apply the previous Gather migrations, including team scheduling, first.';
  end if;
end $$;

-- Approved viewers may reply only to their own assignment. Ordinary planner
-- UPDATE grants/policies remain editor-only. Identity comes from auth.users,
-- never from the supplied member ID, JWT profile, or volunteer contact text.
create or replace function public.gather_respond_assignment(
  p_church_id uuid, p_service_id text, p_assignment_id text,
  p_member_id text, p_response text
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_data jsonb; v_version integer; v_service integer; v_assignment integer;
  v_email text; v_person jsonb; v_slot jsonb; v_path text[];
begin
  if p_response is null or p_response not in ('confirmed', 'declined')
     or p_service_id is null or p_assignment_id is null or p_member_id is null then
    raise exception 'Choose Accept or Decline for one assignment.' using errcode = '22023';
  end if;
  if not gather_private.gather_can_access(p_church_id, false) then
    raise exception 'An approved, verified church member is required.' using errcode = '42501';
  end if;
  -- Match the planner UPDATE lock order, then serialize with access revocations.
  select data, version into v_data, v_version from public.gather_planners
    where id = p_church_id for update;
  if not found then raise exception 'Assignment unavailable.' using errcode = '42501'; end if;
  perform gather_private.gather_lock_church(p_church_id);
  select pg_catalog.lower(pg_catalog.btrim(u.email)) into v_email
    from public.gather_members m join auth.users u on u.id = m.user_id
    where m.church_id = p_church_id and m.user_id = (select auth.uid())
      and m.status = 'approved' and u.email_confirmed_at is not null;
  if not found or v_email is null then
    raise exception 'Your church access changed. Sign in again.' using errcode = '42501';
  end if;
  if (select count(*) from pg_catalog.jsonb_array_elements(v_data->'team') p
      where pg_catalog.lower(pg_catalog.btrim(p->>'email')) = v_email) <> 1 then
    raise exception 'Ask a coordinator to link your unique Google sign-in email to your volunteer record.' using errcode = '42501';
  end if;
  select p into v_person from pg_catalog.jsonb_array_elements(v_data->'team') p
    where p->>'id' = p_member_id and pg_catalog.lower(pg_catalog.btrim(p->>'email')) = v_email;
  if not found then raise exception 'This assignment belongs to another volunteer.' using errcode = '42501'; end if;
  select (s.ordinal - 1)::integer into v_service
    from pg_catalog.jsonb_array_elements(v_data->'services') with ordinality s(item, ordinal)
    where s.item->>'id' = p_service_id;
  if v_service is null then raise exception 'This service no longer exists.' using errcode = '40001'; end if;
  select (a.ordinal - 1)::integer, a.item into v_assignment, v_slot
    from pg_catalog.jsonb_array_elements(coalesce(v_data->'services'->v_service->'assignments', '[]'::jsonb)) with ordinality a(item, ordinal)
    where a.item->>'id' = p_assignment_id;
  if v_assignment is null or v_slot->>'member_id' is distinct from p_member_id then
    raise exception 'The assignment changed. Refresh before replying.' using errcode = '40001';
  end if;
  v_path := array['services', v_service::text, 'assignments', v_assignment::text];
  v_data := pg_catalog.jsonb_set(v_data, v_path, v_slot || pg_catalog.jsonb_build_object(
    'status', p_response, 'responded_at', pg_catalog.clock_timestamp()::text));
  update public.gather_planners set data = v_data, version = v_version + 1 where id = p_church_id;
  return pg_catalog.jsonb_build_object('version', v_version + 1, 'status', p_response);
end;
$$;
revoke all on function public.gather_respond_assignment(uuid,text,text,text,text) from public, anon, authenticated;
grant execute on function public.gather_respond_assignment(uuid,text,text,text,text) to authenticated;

-- Public schedules gain only congregation-safe worship details. Cues, replies,
-- assignments, lesson planning, contacts and private notes stay excluded.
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
                || pg_catalog.jsonb_build_object(
                  'hymn_number', case when pg_catalog.jsonb_typeof(i.item->'hymn_number') = 'string' then i.item->>'hymn_number' else '' end,
                  'hymn_title', case when pg_catalog.jsonb_typeof(i.item->'hymn_title') = 'string' then i.item->>'hymn_title' else '' end,
                  'scripture', case when pg_catalog.jsonb_typeof(i.item->'scripture') = 'string' then i.item->>'scripture' else '' end)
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
