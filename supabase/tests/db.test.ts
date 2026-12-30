import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { seedData } from '../../core/seed.ts';
import { tidy, type Data, type Op } from '../../core/types.ts';
import { AppError, run, type Actor, type Store } from '../../core/service.ts';
import { autofill } from '../../core/solver.ts';
import { Engine } from '../../core/engine.ts';

// A throwaway Postgres with just enough of Supabase around it to run the real migration.
let db: PGlite, college = '', S: Data;
const U = (n: number) => `10000000-0000-4000-8000-00000000000${n}`;
const NOW = new Date(), today = NOW.toISOString().slice(0, 10);
const store: Store = {
  async snapshot() { return tidy((await db.query<any>('select public.api_snapshot($1) s', [college])).rows[0].s); },
  async apply(rev: number, ops: Op[], a: Actor) {
    try { await db.query('select public.api_apply($1,$2,$3,$4,$5)', [college, rev, JSON.stringify(ops), a.profile_id ?? null, a.name]); } catch (e: any) { if (e.message.includes('stale')) throw new AppError('stale', 'stale'); throw e; }
  },
};
const boss: Actor = { profile_id: U(1), role: 'controller', name: 'Exam cell' };
const act = async (a: Actor, n: string, p: any) => (await run(store, a, n, p, NOW)).result;
/** Run SQL as a signed-in user, exactly as the web app does. */
const as = async (uid: string | null, sql: string, args: any[] = []): Promise<any[]> => db.transaction(async (t) => {
  await t.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: uid })]);
  await t.exec(`set local role ${uid ? 'authenticated' : 'anon'}`);
  return (await t.query<any>(sql, args)).rows;
});
const denied = (p: Promise<any>) => assert.rejects(p, /permission denied|row-level security|stale/);

before(async () => {
  db = new PGlite();
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls; create schema auth; create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$ select (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid $$;
    grant usage on schema auth, public to anon, authenticated, service_role; grant execute on function auth.uid() to anon, authenticated; create publication supabase_realtime;`);
  await db.exec(readFileSync(new URL('../migrations/0001_schema.sql', import.meta.url), 'utf8'));
  college = (await db.query<any>('select id from colleges')).rows[0].id;
  S = seedData(today, () => crypto.randomUUID());
  for (const t of ['departments', 'designations', 'subjects', 'groups', 'rooms', 'people', 'timetable', 'absences', 'relations', 'exams', 'sessions', 'papers', 'rules'] as const)
{
    const cols = [...new Set(S[t].flatMap((x: any) => Object.keys(x)))].map((c) => `"${c}"`).join(',');
    await db.query(`insert into ${t} (college_id, ${cols}) select $2::uuid, ${cols} from jsonb_populate_recordset(null::${t}, $1::jsonb)`, [JSON.stringify(S[t]), college]);
  }
  await db.query(`insert into settings (college_id, key, value) values ($1, 'roles', $2)`, [college, JSON.stringify(S.settings.roles)]);
  const T = S.people.filter((p) => p.staff_type === 'teaching');
  for (const [n, role, p] of [[1, 'controller', null], [2, 'faculty', T[0]], [3, 'faculty', T[15]], [4, 'hod', T[1]], [5, 'coordinator', T[2]]] as any) {
    await db.query('insert into auth.users values ($1)', [U(n)]);
    await db.query('insert into profiles (id, college_id, role, person_id, name) values ($1,$2,$3,$4,$5)', [U(n), college, role, p?.id ?? null, p?.name ?? 'Exam cell']);
  }
  await db.query('insert into auth.users values ($1)', [U(9)]); // signed up, but nobody gave them access
});

test('strangers and people without a profile see nothing', async () => {
  for (const t of ['people', 'duties', 'app_secrets', 'settings', 'profiles']) await denied(as(null, `select * from ${t}`));
  assert.equal((await as(U(9), 'select my_snapshot() s'))[0].s, null);
  assert.equal((await as(U(9), 'select * from people')).length, 0);
  await denied(as(null, 'select my_snapshot()'));
  assert.equal((await as(null, 'select setup_needed() s'))[0].s, false);
});

test('nobody signed in can call the server functions or read secrets', async () => {
  for (const u of [1, 2]) {
    await denied(as(U(u), 'select * from app_secrets'));
    await denied(as(U(u), 'select api_snapshot($1)', [college]));
    await denied(as(U(u), `select api_seed($1, '{}', false)`, [college])); await denied(as(U(u), `select api_apply($1, 0, '[]', null, 'x')`, [college]));
  }
});

test('the whole flow runs on the real database', async () => {
  const e = S.exams[0];
  await act(boss, 'exam.build', { exam_id: e.id });
  const f = autofill(await store.snapshot(), e.id, { ms: 600 });
  assert.equal(f.empty.length, 0);
  const r = await act(boss, 'exam.fill', { exam_id: e.id, items: f.items });
  assert.equal(r.done, f.items.length); assert.equal(r.skipped.length, 0);
  assert.equal((await as(U(2), 'select * from duties')).length, 0, 'drafts stay hidden from faculty');
  assert.equal((await as(U(2), 'select * from exams')).length, 0);
  await act(boss, 'exam.publish', { exam_id: e.id });
  assert.deepEqual(new Engine(await store.snapshot()).problems(e.id), []);
});

test('faculty see only their own duties, leave and notices', async () => {
  const me = S.people.filter((p) => p.staff_type === 'teaching')[0].id;
  const s = tidy((await as(U(2), 'select my_snapshot() s'))[0].s);
  assert.ok(s.duties.length > 0 && s.duties.every((x) => x.person_id === me));
  assert.ok(s.notices.length > 0 && s.notices.every((n) => n.person_id === me));
  assert.ok(s.absences.every((a) => a.person_id === me)); assert.ok(s.timetable.every((t) => t.person_id === me));
  assert.equal(s.people.length, S.people.length, 'names are available for swaps');
  assert.ok(s.people.filter((p) => p.id !== me).every((p) => p.email === undefined && p.phone === undefined));
  assert.equal(s.papers.length, 0); assert.ok(s.sessions.every((x) => !('checkin_code' in x)));
  await denied(as(U(2), 'select checkin_code from sessions'));
});

test('faculty cannot write around the service', async () => {
  const mine = (await as(U(2), 'select id from duties'))[0].id;
  await denied(as(U(2), `update duties set status='confirmed' where id=$1`, [mine]));
  await denied(as(U(2), `update profiles set role='controller' where id=$1`, [U(2)]));
  await denied(as(U(2), `insert into profiles (id, college_id, role) values ($1,$2,'controller')`, [U(9), college]));
  await denied(as(U(2), `insert into absences (college_id, person_id, category, kind, from_date, to_date, status) select $1, person_id, 'leave','casual', current_date, current_date, 'approved' from profiles`, [college]));
  await denied(as(U(2), `insert into rules (key, strength) values ('x','off')`));
  await denied(as(U(2), `update notices set title='x'`));
  assert.equal((await as(U(2), `update rules set strength='off' returning id`)).length, 0);
  assert.equal((await as(U(2), `update settings set value='{}' returning id`)).length, 0);
  assert.equal((await as(U(2), `update people set opening_balance=99 returning id`)).length, 0);
  assert.equal((await as(U(2), `delete from exams returning id`)).length, 0);
  assert.equal((await as(U(2), 'select * from audit')).length, 0);
  assert.ok((await as(U(2), 'update notices set read_at=now() returning id')).length > 0);
});

test('a head of department sees leave reasons for their own department only', async () => {
  const dept = S.people.filter((p) => p.staff_type === 'teaching')[1].department_id;
  const P = new Map(S.people.map((p) => [p.id, p]));
  const rows = await as(U(4), 'select * from absences');
  assert.ok(rows.length > 0 && rows.every((a) => P.get(a.person_id)!.department_id === dept));
  const s = (await as(U(5), 'select my_snapshot() s'))[0].s;
  assert.ok(s.blackout.length > rows.length && s.blackout.every((a: any) => !('reason' in a)));
});

test('a customiser cannot promote themselves through role settings', async () => {
  await db.query(`update settings set value = jsonb_set(value, '{coordinator,can}', '["customise","people.view"]') where key='roles'`);
  assert.equal((await as(U(5), `update settings set value = jsonb_set(value, '{coordinator,can}', '["*"]') where key='roles' returning id`)).length, 0);
  assert.equal((await as(U(5), `insert into settings (key, value) values ('labels', '{"block":"Hall"}') returning id`)).length, 1);
  await denied(as(U(5), `update settings set key='roles' where key='labels'`));
  await db.query(`update settings set value=$1 where key='roles'`, [JSON.stringify(S.settings.roles)]);
});

test('another college is invisible and untouchable', async () => {
  const c2 = (await db.query<any>(`insert into colleges (name, code) values ('Other','OTH') returning id`)).rows[0].id;
  await db.query(`insert into rooms (college_id, code) values ($1,'Z-1')`, [c2]);
  assert.equal((await as(U(1), `select * from rooms where code='Z-1'`)).length, 0);
  await denied(as(U(1), `insert into rooms (college_id, code) values ($1,'X')`, [c2]));
  assert.equal((await as(U(1), `update rooms set code='Y' where college_id=$1 returning id`, [c2])).length, 0);
  await denied(as(U(1), `update rooms set college_id=$1`, [c2]));
  await db.query('delete from colleges where id=$1', [c2]);
});

test('the controller edits lists directly; history records who, before and after', async () => {
  const [r] = await as(U(1), `insert into rooms (code, capacity) values ('T-1', 20) returning *`);
  assert.equal(r.college_id, college);
  await as(U(1), `update rooms set capacity=25 where id=$1`, [r.id]); await as(U(1), `delete from rooms where id=$1`, [r.id]);
  const h = await as(U(1), `select * from audit where row_id=$1 order by id`, [r.id]);
  assert.deepEqual(h.map((x) => x.action), ['insert', 'update', 'delete']);
  assert.deepEqual([h[1].before, h[1].after, h[1].actor_name], [{ capacity: 20 }, { capacity: 25 }, 'Exam cell']);
  await denied(as(U(1), 'delete from audit')); await denied(as(U(1), `update audit set actor_name='x'`));
  await denied(as(U(1), `update exams set status='published'`));
});

test('two saves from the same starting point: only one wins, and nothing is half saved', async () => {
  const s = await store.snapshot(), x = s.duties.find((d) => d.person_id)!;
  await store.apply(s.rev, [{ t: 'duties', op: 'update', id: x.id, v: { pinned: true } }], boss);
  await assert.rejects(store.apply(s.rev, [{ t: 'duties', op: 'update', id: x.id, v: { pinned: false } }], boss), /stale/);
  const n = await store.snapshot();
  await assert.rejects(store.apply(n.rev, [{ t: 'duties', op: 'update', id: x.id, v: { pinned: false } }, { t: 'profiles', op: 'update', id: U(2), v: { role: 'controller' } }], boss), /not allowed/);
  assert.equal((await store.snapshot()).duties.find((d) => d.id === x.id)!.pinned, true);
});

test('confirm, decline and leave through the service, with real permissions', async () => {
  const me = S.people.filter((p) => p.staff_type === 'teaching')[0], who: Actor = { profile_id: U(2), role: 'faculty', person_id: me.id, name: me.name };
  const x = (await store.snapshot()).duties.find((d) => d.person_id === me.id)!;
  await act(who, 'duty.confirm', { duty_id: x.id });
  await act(who, 'duty.decline', { duty_id: x.id, reason: 'Unwell' });
  await act(who, 'leave.request', { kind: 'casual', from_date: today, to_date: today, reason: 'Private matter' });
  await act(who, 'prefs.save', { avoid_days: [6], avoid_sessions: ['Morning'] });
  const s = tidy((await as(U(1), 'select my_snapshot() s'))[0].s);
  assert.equal(s.duties.find((d) => d.id === x.id)!.status, 'declined');
  assert.ok(s.notices.some((n) => n.kind === 'declined')); assert.ok(s.notices.some((n) => n.kind === 'leave'));
});

test('sample data loads and clears without touching anything real', async () => {
  const c = (await db.query<any>(`insert into colleges (name, code) values ('Third','THR') returning id`)).rows[0].id;
  await db.query(`insert into rooms (college_id, code) values ($1,'REAL-1')`, [c]);
  const d = seedData(today, () => crypto.randomUUID());
  await db.query('select api_seed($1,$2,true)', [c, JSON.stringify({ ...d, settings: [] })]);
  const n = async (t: string) => (await db.query<any>(`select count(*)::int n from ${t} where college_id=$1`, [c])).rows[0].n;
  assert.equal(await n('people'), d.people.length); assert.equal(await n('papers'), d.papers.length);
  await db.query('select api_unseed($1)', [c]);
  assert.deepEqual([await n('people'), await n('exams'), await n('papers'), await n('timetable'), await n('rooms')], [0, 0, 0, 0, 1]);
  assert.equal((await as(U(1), 'select private.sample_loaded() s'))[0].s, false);
});

test('fingerprint of the schema, to compare with the live project', async () => {
  console.log((await db.query<any>(readFileSync(new URL('./fingerprint.sql', import.meta.url), 'utf8'))).rows[0].f);
});
