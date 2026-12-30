-- Exam Duty Manager: tables, security, history and the atomic save function.
-- Every row belongs to a college, so more colleges can be added later without changing the structure.

create table public.colleges (
  id uuid primary key default gen_random_uuid(),
  name text not null, code text not null unique, rev bigint not null default 0, created_at timestamptz not null default now()
);

create table public.departments (
  id uuid primary key default gen_random_uuid(), college_id uuid not null references public.colleges on delete cascade,
  code text not null, name text not null, extra jsonb not null default '{}', created_at timestamptz not null default now()
);
create table public.designations (
  id uuid primary key default gen_random_uuid(), college_id uuid not null references public.colleges on delete cascade,
  name text not null, share numeric not null default 1 check (share >= 0), rank int not null default 1, extra jsonb not null default '{}', created_at timestamptz not null default now()
);
create table public.people (
  id uuid primary key default gen_random_uuid(), college_id uuid not null references public.colleges on delete cascade,
  code text not null, name text not null, email text, phone text,
  department_id uuid references public.departments on delete set null, designation_id uuid references public.designations on delete set null,
  staff_type text not null default 'teaching', gender text, joined_on date, left_on date, active boolean not null default true,
  tags text[] not null default '{}', subject_ids uuid[] not null default '{}', weekly_off int[] not null default '{7}',
  work_start time, work_end time, opening_balance numeric not null default 0, prefs jsonb not null default '{}', extra jsonb not null default '{}',
  created_at timestamptz not null default now(), unique (college_id, code)
);
create table public.profiles (
  id uuid primary key references auth.users on delete cascade, college_id uuid not null references public.colleges on delete cascade,
  role text not null default 'faculty', person_id uuid references public.people on delete set null,
  name text not null default '', email text not null default '', active boolean not null default true, must_change boolean not null default false,
  created_at timestamptz not null default now()
);
create table public.settings (
  id uuid primary key default gen_random_uuid(), college_id uuid not null references public.colleges on delete cascade,
  key text not null, value jsonb not null, updated_at timestamptz not null default now(), unique (college_id, key)
);
create table public.subjects (
  id uuid primary key default gen_random_uuid(), college_id uuid not null references public.colleges on delete cascade,
  code text not null, name text not null, department_id uuid references public.departments on delete set null, semester int, extra jsonb not null default '{}', created_at timestamptz not null default now()
);
create table public.groups (
  id uuid primary key default gen_random_uuid(), college_id uuid not null references public.colleges on delete cascade,
  name text not null, department_id uuid references public.departments on delete set null, semester int, strength int not null default 0 check (strength >= 0), extra jsonb not null default '{}', created_at timestamptz not null default now()
);
create table public.rooms (
  id uuid primary key default gen_random_uuid(), college_id uuid not null references public.colleges on delete cascade,
  code text not null, building text, floor text, capacity int not null default 30 check (capacity >= 0), sort int not null default 0, active boolean not null default true, extra jsonb not null default '{}', created_at timestamptz not null default now()
);
create table public.timetable (
  id uuid primary key default gen_random_uuid(), college_id uuid not null references public.colleges on delete cascade,
  person_id uuid not null references public.people on delete cascade, day int not null check (day between 1 and 7), start_time time not null, end_time time not null check (end_time > start_time),
  subject_id uuid references public.subjects on delete set null, group_id uuid references public.groups on delete set null, room text, valid_from date, valid_to date, created_at timestamptz not null default now()
);
create table public.holidays (
  id uuid primary key default gen_random_uuid(), college_id uuid not null references public.colleges on delete cascade,
  from_date date not null, to_date date not null check (to_date >= from_date), name text not null, kind text not null default 'holiday' check (kind in ('holiday','vacation')), created_at timestamptz not null default now()
);
create table public.absences (
  id uuid primary key default gen_random_uuid(), college_id uuid not null references public.colleges on delete cascade,
  person_id uuid not null references public.people on delete cascade, category text not null check (category in ('leave','external','exemption','preference')), kind text not null,
  from_date date not null, to_date date not null check (to_date >= from_date), from_time time, to_time time, reason text, ref text,
  status text not null default 'requested' check (status in ('requested','approved','rejected','cancelled')), step int not null default 0,
  decided_by text, decided_at timestamptz, decide_note text, created_at timestamptz not null default now()
);
create table public.relations (
  id uuid primary key default gen_random_uuid(), college_id uuid not null references public.colleges on delete cascade,
  person_id uuid not null references public.people on delete cascade, group_id uuid not null references public.groups on delete cascade, note text, created_at timestamptz not null default now()
);
create table public.exams (
  id uuid primary key default gen_random_uuid(), college_id uuid not null references public.colleges on delete cascade,
  name text not null, kind text not null default 'other', status text not null default 'draft' check (status in ('draft','review','published','closed','archived')),
  start_date date not null, end_date date not null check (end_date >= start_date), room_mode text not null default 'named' check (room_mode in ('named','draw')),
  class_policy text not null default 'running' check (class_policy in ('running','suspended','semesters')), suspended_semesters int[] not null default '{}',
  published_at timestamptz, result jsonb, notes text, extra jsonb not null default '{}', created_at timestamptz not null default now()
);
create table public.sessions (
  id uuid primary key default gen_random_uuid(), college_id uuid not null references public.colleges on delete cascade,
  exam_id uuid not null references public.exams on delete cascade, date date not null, start_time time not null, end_time time not null check (end_time > start_time), label text not null default '',
  status text not null default 'scheduled' check (status in ('scheduled','cancelled')), drawn_at timestamptz, drawn_by text, checkin_code text, created_at timestamptz not null default now()
);
create table public.papers (
  id uuid primary key default gen_random_uuid(), college_id uuid not null references public.colleges on delete cascade,
  session_id uuid not null references public.sessions on delete cascade, subject_id uuid references public.subjects on delete set null, group_id uuid references public.groups on delete set null,
  students int not null default 0 check (students >= 0), created_at timestamptz not null default now()
);
create table public.blocks (
  id uuid primary key default gen_random_uuid(), college_id uuid not null references public.colleges on delete cascade,
  session_id uuid not null references public.sessions on delete cascade, room_id uuid references public.rooms on delete set null, label text not null, students int not null default 0,
  paper_ids uuid[] not null default '{}', extra_minutes int not null default 0, note text, created_at timestamptz not null default now()
);
create table public.duties (
  id uuid primary key default gen_random_uuid(), college_id uuid not null references public.colleges on delete cascade,
  exam_id uuid not null references public.exams on delete cascade, session_id uuid not null references public.sessions on delete cascade, block_id uuid references public.blocks on delete set null,
  duty_key text not null, idx int not null default 0, person_id uuid references public.people on delete set null, pinned boolean not null default false,
  status text not null default 'open' check (status in ('open','assigned','confirmed','declined')), why text, override_reason text, decline_reason text, points numeric not null default 1,
  assigned_at timestamptz, confirmed_at timestamptz, attendance text check (attendance in ('present','late','absent')), attended_at timestamptz,
  flags jsonb not null default '{}', history jsonb not null default '[]', created_at timestamptz not null default now()
);
create table public.rules (
  id uuid primary key default gen_random_uuid(), college_id uuid not null references public.colleges on delete cascade,
  key text not null, title text, strength text not null check (strength in ('block','approval','warn','prefer','off')), value jsonb not null default '{}', weight numeric not null default 5,
  scope jsonb not null default '{}', from_date date, to_date date, enabled boolean not null default true, note text, sort int not null default 0, custom jsonb, created_at timestamptz not null default now()
);
create table public.swaps (
  id uuid primary key default gen_random_uuid(), college_id uuid not null references public.colleges on delete cascade,
  duty_id uuid not null references public.duties on delete cascade, from_person uuid not null references public.people on delete cascade, to_person uuid not null references public.people on delete cascade,
  other_duty_id uuid references public.duties on delete set null, reason text, status text not null default 'requested' check (status in ('requested','accepted','approved','rejected','cancelled')), decide_note text, created_at timestamptz not null default now()
);
create table public.offers (
  id uuid primary key default gen_random_uuid(), college_id uuid not null references public.colleges on delete cascade,
  duty_id uuid not null references public.duties on delete cascade, person_id uuid not null references public.people on delete cascade,
  status text not null default 'offered' check (status in ('offered','accepted','declined','expired')), expires_at timestamptz not null, created_at timestamptz not null default now()
);
create table public.covers (
  id uuid primary key default gen_random_uuid(), college_id uuid not null references public.colleges on delete cascade,
  duty_id uuid not null references public.duties on delete cascade, period_id uuid not null references public.timetable on delete cascade, date date not null,
  person_id uuid not null references public.people on delete cascade, created_at timestamptz not null default now()
);
create table public.notices (
  id uuid primary key default gen_random_uuid(), college_id uuid not null references public.colleges on delete cascade,
  person_id uuid references public.people on delete cascade, profile_id uuid references public.profiles on delete cascade,
  kind text not null, title text not null, body text not null default '', data jsonb not null default '{}', push text not null default 'none', read_at timestamptz, created_at timestamptz not null default now()
);
create table public.devices (
  id uuid primary key default gen_random_uuid(), profile_id uuid not null default auth.uid() references public.profiles on delete cascade,
  token text not null unique, platform text not null default 'android', seen_at timestamptz not null default now()
);
create table public.audit (
  id bigint generated always as identity primary key, college_id uuid not null references public.colleges on delete cascade,
  at timestamptz not null default now(), actor uuid, actor_name text, tbl text not null, row_id uuid, action text not null, before jsonb, after jsonb
);
-- Server-only values: setup code, clock key, Firebase key. No policy at all means no signed-in user can ever read them.
create table public.app_secrets (key text primary key, value text not null, updated_at timestamptz not null default now());

create index on public.people (college_id); create index on public.people (department_id); create index on public.people (designation_id);
create index on public.profiles (college_id); create index on public.profiles (person_id);
create index on public.departments (college_id); create index on public.designations (college_id);
create index on public.subjects (college_id); create index on public.subjects (department_id);
create index on public.groups (college_id); create index on public.groups (department_id); create index on public.rooms (college_id);
create index on public.timetable (college_id); create index on public.timetable (person_id); create index on public.timetable (subject_id); create index on public.timetable (group_id);
create index on public.holidays (college_id); create index on public.absences (college_id, status); create index on public.absences (person_id);
create index on public.relations (college_id); create index on public.relations (person_id); create index on public.relations (group_id);
create index on public.exams (college_id, end_date); create index on public.sessions (college_id); create index on public.sessions (exam_id);
create index on public.papers (college_id); create index on public.papers (session_id); create index on public.papers (subject_id); create index on public.papers (group_id);
create index on public.blocks (college_id); create index on public.blocks (session_id); create index on public.blocks (room_id);
create index on public.duties (college_id); create index on public.duties (exam_id); create index on public.duties (session_id); create index on public.duties (block_id); create index on public.duties (person_id);
create index on public.rules (college_id);
create index on public.swaps (college_id); create index on public.swaps (duty_id); create index on public.swaps (other_duty_id); create index on public.swaps (from_person); create index on public.swaps (to_person);
create index on public.offers (college_id); create index on public.offers (duty_id); create index on public.offers (person_id);
create index on public.covers (college_id); create index on public.covers (duty_id); create index on public.covers (period_id); create index on public.covers (person_id);
create index on public.notices (college_id); create index on public.notices (person_id, created_at desc); create index on public.notices (profile_id, created_at desc);
create index on public.devices (profile_id); create index on public.audit (college_id, at desc);

/* ---------- who is asking ---------- */
create schema if not exists private;
grant usage on schema private to authenticated, service_role;

create function private.my_college() returns uuid language sql stable security definer set search_path = '' as
$$ select college_id from public.profiles where id = (select auth.uid()) and active $$;
create function private.my_person() returns uuid language sql stable security definer set search_path = '' as
$$ select person_id from public.profiles where id = (select auth.uid()) and active $$;
create function private.my_role() returns text language sql stable security definer set search_path = '' as
$$ select role from public.profiles where id = (select auth.uid()) and active $$;

create function private.can(perm text) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles p
    left join public.settings s on s.college_id = p.college_id and s.key = 'roles'
    where p.id = (select auth.uid()) and p.active
      and (p.role = 'controller' or coalesce(s.value -> p.role -> 'can', '[]'::jsonb) ?| array[perm, '*'])
  ) $$;

-- Like can(), but a department role only reaches people in its own department.
create function private.can_for(perm text, pid uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select private.can(perm) and (
    coalesce((select s.value -> p.role ->> 'scope' from public.profiles p join public.settings s on s.college_id = p.college_id and s.key = 'roles' where p.id = (select auth.uid())), '') <> 'department'
    or (select department_id from public.people where id = pid) is not distinct from (select department_id from public.people where id = private.my_person())
  ) $$;
create function private.exam_open(eid uuid) returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.exams where id = eid and college_id = private.my_college() and status in ('published','closed')) $$;
create function private.block_open(sid uuid) returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.sessions s join public.exams e on e.id = s.exam_id where s.id = sid and e.college_id = private.my_college() and e.status in ('published','closed') and (e.room_mode = 'named' or s.drawn_at is not null)) $$;
grant execute on all functions in schema private to authenticated, service_role;

/* ---------- row-level security ---------- */
do $$ declare t text; begin
  foreach t in array array['colleges','departments','designations','people','profiles','settings','subjects','groups','rooms','timetable','holidays','absences','relations','exams','sessions','papers','blocks','duties','rules','swaps','offers','covers','notices','devices','audit','app_secrets'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
  -- New rows take the caller's own college, so the apps never send it.
  foreach t in array array['departments','designations','people','settings','subjects','groups','rooms','timetable','holidays','relations','exams','sessions','papers','blocks','rules'] loop
    execute format('alter table public.%I alter column college_id set default private.my_college()', t);
  end loop;
  -- Lists that everyone in the college may read
  foreach t in array array['departments','designations','subjects','groups','rooms','holidays'] loop
    execute format('create policy read on public.%I for select to authenticated using (college_id = (select private.my_college()))', t);
    execute format('create policy add on public.%I for insert to authenticated with check (college_id = (select private.my_college()) and (select private.can(''records.edit'')))', t);
    execute format('create policy edit on public.%I for update to authenticated using (college_id = (select private.my_college()) and (select private.can(''records.edit''))) with check (college_id = (select private.my_college()))', t);
    execute format('create policy remove on public.%I for delete to authenticated using (college_id = (select private.my_college()) and (select private.can(''records.edit'')))', t);
  end loop;
  foreach t in array array['people','timetable','relations'] loop
    execute format('create policy add on public.%I for insert to authenticated with check (college_id = (select private.my_college()) and (select private.can(''records.edit'')))', t);
    execute format('create policy edit on public.%I for update to authenticated using (college_id = (select private.my_college()) and (select private.can(''records.edit''))) with check (college_id = (select private.my_college()))', t);
    execute format('create policy remove on public.%I for delete to authenticated using (college_id = (select private.my_college()) and (select private.can(''records.edit'')))', t);
  end loop;
  foreach t in array array['sessions','papers','blocks'] loop
    execute format('create policy add on public.%I for insert to authenticated with check (college_id = (select private.my_college()) and (select private.can(''exams.edit'')))', t);
    execute format('create policy edit on public.%I for update to authenticated using (college_id = (select private.my_college()) and (select private.can(''exams.edit''))) with check (college_id = (select private.my_college()))', t);
    execute format('create policy remove on public.%I for delete to authenticated using (college_id = (select private.my_college()) and (select private.can(''exams.edit'')))', t);
  end loop;
end $$;

create policy read on public.colleges for select to authenticated using (id = (select private.my_college()));
create policy edit on public.colleges for update to authenticated using (id = (select private.my_college()) and (select private.can('customise'))) with check (id = (select private.my_college()));
revoke update on public.colleges from authenticated; grant update (name, code) on public.colleges to authenticated;

create policy read on public.people for select to authenticated using (college_id = (select private.my_college()) and ((select private.can('people.view')) or id = (select private.my_person())));
create policy read on public.timetable for select to authenticated using (college_id = (select private.my_college()) and ((select private.can('people.view')) or person_id = (select private.my_person())));
create policy read on public.relations for select to authenticated using (college_id = (select private.my_college()) and ((select private.can('duties.assign')) or (select private.can('records.edit')) or person_id = (select private.my_person())));

create policy read on public.profiles for select to authenticated using (id = (select auth.uid()) or (college_id = (select private.my_college()) and (select private.can('accounts'))));

create policy read on public.settings for select to authenticated using (college_id = (select private.my_college()));
-- Roles decide what everyone may do, so only the controller can change them.
create policy add on public.settings for insert to authenticated with check (college_id = (select private.my_college()) and (select private.can('customise')) and (key <> 'roles' or (select private.my_role()) = 'controller'));
create policy edit on public.settings for update to authenticated using (college_id = (select private.my_college()) and (select private.can('customise')) and (key <> 'roles' or (select private.my_role()) = 'controller')) with check (college_id = (select private.my_college()) and (key <> 'roles' or (select private.my_role()) = 'controller'));

create policy read on public.rules for select to authenticated using (college_id = (select private.my_college()) and ((select private.can('duties.view')) or (select private.can('rules')) or not (scope ? 'person_id')));
create policy add on public.rules for insert to authenticated with check (college_id = (select private.my_college()) and (select private.can('rules')));
create policy edit on public.rules for update to authenticated using (college_id = (select private.my_college()) and (select private.can('rules'))) with check (college_id = (select private.my_college()));
create policy remove on public.rules for delete to authenticated using (college_id = (select private.my_college()) and (select private.can('rules')));

create policy read on public.exams for select to authenticated using (college_id = (select private.my_college()) and ((select private.can('exams.view')) or status in ('published','closed')));
create policy add on public.exams for insert to authenticated with check (college_id = (select private.my_college()) and (select private.can('exams.edit')) and status = 'draft');
create policy edit on public.exams for update to authenticated using (college_id = (select private.my_college()) and (select private.can('exams.edit'))) with check (college_id = (select private.my_college()));
-- Publishing and results only change through the checked service.
revoke update on public.exams from authenticated; grant update (name, kind, start_date, end_date, room_mode, class_policy, suspended_semesters, notes, extra) on public.exams to authenticated;
revoke update on public.sessions from authenticated; grant update (label, date, start_time, end_time) on public.sessions to authenticated;
-- The check-in code must be read in the control room, never from a phone, so the column itself is closed.
revoke select on public.sessions from authenticated;
grant select (id, college_id, exam_id, date, start_time, end_time, label, status, drawn_at, drawn_by, created_at) on public.sessions to authenticated;

create policy read on public.sessions for select to authenticated using (college_id = (select private.my_college()) and ((select private.can('exams.view')) or (select private.can('examday')) or (select private.can('draw')) or private.exam_open(exam_id)));
create policy read on public.papers for select to authenticated using (college_id = (select private.my_college()) and ((select private.can('exams.view')) or (select private.can('duties.view'))));
create policy read on public.blocks for select to authenticated using (college_id = (select private.my_college()) and ((select private.can('exams.view')) or (select private.can('duties.view')) or (select private.can('draw')) or private.block_open(session_id)));
create policy read on public.duties for select to authenticated using (college_id = (select private.my_college()) and ((select private.can('duties.view')) or (person_id = (select private.my_person()) and private.exam_open(exam_id))));

-- Private reasons stay with the person and whoever decides.
create policy read on public.absences for select to authenticated using (college_id = (select private.my_college()) and (person_id = (select private.my_person()) or private.can_for('leave.decide', person_id)));
create policy read on public.swaps for select to authenticated using (college_id = (select private.my_college()) and (from_person = (select private.my_person()) or to_person = (select private.my_person()) or private.can_for('requests', from_person)));
create policy read on public.offers for select to authenticated using (college_id = (select private.my_college()) and (person_id = (select private.my_person()) or (select private.can('duties.assign'))));
create policy read on public.covers for select to authenticated using (college_id = (select private.my_college()) and (person_id = (select private.my_person()) or (select private.can('duties.view'))));

create policy read on public.notices for select to authenticated using (person_id = (select private.my_person()) or profile_id = (select auth.uid()));
create policy edit on public.notices for update to authenticated using (person_id = (select private.my_person()) or profile_id = (select auth.uid())) with check (person_id = (select private.my_person()) or profile_id = (select auth.uid()));
revoke update on public.notices from authenticated; grant update (read_at) on public.notices to authenticated;

create policy mine on public.devices for all to authenticated using (profile_id = (select auth.uid())) with check (profile_id = (select auth.uid()));
create policy read on public.audit for select to authenticated using (college_id = (select private.my_college()) and (select private.can('history')));

revoke all on public.app_secrets from authenticated;
revoke insert, update, delete on public.audit, public.duties, public.swaps, public.offers, public.covers, public.absences, public.profiles from authenticated;
revoke insert, delete on public.notices, public.colleges from authenticated;
revoke truncate on all tables in schema public from authenticated;

/* ---------- change history ---------- */
create function private.audit_row() returns trigger language plpgsql security definer set search_path = '' as $$
declare o jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end; n jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  who uuid := coalesce(nullif(current_setting('app.actor', true), '')::uuid, auth.uid()); nm text := nullif(current_setting('app.actor_name', true), ''); cid uuid := coalesce(n, o) ->> 'college_id';
begin
  if tg_op = 'UPDATE' then
    select jsonb_object_agg(k, o -> k), jsonb_object_agg(k, n -> k) into o, n from jsonb_object_keys(n) k where o -> k is distinct from n -> k and k not in ('flags','history','updated_at');
    if n is null then return null; end if;
    -- A setting is only recognisable by its key, so keep it next to the change.
    if tg_table_name = 'settings' then o := o || jsonb_build_object('key', old.key); n := n || jsonb_build_object('key', new.key); end if;
  end if;
  -- When a whole college is removed there is nothing left to attach history to.
  if not exists (select 1 from public.colleges where id = cid) then return null; end if;
  insert into public.audit (college_id, actor, actor_name, tbl, row_id, action, before, after)
  values (cid, who, coalesce(nm, (select name from public.profiles where id = who), 'System'), tg_table_name, coalesce(new.id, old.id), lower(tg_op), o, n);
  return null;
end $$;
do $$ declare t text; begin
  foreach t in array array['departments','designations','people','profiles','settings','subjects','groups','rooms','timetable','holidays','absences','relations','exams','sessions','papers','blocks','duties','rules','swaps','covers'] loop
    execute format('create trigger audit after insert or update or delete on public.%I for each row execute function private.audit_row()', t);
  end loop;
end $$;

/* ---------- loading ---------- */
-- Everything the caller may see, in one trip. It runs as the caller, so row-level security applies to every table.
create function public.my_snapshot() returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare res jsonb; t text; part jsonb; since date := current_date - 400;
begin
  if private.my_college() is null then return null; end if;
  select jsonb_build_object('rev', c.rev, 'college', jsonb_build_object('id', c.id, 'name', c.name, 'code', c.code)) into res from public.colleges c where c.id = private.my_college();
  foreach t in array array['departments','designations','people','subjects','groups','rooms','timetable','holidays','relations','rules','swaps','offers','covers'] loop
    execute format('select coalesce(jsonb_agg(to_jsonb(x) - ''college_id''), ''[]'') from public.%I x', t) into part;
    res := res || jsonb_build_object(t, part);
  end loop;
  res := res || jsonb_build_object(
    'settings', (select coalesce(jsonb_object_agg(key, value), '{}') from public.settings),
    'absences', (select coalesce(jsonb_agg(to_jsonb(x) - 'college_id'), '[]') from public.absences x where to_date >= since),
    'exams', (select coalesce(jsonb_agg(to_jsonb(x) - 'college_id'), '[]') from public.exams x where end_date >= since),
    'sessions', private.visible_sessions(),
    'papers', (select coalesce(jsonb_agg(to_jsonb(x) - 'college_id'), '[]') from public.papers x where session_id in (select id from public.sessions where date >= since)),
    'blocks', (select coalesce(jsonb_agg(to_jsonb(x) - 'college_id'), '[]') from public.blocks x where session_id in (select id from public.sessions where date >= since)),
    'duties', (select coalesce(jsonb_agg(to_jsonb(x) - 'college_id'), '[]') from public.duties x where session_id in (select id from public.sessions where date >= since)),
    'notices', (select coalesce(jsonb_agg(to_jsonb(x) - 'college_id'), '[]') from (select * from public.notices order by created_at desc limit 100) x),
    'profiles', (select coalesce(jsonb_agg(to_jsonb(x) - 'college_id'), '[]') from public.profiles x));
  return res || jsonb_build_object('directory', private.directory(), 'contacts', private.duty_contacts(), 'blackout', private.staff_away(), 'sample', private.sample_loaded());
end $$;

create function private.visible_sessions() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(case when private.can('examday') then to_jsonb(x) - 'college_id' else to_jsonb(x) - 'college_id' - 'checkin_code' end), '[]')
  from public.sessions x where college_id = private.my_college() and date >= current_date - 400
    and (private.can('exams.view') or private.can('examday') or private.can('draw') or private.exam_open(exam_id)) $$;
-- Names and departments only, so people can find each other for a swap.
create function private.directory() returns jsonb language sql stable security definer set search_path = '' as
$$ select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'code', code, 'department_id', department_id, 'designation_id', designation_id) order by name), '[]') from public.people where college_id = private.my_college() and active $$;
-- The senior supervisors of sessions where the caller has a duty.
create function private.duty_contacts() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('session_id', d.session_id, 'name', p.name, 'phone', p.phone)), '[]')
  from public.duties d join public.people p on p.id = d.person_id join public.exams e on e.id = d.exam_id
  where d.duty_key = 'senior' and e.status in ('published','closed') and d.college_id = private.my_college()
    and d.session_id in (select session_id from public.duties where person_id = private.my_person()) $$;
-- Absences without the reason, for people who assign duties but do not decide leave.
create function private.staff_away() returns jsonb language sql stable security definer set search_path = '' as $$
  select case when private.can('duties.assign') or private.can('duties.view') then coalesce((
    select jsonb_agg(jsonb_build_object('id', id, 'person_id', person_id, 'category', category, 'kind', case when category = 'exemption' then 'exempt' else kind end, 'from_date', from_date, 'to_date', to_date, 'from_time', from_time, 'to_time', to_time, 'status', status, 'step', step))
    from public.absences where college_id = private.my_college() and status in ('requested','approved') and to_date >= current_date - 400), '[]') else '[]' end $$;

-- The same picture for the server, without row-level security. Only the service role may call it.
create function public.api_snapshot(p_college uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare res jsonb; t text; part jsonb; since date := current_date - 400;
begin
  select jsonb_build_object('rev', c.rev, 'college', jsonb_build_object('id', c.id, 'name', c.name, 'code', c.code)) into res from public.colleges c where c.id = p_college;
  if res is null then return null; end if;
  foreach t in array array['departments','designations','people','subjects','groups','rooms','timetable','holidays','relations','rules','covers','profiles'] loop
    execute format('select coalesce(jsonb_agg(to_jsonb(x) - ''college_id''), ''[]'') from public.%I x where college_id = $1', t) into part using p_college;
    res := res || jsonb_build_object(t, part);
  end loop;
  foreach t in array array['swaps','offers'] loop
    execute format('select coalesce(jsonb_agg(to_jsonb(x) - ''college_id''), ''[]'') from public.%I x where college_id = $1 and created_at > now() - interval ''120 days''', t) into part using p_college;
    res := res || jsonb_build_object(t, part);
  end loop;
  return res || jsonb_build_object('notices', '[]'::jsonb,
    'settings', (select coalesce(jsonb_object_agg(key, value), '{}') from public.settings where college_id = p_college),
    'absences', (select coalesce(jsonb_agg(to_jsonb(x) - 'college_id'), '[]') from public.absences x where college_id = p_college and to_date >= since),
    'exams', (select coalesce(jsonb_agg(to_jsonb(x) - 'college_id'), '[]') from public.exams x where college_id = p_college and end_date >= since),
    'sessions', (select coalesce(jsonb_agg(to_jsonb(x) - 'college_id'), '[]') from public.sessions x where college_id = p_college and date >= since),
    'papers', (select coalesce(jsonb_agg(to_jsonb(x) - 'college_id'), '[]') from public.papers x join public.sessions s on s.id = x.session_id where x.college_id = p_college and s.date >= since),
    'blocks', (select coalesce(jsonb_agg(to_jsonb(x) - 'college_id'), '[]') from public.blocks x join public.sessions s on s.id = x.session_id where x.college_id = p_college and s.date >= since),
    'duties', (select coalesce(jsonb_agg(to_jsonb(x) - 'college_id'), '[]') from public.duties x join public.sessions s on s.id = x.session_id where x.college_id = p_college and s.date >= since));
end $$;

/* ---------- saving ---------- */
-- All or nothing. The college row is locked and its revision compared, so two admins can never overwrite each other.
create function public.api_apply(p_college uuid, p_rev bigint, p_ops jsonb, p_actor uuid, p_name text) returns bigint language plpgsql security definer set search_path = '' as $$
declare cur bigint; o jsonb; v jsonb; t text; cols text; n int;
begin
  select rev into cur from public.colleges where id = p_college for update;
  if cur is null then raise exception 'no such college'; end if;
  if cur <> p_rev then raise exception 'stale' using errcode = 'P0409'; end if;
  perform set_config('app.actor', coalesce(p_actor::text, ''), true), set_config('app.actor_name', coalesce(p_name, ''), true);
  for o in select * from jsonb_array_elements(p_ops) loop
    t := o ->> 't';
    if t <> all (array['exams','sessions','blocks','duties','people','absences','swaps','offers','covers','notices']) then raise exception 'table % is not allowed', t; end if;
    if o ->> 'op' = 'delete' then
      execute format('delete from public.%I where id = $1 and college_id = $2', t) using (o ->> 'id')::uuid, p_college;
      continue;
    end if;
    v := (o -> 'v') - 'college_id' - 'created_at';
    if o ->> 'op' = 'update' then v := v - 'id'; end if;
    select string_agg(format('%I', a.attname), ', ') into cols from pg_catalog.pg_attribute a
      where a.attrelid = format('public.%I', t)::regclass and a.attnum > 0 and not a.attisdropped and v ? a.attname;
    if cols is null then continue; end if;
    if o ->> 'op' = 'insert' then
      execute format('insert into public.%I (college_id, %s) select $2, %s from jsonb_populate_record(null::public.%I, $1)', t, cols, cols, t) using v, p_college;
    else
      execute format('update public.%I x set (%s) = (select %s from jsonb_populate_record(null::public.%I, $1)) where x.id = $2 and x.college_id = $3', t, cols, cols, t) using v, (o ->> 'id')::uuid, p_college;
      get diagnostics n = row_count;
      if n = 0 then raise exception 'stale' using errcode = 'P0409'; end if;
    end if;
  end loop;
  update public.colleges set rev = rev + 1 where id = p_college;
  return cur + 1;
end $$;

-- Load starting lists or sample data. Sample rows are remembered so that exactly those rows can be removed again.
create function public.api_seed(p_college uuid, p_data jsonb, p_sample boolean) returns void language plpgsql security definer set search_path = '' as $$
declare t text; cols text; ids jsonb := '{}'; begin
  perform set_config('app.actor_name', case when p_sample then 'Sample data' else 'Setup' end, true);
  foreach t in array array['departments','designations','subjects','groups','rooms','people','timetable','holidays','absences','relations','exams','sessions','papers','rules','settings'] loop
    if jsonb_typeof(p_data -> t) is distinct from 'array' or jsonb_array_length(p_data -> t) = 0 then continue; end if;
    select string_agg(format('%I', a.attname), ', ') into cols from pg_catalog.pg_attribute a
      where a.attrelid = format('public.%I', t)::regclass and a.attnum > 0 and not a.attisdropped and a.attname not in ('college_id', 'created_at')
        and exists (select 1 from jsonb_array_elements(p_data -> t) e where e ? a.attname);
    execute format('insert into public.%I (college_id, %s) select $1, %s from jsonb_populate_recordset(null::public.%I, $2)', t, cols, cols, t) using p_college, p_data -> t;
    ids := ids || jsonb_build_object(t, (select jsonb_agg(e -> 'id') from jsonb_array_elements(p_data -> t) e));
  end loop;
  if p_sample then insert into public.app_secrets (key, value) values ('sample:' || p_college, ids::text) on conflict (key) do update set value = excluded.value, updated_at = now(); end if;
  update public.colleges set rev = rev + 1 where id = p_college;
end $$;
create function public.api_unseed(p_college uuid) returns void language plpgsql security definer set search_path = '' as $$
declare t text; ids jsonb; begin
  select value::jsonb into ids from public.app_secrets where key = 'sample:' || p_college;
  if ids is null then return; end if;
  perform set_config('app.actor_name', 'Sample data', true);
  foreach t in array array['exams','timetable','absences','relations','holidays','people','rooms','groups','subjects','designations','departments'] loop
    execute format('delete from public.%I where college_id = $1 and id in (select jsonb_array_elements_text($2)::uuid)', t) using p_college, coalesce(ids -> t, '[]');
  end loop;
  delete from public.app_secrets where key = 'sample:' || p_college;
  update public.colleges set rev = rev + 1 where id = p_college;
end $$;
create function private.sample_loaded() returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.app_secrets where key = 'sample:' || private.my_college()) $$;

-- Is there an exam controller yet? The sign-in page uses this to offer first-time setup.
create function public.setup_needed() returns boolean language sql stable security definer set search_path = '' as
$$ select not exists (select 1 from public.profiles where role = 'controller') $$;

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public.my_snapshot() to authenticated;
grant execute on function public.setup_needed() to anon, authenticated;
grant execute on all functions in schema public to service_role;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;

/* ---------- live updates ---------- */
alter publication supabase_realtime add table public.duties, public.notices, public.sessions, public.exams, public.swaps, public.offers, public.absences, public.settings;

/* ---------- first rows ---------- */
insert into public.colleges (name, code) values ('R. N. G. Patel Institute of Technology', 'RNGPIT');
insert into public.app_secrets (key, value) values
  ('setup_code', upper(substr(md5(gen_random_uuid()::text), 1, 6) || '-' || substr(md5(gen_random_uuid()::text), 1, 6))),
  ('clock_key', replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''));
