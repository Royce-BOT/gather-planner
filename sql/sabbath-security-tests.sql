-- Local/development PostgreSQL checks; all fixtures roll back.
begin;
create function pg_temp.sabbath_assert(ok boolean, label text) returns void language plpgsql as $$
begin
  if ok is distinct from true then raise exception 'FAIL: %', label; end if;
  raise notice 'PASS: %', label;
end $$;
create function pg_temp.sabbath_denied(statement text, expected text default '42501') returns void language plpgsql as $$
declare code text;
begin
  begin execute statement; exception when others then code := sqlstate; end;
  if code is distinct from expected then raise exception 'Expected %, received %: %', expected, coalesce(code, 'success'), statement; end if;
end $$;

select pg_temp.sabbath_assert(not exists(select 1 from auth.users where id::text like 'f4000000-%'), 'Sabbath fixture IDs are unused');
insert into auth.users(id,email,email_confirmed_at) values
('f4000000-0000-4000-8000-000000000001','teacher@example.invalid',now()),
('f4000000-0000-4000-8000-000000000002','other@example.invalid',now()),
('f4000000-0000-4000-8000-000000000003','pending@example.invalid',now()),
('f4000000-0000-4000-8000-000000000004','unverified@example.invalid',null);
insert into public.gather_planners(id,name,data,version) values
('f4100000-0000-4000-8000-000000000001','Sabbath test', '{
 "services":[{"id":"service","title":"Sabbath School","date":"2026-12-05","time":"09:00","is_public":true,
 "notes":"PRIVATE PREPARATION","tech_notes":"PRIVATE TECH","public_location":"Sanctuary",
 "program":[{"title":"Opening hymn","minutes":5,"person":"PRIVATE PERSON","cue":"PRIVATE CUE","hymn_number":"10","hymn_title":"Opening hymn title","scripture":"Psalm 100"}],
 "assignments":[{"id":"slot","role":"Teacher","member_id":"teacher","status":"awaiting","class_id":"adult","class_name":"Adult"},
 {"id":"other-slot","role":"Reader","member_id":"other","status":"awaiting"}]}],
 "team":[{"id":"teacher","name":"Teacher","email":"TEACHER@example.invalid","contact":"PRIVATE CONTACT"},
 {"id":"other","name":"Other","email":"other@example.invalid"}],"songs":[],
 "program_templates":[],"lesson_quarters":[{"id":"quarter","title":"Quarter","resource":"PRIVATE RESOURCE"}]
}',10),
('f4100000-0000-4000-8000-000000000002','Other church','{"services":[],"team":[],"songs":[]}',0);
insert into public.gather_members(church_id,user_id,role,status) values
('f4100000-0000-4000-8000-000000000001','f4000000-0000-4000-8000-000000000001','viewer','approved'),
('f4100000-0000-4000-8000-000000000001','f4000000-0000-4000-8000-000000000002','viewer','approved'),
('f4100000-0000-4000-8000-000000000001','f4000000-0000-4000-8000-000000000003','viewer','pending'),
('f4100000-0000-4000-8000-000000000001','f4000000-0000-4000-8000-000000000004','viewer','pending');
create temporary table sabbath_before as select data from public.gather_planners where id='f4100000-0000-4000-8000-000000000001';

set local role anon;
select pg_temp.sabbath_denied($sql$select public.gather_respond_assignment('f4100000-0000-4000-8000-000000000001','service','slot','teacher','confirmed')$sql$);
select pg_temp.sabbath_assert(
  (public.gather_public_planner('f4100000-0000-4000-8000-000000000001')->'services'->0->'program'->0->>'hymn_number')='10'
  and (public.gather_public_planner('f4100000-0000-4000-8000-000000000001')->'services'->0->'program'->0->>'scripture')='Psalm 100'
  and public.gather_public_planner('f4100000-0000-4000-8000-000000000001')::text not like '%PRIVATE%',
  'public projection includes hymns/Scripture and excludes cues, unpublished participants, contacts, notes and lesson planning');
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','f4000000-0000-4000-8000-000000000001',true);
select pg_temp.sabbath_denied($sql$select public.gather_respond_assignment('f4100000-0000-4000-8000-000000000002','service','slot','teacher','confirmed')$sql$);
select pg_temp.sabbath_denied($sql$select public.gather_respond_assignment('f4100000-0000-4000-8000-000000000001','service','other-slot','other','confirmed')$sql$);
select pg_temp.sabbath_denied($sql$select public.gather_respond_assignment('f4100000-0000-4000-8000-000000000001','service','slot','teacher','open')$sql$, '22023');
select pg_temp.sabbath_denied($sql$select public.gather_respond_assignment('f4100000-0000-4000-8000-000000000001','deleted','slot','teacher','confirmed')$sql$, '40001');
select pg_temp.sabbath_denied($sql$select public.gather_respond_assignment('f4100000-0000-4000-8000-000000000001','service','other-slot','teacher','confirmed')$sql$, '40001');
select pg_temp.sabbath_assert(public.gather_respond_assignment('f4100000-0000-4000-8000-000000000001','service','slot','teacher','declined') = '{"version":11,"status":"declined"}'::jsonb, 'verified viewer declines own assignment');
select pg_temp.sabbath_assert(public.gather_respond_assignment('f4100000-0000-4000-8000-000000000001','service','slot','teacher','confirmed') = '{"version":12,"status":"confirmed"}'::jsonb, 'verified viewer confirms own assignment');
update public.gather_planners set data=jsonb_set(data,'{injected}','true'), version=version+1 where id='f4100000-0000-4000-8000-000000000001';
select pg_temp.sabbath_assert((select version=12 and not(data ? 'injected') from public.gather_planners where id='f4100000-0000-4000-8000-000000000001'), 'viewer still cannot update planner directly');
reset role;
select pg_temp.sabbath_assert((select data #- '{services,0,assignments,0,status}' #- '{services,0,assignments,0,responded_at}' from public.gather_planners where id='f4100000-0000-4000-8000-000000000001') = (select data #- '{services,0,assignments,0,status}' from sabbath_before), 'reply changes only one assignment’s status/timestamp and planner version');

set local role authenticated;
select set_config('request.jwt.claim.sub','f4000000-0000-4000-8000-000000000003',true);
select pg_temp.sabbath_denied($sql$select public.gather_respond_assignment('f4100000-0000-4000-8000-000000000001','service','slot','teacher','confirmed')$sql$);
select set_config('request.jwt.claim.sub','f4000000-0000-4000-8000-000000000004',true);
select pg_temp.sabbath_denied($sql$select public.gather_respond_assignment('f4100000-0000-4000-8000-000000000001','service','slot','teacher','confirmed')$sql$);
reset role;
update public.gather_members set status='revoked' where user_id='f4000000-0000-4000-8000-000000000001';
set local role authenticated;
select set_config('request.jwt.claim.sub','f4000000-0000-4000-8000-000000000001',true);
select pg_temp.sabbath_denied($sql$select public.gather_respond_assignment('f4100000-0000-4000-8000-000000000001','service','slot','teacher','confirmed')$sql$);
reset role;
update public.gather_members set status='approved' where user_id='f4000000-0000-4000-8000-000000000001';
update public.gather_planners set data=jsonb_set(data,'{team,1,email}','"teacher@example.invalid"'),version=version+1 where id='f4100000-0000-4000-8000-000000000001';
set local role authenticated;
select pg_temp.sabbath_denied($sql$select public.gather_respond_assignment('f4100000-0000-4000-8000-000000000001','service','slot','teacher','confirmed')$sql$);
reset role;
select pg_temp.sabbath_assert(true, 'anonymous, other-church, other-volunteer, invalid, stale, pending, unverified, revoked and ambiguous-email replies are denied');
rollback;
