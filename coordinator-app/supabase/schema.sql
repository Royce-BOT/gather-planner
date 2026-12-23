-- Run only in the dedicated Gather Coordinator Supabase project.
-- This schema does not belong in the existing Gather project.

begin;

create table public.coordinator_workspaces (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  data jsonb not null default '{"people":[],"programs":[],"templates":[],"delegated":[]}'::jsonb,
  updated_at timestamptz not null default now(),
  constraint coordinator_data_is_object check (jsonb_typeof(data) = 'object')
);

create table public.program_requests (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.coordinator_workspaces(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 3 and 160),
  program_type text not null check (char_length(btrim(program_type)) between 2 and 80),
  ministry text not null check (char_length(btrim(ministry)) between 2 and 120),
  requester_name text not null check (char_length(btrim(requester_name)) between 2 and 120),
  requester_contact text not null check (char_length(btrim(requester_contact)) between 3 and 180),
  preferred_date date not null,
  preferred_time time,
  duration_minutes integer check (duration_minutes is null or duration_minutes between 15 and 720),
  venue text not null default '' check (char_length(venue) <= 180),
  purpose text not null check (char_length(btrim(purpose)) between 5 and 2000),
  equipment_needs text not null default '' check (char_length(equipment_needs) <= 2000),
  status text not null default 'new' check (status in ('new','needs_information','approved','scheduled','completed','declined','cancelled')),
  secretary_notes text not null default '' check (char_length(secretary_notes) <= 4000),
  scheduled_program_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint scheduled_request_has_program check (status <> 'scheduled' or scheduled_program_id is not null)
);

create index program_requests_workspace_status_date_idx
  on public.program_requests (workspace_id, status, preferred_date, created_at desc);

alter table public.coordinator_workspaces enable row level security;
alter table public.program_requests enable row level security;

revoke all on public.coordinator_workspaces from anon, authenticated;
grant select, insert, update, delete on public.coordinator_workspaces to authenticated;

create policy "Secretary owns coordinator workspace"
  on public.coordinator_workspaces
  for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

revoke all on public.program_requests from anon, authenticated;
grant insert (
  workspace_id, title, program_type, ministry, requester_name, requester_contact,
  preferred_date, preferred_time, duration_minutes, venue, purpose, equipment_needs
) on public.program_requests to anon;
grant select, insert, update, delete on public.program_requests to authenticated;

create policy "Public can submit a new program request"
  on public.program_requests
  for insert to anon, authenticated
  with check (status = 'new' and secretary_notes = '' and scheduled_program_id is null);

create policy "Secretary can read requests in their workspace"
  on public.program_requests
  for select to authenticated
  using (exists (
    select 1 from public.coordinator_workspaces workspace
    where workspace.id = program_requests.workspace_id
      and workspace.owner_id = (select auth.uid())
  ));

create policy "Secretary can update requests in their workspace"
  on public.program_requests
  for update to authenticated
  using (exists (
    select 1 from public.coordinator_workspaces workspace
    where workspace.id = program_requests.workspace_id
      and workspace.owner_id = (select auth.uid())
  ))
  with check (exists (
    select 1 from public.coordinator_workspaces workspace
    where workspace.id = program_requests.workspace_id
      and workspace.owner_id = (select auth.uid())
  ));

create policy "Secretary can remove requests in their workspace"
  on public.program_requests
  for delete to authenticated
  using (exists (
    select 1 from public.coordinator_workspaces workspace
    where workspace.id = program_requests.workspace_id
      and workspace.owner_id = (select auth.uid())
  ));

commit;
