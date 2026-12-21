-- Synthetic local/development fixtures only. Everything rolls back.
begin;
create function pg_temp.contact_assert(ok boolean, label text) returns void language plpgsql as $$
begin
  if ok is distinct from true then raise exception 'FAIL: %', label; end if;
  raise notice 'PASS: %', label;
end $$;
create function pg_temp.contact_denied(statement text, expected text default '42501') returns void language plpgsql as $$
declare code text;
begin
  begin execute statement; exception when others then code := sqlstate; end;
  if code is distinct from expected then raise exception 'Expected %, received %: %', expected, coalesce(code,'success'), statement; end if;
end $$;
select pg_temp.contact_assert(not exists(select 1 from auth.users where id::text like 'f5000000-%'), 'privacy fixture IDs unused');
insert into auth.users(id,email,email_confirmed_at) values
('f5000000-0000-4000-8000-000000000001','privacy-admin@example.invalid',now()),
('f5000000-0000-4000-8000-000000000002','privacy-editor@example.invalid',now()),
('f5000000-0000-4000-8000-000000000003','privacy-viewer@example.invalid',now()),
('f5000000-0000-4000-8000-000000000004','privacy-pending@example.invalid',now()),
('f5000000-0000-4000-8000-000000000005','privacy-unverified@example.invalid',null);
insert into public.gather_planners(id,name,data,version) values
('f5100000-0000-4000-8000-000000000001','Privacy church','{
 "services":[{"id":"service","title":"Divine Worship","date":"2026-12-05","time":"10:30","program":[],
   "assignments":[{"id":"speaker","role":"Speaker","member_id":"participant","status":"awaiting"}]}],
 "team":[{"id":"volunteer","name":"Volunteer","contact":"PHONE_CANARY_1","phone":"PHONE_CANARY_2"},
   {"id":"participant","name":"Participant","person_type":"participant","serving_roles":"Speaker, Prayer leader",
     "email":"privacy-viewer@example.invalid","contact":"PHONE_CANARY_3","phone_number":"PHONE_CANARY_4"}],
 "songs":[],"legacy":{"mobile":"PHONE_CANARY_5","items":[{"telephone":"PHONE_CANARY_6","contact_number":"PHONE_CANARY_7","keep":"retained"}]}
}',7),
('f5100000-0000-4000-8000-000000000002','Other church','{"services":[],"team":[],"songs":[]}',0);
insert into public.gather_members(church_id,user_id,role,status,full_name) values
('f5100000-0000-4000-8000-000000000001','f5000000-0000-4000-8000-000000000001','admin','approved','Admin'),
('f5100000-0000-4000-8000-000000000001','f5000000-0000-4000-8000-000000000002','editor','approved','Editor'),
('f5100000-0000-4000-8000-000000000001','f5000000-0000-4000-8000-000000000003','viewer','approved','Participant'),
('f5100000-0000-4000-8000-000000000001','f5000000-0000-4000-8000-000000000004','viewer','pending','Pending'),
('f5100000-0000-4000-8000-000000000001','f5000000-0000-4000-8000-000000000005','viewer','pending','Unverified');

set local role anon;
select pg_temp.contact_denied($q$select public.gather_read_planner('f5100000-0000-4000-8000-000000000001')$q$);
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','f5000000-0000-4000-8000-000000000003',true);
select pg_temp.contact_assert((select count(*) = 0 from public.gather_planners), 'viewer cannot read raw planner JSON, including contacts, through the table API');
select pg_temp.contact_assert(public.gather_read_planner('f5100000-0000-4000-8000-000000000001')::text not like '%PHONE_CANARY%', 'viewer response excludes every designated contact field, including nested legacy fields');
select pg_temp.contact_assert(public.gather_read_planner('f5100000-0000-4000-8000-000000000001')->'data'->'contacts_redacted' = 'true'::jsonb, 'viewer data is marked as a redacted export');
select pg_temp.contact_assert(public.gather_read_planner('f5100000-0000-4000-8000-000000000001')->'data'->'team'->1->>'serving_roles' = 'Speaker, Prayer leader', 'participant role capabilities remain readable');
select pg_temp.contact_assert(public.gather_read_planner('f5100000-0000-4000-8000-000000000001')->'data'->'legacy'->'items'->0->>'keep' = 'retained', 'redaction preserves unrelated legacy content and array order');
select pg_temp.contact_denied($q$select public.gather_read_planner('f5100000-0000-4000-8000-000000000002')$q$);
select pg_temp.contact_denied($q$select gather_private.gather_redact_contacts('{}')$q$);
insert into public.gather_service_comments(church_id,service_id,author_id,message)
  values ('f5100000-0000-4000-8000-000000000001','service','f5000000-0000-4000-8000-000000000003','Viewer comment still works');
select pg_temp.contact_assert((select count(*)=1 from public.gather_service_comments where service_id='service' and message='Viewer comment still works'), 'viewer comments still work without raw planner access');
select pg_temp.contact_assert(public.gather_respond_assignment('f5100000-0000-4000-8000-000000000001','service','speaker','participant','confirmed')->>'status' = 'confirmed', 'participant confirms the same assignment through viewer sign-in');
select pg_temp.contact_assert((public.gather_read_planner('f5100000-0000-4000-8000-000000000001')->>'version')::integer = 8, 'confirmation increments the shared version while contact data stays hidden');
reset role;
update auth.users set email_confirmed_at=null where id='f5000000-0000-4000-8000-000000000003';
set local role authenticated;
select pg_temp.contact_denied($q$select public.gather_read_planner('f5100000-0000-4000-8000-000000000001')$q$);
reset role;
update auth.users set email_confirmed_at=now() where id='f5000000-0000-4000-8000-000000000003';
select pg_temp.contact_assert(true, 'approved membership cannot bypass removed email verification');

set local role authenticated;
select set_config('request.jwt.claim.sub','f5000000-0000-4000-8000-000000000001',true);
select pg_temp.contact_assert((select data->'team'->0->>'contact' = 'PHONE_CANARY_1' from public.gather_planners where id='f5100000-0000-4000-8000-000000000001'), 'admin retains raw contact access');
select pg_temp.contact_assert(public.gather_read_planner('f5100000-0000-4000-8000-000000000001')->'data'->'team'->1->>'contact' = 'PHONE_CANARY_3', 'admin read RPC retains participant contacts');
select set_config('request.jwt.claim.sub','f5000000-0000-4000-8000-000000000002',true);
select pg_temp.contact_assert((select data->'team'->0->>'phone' = 'PHONE_CANARY_2' from public.gather_planners where id='f5100000-0000-4000-8000-000000000001'), 'editor retains raw contact access');
select pg_temp.contact_assert(public.gather_read_planner('f5100000-0000-4000-8000-000000000001')->'data'->'team'->1->>'phone_number' = 'PHONE_CANARY_4', 'editor read RPC retains participant contacts');
update public.gather_planners set data=jsonb_set(data,'{team,1,contact}','"PHONE_CANARY_UPDATED"'),version=version+1 where id='f5100000-0000-4000-8000-000000000001' and version=8;
select pg_temp.contact_assert((public.gather_read_planner('f5100000-0000-4000-8000-000000000001')->>'version')::integer = 9, 'editor can update contact numbers with optimistic locking');
select pg_temp.contact_denied($q$update public.gather_planners set data=jsonb_set(data,'{contacts_redacted}','true'),version=version+1 where id='f5100000-0000-4000-8000-000000000001'$q$, '23514');
select pg_temp.contact_assert((public.gather_read_planner('f5100000-0000-4000-8000-000000000001')->>'version')::integer = 9, 'database rejects incomplete viewer restores without changing contact data or version');
reset role;
update public.gather_members set role='viewer' where user_id='f5000000-0000-4000-8000-000000000002';
set local role authenticated;
select pg_temp.contact_assert(public.gather_read_planner('f5100000-0000-4000-8000-000000000001')::text not like '%PHONE_CANARY%', 'demoted editor receives a redacted snapshot without any data rewrite');
select pg_temp.contact_assert((select count(*)=0 from public.gather_planners), 'demoted editor loses raw contact access');
select set_config('request.jwt.claim.sub','f5000000-0000-4000-8000-000000000004',true);
select pg_temp.contact_denied($q$select public.gather_read_planner('f5100000-0000-4000-8000-000000000001')$q$);
select set_config('request.jwt.claim.sub','f5000000-0000-4000-8000-000000000005',true);
select pg_temp.contact_denied($q$select public.gather_read_planner('f5100000-0000-4000-8000-000000000001')$q$);
reset role;
update public.gather_members set status='revoked' where user_id='f5000000-0000-4000-8000-000000000003';
set local role authenticated;
select set_config('request.jwt.claim.sub','f5000000-0000-4000-8000-000000000003',true);
select pg_temp.contact_denied($q$select public.gather_read_planner('f5100000-0000-4000-8000-000000000001')$q$);
reset role;
select pg_temp.contact_assert(true, 'anonymous, cross-church, pending, unverified and revoked reads are denied');
rollback;
