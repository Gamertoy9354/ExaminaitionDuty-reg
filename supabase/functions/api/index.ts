// The server. One address, one list of actions. Every business rule lives in /core, which the web app and the tests share.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { AppError, run, type Actor, type Store } from '../../../core/service.ts';
import { tidy, type Data, type Notice, type Op } from '../../../core/types.ts';
import { allows, DEFAULTS, withDefaults } from '../../../core/defaults.ts';
import { baseRules } from '../../../core/catalog.ts';
import { seedData } from '../../../core/seed.ts';
import { autofill } from '../../../core/solver.ts';
import { Engine } from '../../../core/engine.ts';
import { addDays, localNow } from '../../../core/time.ts';

declare const Deno: any;
declare const EdgeRuntime: any;
const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } });
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, apikey, content-type, x-client-info', 'access-control-allow-methods': 'POST, OPTIONS', 'access-control-max-age': '86400' };
const reply = (body: any, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'content-type': 'application/json' } });
const uid = () => crypto.randomUUID();
const ok = <T>(r: { data: T; error: any }): T => { if (r.error) throw new Error(r.error.message); return r.data; };

const secret = async (key: string): Promise<string | null> => (ok(await db.from('app_secrets').select('value').eq('key', key).maybeSingle()) as any)?.value ?? null;

const storeFor = (college: string): Store => ({
  async snapshot(): Promise<Data> { return tidy(ok(await db.rpc('api_snapshot', { p_college: college }))); },
  async apply(rev: number, ops: Op[], a: Actor): Promise<void> {
    const { error } = await db.rpc('api_apply', { p_college: college, p_rev: rev, p_ops: ops, p_actor: a.profile_id ?? null, p_name: a.name });
    if (error) throw error.message.includes('stale') ? new AppError('Someone else saved first.', 'stale') : new Error(error.message);
  },
});

/* ---------- push through Firebase ---------- */
const b64 = (x: string | ArrayBuffer): string => btoa(typeof x === 'string' ? x : String.fromCharCode(...new Uint8Array(x))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
let cached: { token: string; until: number; project: string; from: string } | null = null;
const firebase = async (): Promise<{ token: string; project: string } | null> => {
  const raw = await secret('fcm');
  if (!raw) return null;
  const k = JSON.parse(raw);
  if (cached && cached.until > Date.now() && cached.from === k.private_key_id) return cached;
  const now = Math.floor(Date.now() / 1000);
  const body = `${b64(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))}.${b64(JSON.stringify({ iss: k.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 }))}`;
  const der = Uint8Array.from(atob(k.private_key.replace(/-----[^-]+-----|\s/g, '')), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const jwt = `${body}.${b64(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(body)))}`;
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: jwt }) });
  const j = await r.json();
  if (!r.ok) throw new Error('Google did not accept the Firebase key: ' + (j.error_description ?? j.error ?? r.status));
  cached = { token: j.access_token, until: Date.now() + 3000000, project: k.project_id, from: k.private_key_id };
  return cached;
};
const sendPush = async (list: Notice[]): Promise<{ sent: number; failed: number; error?: string }> => {
  const out = { sent: 0, failed: 0 } as { sent: number; failed: number; error?: string };
  list = list.filter((n) => n.push === 'pending');
  if (!list.length) return out;
  const mark = async (ids: string[], push: string) => { for (let i = 0; i < ids.length; i += 100) await db.from('notices').update({ push }).in('id', ids.slice(i, i + 100)); };
  const fb = await firebase();
  if (!fb) { await mark(list.map((n) => n.id), 'not set up'); return { ...out, error: 'Firebase is not set up yet.' }; }
  const people = [...new Set(list.map((n) => n.person_id).filter(Boolean))] as string[];
  const profiles = [...(people.length ? ok(await db.from('profiles').select('id, person_id').in('person_id', people).eq('active', true)) as any[] : []), ...list.filter((n) => n.profile_id).map((n) => ({ id: n.profile_id, person_id: null }))];
  const devices = profiles.length ? ok(await db.from('devices').select('id, profile_id, token').in('profile_id', [...new Set(profiles.map((p) => p.id))])) as any[] : [];
  const jobs = list.flatMap((n) => {
    const own = new Set(n.profile_id ? [n.profile_id] : profiles.filter((p) => p.person_id === n.person_id).map((p) => p.id));
    return devices.filter((d) => own.has(d.profile_id)).map((d) => ({ n, d }));
  });
  const good = new Set<string>(), bad = new Set<string>(), dead: string[] = [];
  for (let i = 0; i < jobs.length; i += 25) await Promise.all(jobs.slice(i, i + 25).map(async ({ n, d }) => {
    try {
      const urgent = ['offer', 'declined', 'noshow', 'late', 'today', 'drawn'].includes(n.kind);
      const r = await fetch(`https://fcm.googleapis.com/v1/projects/${fb.project}/messages:send`, { method: 'POST', headers: { authorization: `Bearer ${fb.token}`, 'content-type': 'application/json' },
        body: JSON.stringify({ message: { fid: d.token, notification: { title: n.title, body: n.body }, data: { kind: n.kind, notice_id: n.id, ...Object.fromEntries(Object.entries(n.data ?? {}).map(([k, v]) => [k, String(v)])) }, android: { priority: 'HIGH', notification: { channel_id: urgent ? 'urgent' : 'duties' } } } }) });
      if (r.ok) { good.add(n.id); return; }
      const t = await r.text(); bad.add(n.id);
      if (r.status === 404 || t.includes('UNREGISTERED')) dead.push(d.id); else { out.error = t.slice(0, 300); console.error('push', r.status, t.slice(0, 300)); }
    } catch (e) { bad.add(n.id); console.error('push', String(e)); }
  }));
  if (dead.length) await db.from('devices').delete().in('id', dead);
  const none = list.filter((n) => !good.has(n.id) && !bad.has(n.id)).map((n) => n.id), failed = [...bad].filter((x) => !good.has(x));
  await Promise.all([mark([...good], 'sent'), mark(failed, 'failed'), mark(none, 'no phone')]);
  return { ...out, sent: good.size, failed: failed.length };
};

/* ---------- logins ---------- */
const password = (): string => { const a = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789', r = crypto.getRandomValues(new Uint32Array(12)); return [...r].map((n) => a[n % a.length]).join(''); };
const audit = (college: string, a: Actor, action: string, row: string | null, after: any) => db.from('audit').insert({ college_id: college, actor: a.profile_id, actor_name: a.name, tbl: 'logins', row_id: row, action, after });
/** Nobody can hand out, or take over, a role that is stronger than their own. */
const mayGrant = (settings: any, me: Actor, role: string): boolean => me.role === 'controller' || (role !== 'controller' && !!settings.roles[role] && (settings.roles[role].can ?? []).every((p: string) => p !== '*' && allows(settings, me.role, p)));

type Me = Actor & { college: string };
const ACCOUNT: Record<string, (me: Me, p: any, s: any) => Promise<any>> = {
  'account.create': async (me, { list }, s) => {
    if (!Array.isArray(list) || !list.length || list.length > 60) throw new AppError('Choose between 1 and 60 people at a time.');
    const out: any[] = [];
    for (const x of list) {
      const email = String(x.email ?? '').trim().toLowerCase(), role = String(x.role ?? 'faculty');
      try {
        if (!/^\S+@\S+\.\S+$/.test(email)) throw new AppError('No valid email address');
        if (!mayGrant(s, me, role)) throw new AppError('You cannot give out this role');
        if (x.person_id) {
          const p: any = ok(await db.from('people').select('id').eq('id', x.person_id).eq('college_id', me.college).maybeSingle());
          if (!p) throw new AppError('This person is no longer in the list');
          if ((ok(await db.from('profiles').select('id').eq('person_id', x.person_id)) as any[]).length) throw new AppError('Already has a login');
        }
        const pw = password(), r = await db.auth.admin.createUser({ email, password: pw, email_confirm: true });
        if (r.error) throw new AppError(/already/i.test(r.error.message) ? 'This email already has a login' : r.error.message);
        const { error } = await db.from('profiles').insert({ id: r.data.user.id, college_id: me.college, role, person_id: x.person_id ?? null, name: String(x.name ?? '').slice(0, 120), email, must_change: true });
        if (error) { await db.auth.admin.deleteUser(r.data.user.id); throw new Error(error.message); }
        await audit(me.college, me, 'create', r.data.user.id, { email, role });
        out.push({ email, name: x.name, ok: true, password: pw });
      } catch (e: any) { out.push({ email, name: x.name, ok: false, error: e.message }); }
    }
    return out;
  },
  'account.update': async (me, { id, role, active, person_id, name }, s) => {
    const t: any = ok(await db.from('profiles').select('*').eq('id', id).eq('college_id', me.college).maybeSingle());
    if (!t) throw new AppError('This login no longer exists.');
    if (!mayGrant(s, me, t.role)) throw new AppError('This login has a stronger role than yours.', 'forbidden');
    const v: any = {};
    if (role !== undefined && role !== t.role) { if (!mayGrant(s, me, role)) throw new AppError('You cannot give out this role.', 'forbidden'); v.role = role; }
    if (active !== undefined) v.active = !!active;
    if (person_id !== undefined) {
      if (person_id && !(ok(await db.from('people').select('id').eq('id', person_id).eq('college_id', me.college)) as any[]).length) throw new AppError('This person is no longer in the list.');
      v.person_id = person_id || null;
    }
    if (name !== undefined) v.name = String(name).slice(0, 120);
    if (t.role === 'controller' && (v.active === false || (v.role && v.role !== 'controller'))) {
      const n = (ok(await db.from('profiles').select('id').eq('college_id', me.college).eq('role', 'controller').eq('active', true)) as any[]).filter((x) => x.id !== id).length;
      if (!n) throw new AppError('This is the only exam controller. Give someone else that role first.', 'last');
    }
    ok(await db.from('profiles').update(v).eq('id', id));
    if (v.active === false) { await db.from('devices').delete().eq('profile_id', id); await db.auth.admin.updateUserById(id, { ban_duration: '876000h' }); } else if (v.active === true) await db.auth.admin.updateUserById(id, { ban_duration: 'none' });
    return true;
  },
  'account.reset': async (me, { id }, s) => {
    const t: any = ok(await db.from('profiles').select('*').eq('id', id).eq('college_id', me.college).maybeSingle());
    if (!t) throw new AppError('This login no longer exists.');
    if (!mayGrant(s, me, t.role)) throw new AppError('This login has a stronger role than yours.', 'forbidden');
    const pw = password(), r = await db.auth.admin.updateUserById(id, { password: pw });
    if (r.error) throw new AppError(r.error.message);
    ok(await db.from('profiles').update({ must_change: true }).eq('id', id));
    await audit(me.college, me, 'new password', id, { email: t.email });
    return { password: pw };
  },
};

const base = (extra: any = {}) => ({ rules: baseRules(uid), settings: [{ id: uid(), key: 'roles', value: DEFAULTS.roles }], ...extra });

/** Create the first exam controller. Works once, and only with the code stored in the database. */
const setup = async ({ code, name, email, password: pw }: any) => {
  if ((ok(await db.from('profiles').select('id').eq('role', 'controller').limit(1)) as any[]).length) throw new AppError('Setup is already done. Please sign in.', 'done');
  const want = await secret('setup_code');
  if (!want || String(code ?? '').trim().toUpperCase() !== want) { await new Promise((r) => setTimeout(r, 1500)); throw new AppError('That setup code is not right.', 'code'); }
  if (String(pw ?? '').length < 10) throw new AppError('Use a password of at least 10 characters.');
  const mail = String(email ?? '').trim().toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(mail)) throw new AppError('Enter a valid email address.');
  const college: any = ok(await db.from('colleges').select('id').order('created_at').limit(1).single());
  const r = await db.auth.admin.createUser({ email: mail, password: pw, email_confirm: true });
  if (r.error) throw new AppError(r.error.message);
  const { error } = await db.from('profiles').insert({ id: r.data.user.id, college_id: college.id, role: 'controller', name: String(name || 'Exam controller').slice(0, 120), email: mail });
  if (error) { await db.auth.admin.deleteUser(r.data.user.id); throw new Error(error.message); }
  if (!(ok(await db.from('rules').select('id').eq('college_id', college.id).limit(1)) as any[]).length) {
    const desig = [['Professor', 0.5, 4], ['Associate Professor', 0.75, 3], ['Assistant Professor', 1, 2], ['Lecturer', 1, 1], ['Laboratory Assistant', 1, 0], ['Principal', 0, 5]].map(([n, share, rank]) => ({ id: uid(), name: n, share, rank }));
    const b = base({ designations: desig });
    b.rules.find((x: any) => x.key === 'exempt_designation')!.value = { ids: [desig[5].id] };
    ok(await db.rpc('api_seed', { p_college: college.id, p_data: b, p_sample: false }));
  }
  await db.from('app_secrets').delete().eq('key', 'setup_code');
  return true;
};

/** Runs the real flow on the real database in a separate, temporary college, then removes it. */
const selftest = async () => {
  const steps: string[] = [], id = uid();
  ok(await db.from('colleges').insert({ id, name: 'Self-test', code: 'SELFTEST-' + id.slice(0, 8) }));
  try {
    const today = localNow('Asia/Kolkata').date, s = seedData(today, uid), store = storeFor(id), boss: Actor = { role: 'controller', name: 'Self-test' };
    ok(await db.rpc('api_seed', { p_college: id, p_data: { ...s, settings: [{ id: uid(), key: 'roles', value: DEFAULTS.roles }] }, p_sample: true })); steps.push('sample data loaded');
    const e = s.exams[0], act = async (a: Actor, n: string, p: any, at?: Date) => (await run(store, a, n, p, at)).result;
    const b = await act(boss, 'exam.build', { exam_id: e.id }); steps.push(`${b.places} places in ${b.sessions} sessions`);
    const f = autofill(await store.snapshot(), e.id, { ms: 400 }), r = await act(boss, 'exam.fill', { exam_id: e.id, items: f.items }); steps.push(`filled ${r.done}, skipped ${r.skipped.length}, empty ${f.empty.length}`);
    if (r.skipped.length || f.empty.length) throw new Error('Auto-fill left something out');
    const p = await act(boss, 'exam.publish', { exam_id: e.id }); steps.push(`published to ${p.told} people`);
    let d = await store.snapshot(); const x = d.duties.find((q) => q.duty_key === 'supervisor' && q.person_id)!, who: Actor = { role: 'faculty', person_id: x.person_id, name: 'Test' };
    await act(who, 'duty.confirm', { duty_id: x.id }); await act(who, 'duty.decline', { duty_id: x.id, reason: 'Self-test' });
    d = await store.snapshot(); const sub = new Engine(d).suggest(d.duties.find((q) => q.id === x.id)!)[0];
    await act(boss, 'duty.replace', { duty_id: x.id, person_id: sub.person.id }); steps.push(`replaced after a decline${sub.standby ? ' from standby' : ''}`);
    const t = await act({ system: true, role: 'system', name: 'Clock' }, 'tick', {}, new Date(`${addDays(e.start_date, -1)}T18:05:00+05:30`)); steps.push(`${t.evening} evening reminders`);
    const bad = new Engine(await store.snapshot()).problems(e.id).length; steps.push(`${bad} rule problems`);
    ok(await db.rpc('api_unseed', { p_college: id }));
    const left = await store.snapshot(); steps.push(`after clearing: ${left.people.length} people, ${left.exams.length} exams, ${left.duties.length} duties`);
    return { ok: bad === 0 && !left.people.length && !left.duties.length, steps };
  } finally { await db.from('app_secrets').delete().eq('key', 'sample:' + id); ok(await db.from('colleges').delete().eq('id', id)); }
};

const tick = async () => {
  const out: any = {};
  for (const c of ok(await db.from('colleges').select('id')) as any[]) {
    const r = await run(storeFor(c.id), { system: true, role: 'system', name: 'Clock' }, 'tick', {});
    out[c.id] = r.result;
    const old = ok(await db.from('notices').select('*').eq('college_id', c.id).eq('push', 'pending').gte('created_at', new Date(Date.now() - 86400000).toISOString()).limit(500)) as Notice[];
    if (old.length) out.push = await sendPush(old);
  }
  return out;
};

const handle = async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
  if (req.method !== 'POST') return reply({ error: 'Use POST.' }, 405);
  try {
    const text = await req.text();
    if (text.length > 3000000) throw new AppError('Too much data in one go.');
    const { action, payload = {} } = JSON.parse(text || '{}');
    if (action === 'ping') return reply({ result: 'ok' });
    if (action === 'setup') return reply({ result: await setup(payload) });
    if (action === 'tick' || action === 'selftest') {
      const k = await secret('clock_key');
      if (!k || req.headers.get('x-clock-key') !== k) return reply({ error: 'Not allowed.' }, 403);
      return reply({ result: action === 'tick' ? await tick() : await selftest() });
    }
    const token = (req.headers.get('authorization') ?? '').replace(/^Bearer /i, '');
    const u = token ? await db.auth.getUser(token) : null;
    if (!u?.data?.user) return reply({ error: 'Please sign in again.', code: 'signin' }, 401);
    const prof: any = ok(await db.from('profiles').select('*').eq('id', u.data.user.id).maybeSingle());
    if (!prof?.active) return reply({ error: 'This login has no access. Ask the exam cell.', code: 'forbidden' }, 403);
    const me: Me = { profile_id: prof.id, role: prof.role, person_id: prof.person_id, name: prof.name || prof.email, college: prof.college_id };

    if (action === 'device.add' || action === 'device.remove') {
      // A phone keeps one address, so it follows whoever is signed in on it now. Nobody else gets notifications there.
      const token = String(payload?.token ?? ''); if (!/^[\w:-]{10,300}$/.test(token)) return reply({ error: 'Unknown phone.' }, 400);
      if (action === 'device.remove') ok(await db.from('devices').delete().eq('token', token).eq('profile_id', me.profile_id));
      else ok(await db.from('devices').upsert({ token, profile_id: me.profile_id, platform: 'android', seen_at: new Date().toISOString() }, { onConflict: 'token' }));
      return reply({ result: true });
    }
    if (action === 'account.changed') { ok(await db.from('profiles').update({ must_change: false }).eq('id', me.profile_id)); return reply({ result: true }); }
    if (/^(account|push|sample)\./.test(action)) {
      const rows = ok(await db.from('settings').select('key, value').eq('college_id', me.college)) as any[], s = withDefaults(Object.fromEntries(rows.map((r) => [r.key, r.value])));
      const need = (p: string) => { if (!allows(s, me.role, p)) throw new AppError('Your role does not allow this.', 'forbidden'); };
      if (Object.hasOwn(ACCOUNT, action)) { need('accounts'); return reply({ result: await ACCOUNT[action](me, payload, s) }); }
      if (me.role !== 'controller') throw new AppError('Only an exam controller can do this.', 'forbidden');
      if (action === 'push.save') {
        let k: any;
        try { k = JSON.parse(payload.key); } catch { throw new AppError('That is not a complete key file. Paste everything inside the file.'); }
        if (k.type !== 'service_account' || !k.private_key || !k.client_email || !k.project_id) throw new AppError('This is not a service account key. In Firebase open Project settings, Service accounts, Generate new private key.');
        const before = await secret('fcm');
        ok(await db.from('app_secrets').upsert({ key: 'fcm', value: JSON.stringify(k), updated_at: new Date().toISOString() }));
        cached = null;
        try { await firebase(); } catch (e) {
          if (before) await db.from('app_secrets').upsert({ key: 'fcm', value: before }); else await db.from('app_secrets').delete().eq('key', 'fcm');
          throw new AppError(String((e as Error).message));
        }
        await audit(me.college, me, 'Firebase key saved', null, { project: k.project_id });
        return reply({ result: { project: k.project_id } });
      }
      if (action === 'push.status') {
        const raw = await secret('fcm'), n = await db.from('devices').select('id, profiles!inner(college_id)', { count: 'exact', head: true }).eq('profiles.college_id', me.college);
        return reply({ result: { project: raw ? JSON.parse(raw).project_id : null, phones: n.count ?? 0 } });
      }
      if (action === 'push.test') {
        const n: any = { id: uid(), college_id: me.college, person_id: null, profile_id: payload.profile_id || me.profile_id, kind: 'message', title: 'Test from Exam Duty', body: 'Notifications are working.', data: {}, push: 'pending' };
        ok(await db.from('notices').insert(n));
        return reply({ result: await sendPush([n]) });
      }
      if (action === 'sample.load') {
        if ((ok(await db.from('people').select('id').eq('college_id', me.college).limit(1)) as any[]).length) throw new AppError('Sample data can only be loaded while the faculty list is empty.');
        const d = seedData(localNow(s.general.timezone).date, uid), mine = ok(await db.from('designations').select('id, name').eq('college_id', me.college)) as any[];
        // Use the college's own designations where the names match.
        const same = new Map(d.designations.map((x) => [x.id, mine.find((m) => m.name === x.name)?.id ?? x.id]));
        for (const p of d.people) p.designation_id = same.get(p.designation_id!)!;
        d.designations = d.designations.filter((x) => same.get(x.id) === x.id);
        ok(await db.rpc('api_seed', { p_college: me.college, p_data: { ...d, rules: [], settings: [] }, p_sample: true }));
        return reply({ result: { people: d.people.length } });
      }
      if (action === 'sample.clear') { ok(await db.rpc('api_unseed', { p_college: me.college })); return reply({ result: true }); }
      throw new AppError('Unknown action.', 'unknown');
    }
    if (action === 'tick') return reply({ error: 'Not allowed.' }, 403);
    const { result, notices } = await run(storeFor(me.college), me, action, payload);
    if (notices.length) EdgeRuntime.waitUntil(sendPush(notices).catch((e) => console.error('push', String(e))));
    return reply({ result });
  } catch (e: any) {
    if (e instanceof AppError) return reply({ error: e.message, code: e.code }, e.code === 'forbidden' ? 403 : 400);
    console.error(e?.stack ?? String(e));
    return reply({ error: 'Something went wrong on the server. Nothing was changed.', code: 'server' }, 500);
  }
};
Deno.serve(handle);
