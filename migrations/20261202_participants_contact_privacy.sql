-- Apply after 20261201_sabbath_workflow.sql, before deploying this client.
-- No existing planner JSON, contact values, IDs or versions are rewritten.
begin;
do $$ begin
  if pg_catalog.to_regprocedure('public.gather_respond_assignment(uuid,text,text,text,text)') is null then
    raise exception 'Apply the Sabbath workflow migration before contact privacy.';
  end if;
end $$;

-- An incomplete viewer export must never replace complete stored records,
-- including when an older editor client attempts the restore directly.
alter table public.gather_planners drop constraint if exists gather_no_redacted_restore;
alter table public.gather_planners add constraint gather_no_redacted_restore
  check (data->'contacts_redacted' is distinct from 'true'::jsonb) not valid;

create or replace function gather_private.gather_redact_contacts(p_value jsonb)
returns jsonb language plpgsql immutable set search_path = '' as $$
declare v_result jsonb;
begin
  if pg_catalog.jsonb_typeof(p_value) = 'object' then
    select coalesce(pg_catalog.jsonb_object_agg(e.key, gather_private.gather_redact_contacts(e.value)), '{}'::jsonb)
      into v_result from pg_catalog.jsonb_each(p_value) e
      where pg_catalog.lower(e.key) not in ('contact','phone','phone_number','contact_number','mobile','telephone');
    return v_result;
  elsif pg_catalog.jsonb_typeof(p_value) = 'array' then
    select coalesce(pg_catalog.jsonb_agg(gather_private.gather_redact_contacts(e.value) order by e.ordinal), '[]'::jsonb)
      into v_result from pg_catalog.jsonb_array_elements(p_value) with ordinality e(value, ordinal);
    return v_result;
  end if;
  return p_value;
end;
$$;
revoke all on function gather_private.gather_redact_contacts(jsonb) from public, anon, authenticated;

-- Return one role-appropriate snapshot. A viewer never downloads contact fields,
-- including legacy/nested contact fields that could otherwise enter a backup.
create or replace function public.gather_read_planner(p_church_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_data jsonb; v_version integer; v_role text;
begin
  select p.data, p.version, m.role into v_data, v_version, v_role
    from public.gather_planners p
    join public.gather_members m on m.church_id = p.id
    join auth.users u on u.id = m.user_id
    where p.id = p_church_id and m.user_id = (select auth.uid())
      and m.status = 'approved' and m.role in ('admin','editor','viewer')
      and u.email_confirmed_at is not null;
  if not found then
    raise exception 'An approved, verified church member is required.' using errcode = '42501';
  end if;
  if v_role = 'viewer' then
    v_data := gather_private.gather_redact_contacts(v_data) || '{"contacts_redacted":true}'::jsonb;
  end if;
  return pg_catalog.jsonb_build_object('data', v_data, 'version', v_version);
end;
$$;
revoke all on function public.gather_read_planner(uuid) from public, anon, authenticated;
grant execute on function public.gather_read_planner(uuid) to authenticated;

-- Remove every permissive raw-read path, including an old ALL policy if present.
do $$ declare v_policy record; begin
  for v_policy in select policyname from pg_catalog.pg_policies
    where schemaname = 'public' and tablename = 'gather_planners' and cmd in ('SELECT','ALL')
  loop execute pg_catalog.format('drop policy %I on public.gather_planners', v_policy.policyname); end loop;
end $$;
create policy "Gather editors read full planner" on public.gather_planners
  for select to authenticated using (gather_private.gather_can_access(id, true));

-- Viewer comments must not depend on a direct SELECT of the now-restricted row.
create or replace function gather_private.gather_service_exists(p_church_id uuid, p_service_id text)
returns boolean language sql stable security definer set search_path = '' as $$
  select gather_private.gather_can_access(p_church_id, false) and exists (
    select 1 from public.gather_planners p
    cross join lateral pg_catalog.jsonb_array_elements(case
      when pg_catalog.jsonb_typeof(p.data->'services') = 'array' then p.data->'services'
      else '[]'::jsonb end) s(item)
    where p.id = p_church_id and s.item->>'id' = p_service_id
  );
$$;
revoke all on function gather_private.gather_service_exists(uuid,text) from public, anon, authenticated;
grant execute on function gather_private.gather_service_exists(uuid,text) to authenticated;
drop policy if exists gather_service_comments_post on public.gather_service_comments;
create policy gather_service_comments_post on public.gather_service_comments
  for insert to authenticated with check (
    author_id = (select auth.uid()) and gather_private.gather_can_access(church_id, false)
    and gather_private.gather_service_exists(church_id, service_id)
  );

notify pgrst, 'reload schema';
commit;
