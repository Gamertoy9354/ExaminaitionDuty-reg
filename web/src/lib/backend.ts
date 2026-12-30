import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { tidy, TABLES, type Data, type Id, type Op } from '../../../core/types.ts';
import { AppError, cascade, MemoryStore, run, type Actor } from '../../../core/service.ts';
import { seedData } from '../../../core/seed.ts';
import { autofill } from '../../../core/solver.ts';
import { Engine } from '../../../core/engine.ts';
import { addDays, localNow } from '../../../core/time.ts';

export type Me = { id: Id; role: string; person_id: Id | null; name: string; email: string; must_change: boolean };
export type HistoryRow = { id: number | string; at: string; actor_name: string; tbl: string; row_id: string | null; action: string; before: any; after: any };
export interface Backend {
  demo: boolean;
  load(): Promise<{ data: Data; me: Me } | null>;
  act(action: string, payload: any): Promise<any>;
  insert(table: string, rows: any[]): Promise<void>;
  update(table: string, id: Id, v: any): Promise<void>;
  remove(table: string, ids: Id[]): Promise<void>;
  setting(key: string, value: any): Promise<void>;
  college(v: { name?: string; code?: string }): Promise<void>;
  read(ids: Id[]): Promise<void>;
  history(o: { table?: string; before?: number | string; limit: number }): Promise<HistoryRow[]>;
  watch(changed: () => void): () => void;
}

/* ---------- live ---------- */
// Both values are meant to be public. What anyone can see or change is decided inside the database.
const URL_ = import.meta.env.VITE_SUPABASE_URL || 'https://xojsjyzyrcgqgrysjnbg.supabase.co';
const KEY = import.meta.env.VITE_SUPABASE_KEY || 'sb_publishable_RbiPLEZVIKHspadg8_eFLg_aV2y-Ttz';
let client: SupabaseClient | null = null;
export const sb = (): SupabaseClient => (client ??= createClient(URL_, KEY, { auth: { storageKey: 'exam-duty-auth' } }));

const plain = (e: any): Error => {
  const m = String(e?.message ?? e);
  if (e?.code === '42501' || /row-level security|permission denied/.test(m)) return new AppError('Your role does not allow this.', 'forbidden');
  if (e?.code === '23505') return new AppError('This code is already used. Each one must be different.', 'duplicate');
  if (e?.code === '23514') return new AppError('One of these values is not allowed. Check the dates, times and numbers.', 'check');
  if (e?.code === '22P02' || e?.code === '22007') return new AppError('One of these values has the wrong format.', 'format');
  if (/Failed to fetch|NetworkError|Load failed/i.test(m)) return new AppError('No connection. Check the internet and try again.', 'offline');
  return new AppError(m, e?.code ?? 'error');
};
const good = <T>(r: { data: T; error: any }): T => { if (r.error) throw plain(r.error); return r.data; };

export const callApi = async (action: string, payload: any = {}): Promise<any> => {
  const token = (await sb().auth.getSession()).data.session?.access_token;
  let r: Response;
  try {
    r = await fetch(`${URL_}/functions/v1/api`, { method: 'POST', headers: { 'content-type': 'application/json', apikey: KEY, ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify({ action, payload }) });
  } catch (e) { throw plain(e); }
  const j = await r.json().catch(() => ({ error: 'The server did not answer properly. Try again.' }));
  if (!r.ok) throw new AppError(j.error ?? 'Something went wrong.', j.code);
  return j.result;
};

export const live = (): Backend => ({
  demo: false,
  async load() {
    const { data: s } = await sb().auth.getSession();
    if (!s.session) return null;
    const raw = good(await sb().rpc('my_snapshot')) as any;
    if (!raw) return null;
    const data = tidy(raw), me = data.profiles.find((p) => p.id === s.session!.user.id)!;
    return { data, me };
  },
  act: callApi,
  async insert(t, rows) { for (let i = 0; i < rows.length; i += 400) good(await sb().from(t).insert(rows.slice(i, i + 400), { defaultToNull: false })); },
  async update(t, id, v) { good(await sb().from(t).update(v).eq('id', id)); },
  async remove(t, ids) { for (let i = 0; i < ids.length; i += 100) good(await sb().from(t).delete().in('id', ids.slice(i, i + 100))); },
  async setting(key, value) {
    const have = good(await sb().from('settings').select('id').eq('key', key)) as any[];
    if (have.length) good(await sb().from('settings').update({ value, updated_at: new Date().toISOString() }).eq('key', key)); else good(await sb().from('settings').insert({ key, value }));
  },
  async college(v) { good(await sb().from('colleges').update(v).not('id', 'is', null)); },
  async read(ids) { good(await sb().from('notices').update({ read_at: new Date().toISOString() }).in('id', ids)); },
  async history({ table, before, limit }) {
    let q = sb().from('audit').select('*').order('id', { ascending: false }).limit(limit);
    if (table) q = q.eq('tbl', table);
    if (before) q = q.lt('id', before);
    return good(await q) as HistoryRow[];
  },
  watch(changed) {
    let t: any; const soon = () => { clearTimeout(t); t = setTimeout(changed, 1200); };
    const ch = sb().channel('college');
    for (const table of ['duties', 'notices', 'sessions', 'exams', 'swaps', 'offers', 'absences', 'settings']) ch.on('postgres_changes', { event: '*', schema: 'public', table }, soon);
    ch.subscribe();
    const back = () => { if (document.visibilityState === 'visible') soon(); };
    document.addEventListener('visibilitychange', back);
    return () => { clearTimeout(t); document.removeEventListener('visibilitychange', back); sb().removeChannel(ch); };
  },
});

/* ---------- demo ---------- */
// Runs entirely in this browser with invented people. It uses the same service code as the real server.
const SLOT = 'exam-duty-demo-2';
export const demoAs = (): string => localStorage.getItem('exam-duty-demo-as') || 'controller';
export const setDemoAs = (v: string): void => localStorage.setItem('exam-duty-demo-as', v);
export const resetDemo = (): void => localStorage.removeItem(SLOT);
const uid = () => crypto.randomUUID();
export const DEMO_BOSS = 'demo-controller';

const buildDemo = async (): Promise<{ d: Data; log: HistoryRow[] }> => {
  const today = localNow('Asia/Kolkata').date, d = seedData(today, uid, 60, today), store = new MemoryStore(d);
  const boss: Actor = { profile_id: DEMO_BOSS, role: 'controller', name: 'Exam cell' };
  d.profiles.push({ id: DEMO_BOSS, role: 'controller', person_id: null, name: 'Exam cell', email: 'examcell@example.edu', active: true, must_change: false });
  for (const dep of d.departments) {
    const staff = d.people.filter((p) => p.department_id === dep.id && p.staff_type === 'teaching');
    d.profiles.push({ id: uid(), role: 'hod', person_id: staff[0].id, name: staff[0].name, email: staff[0].email!, active: true, must_change: false }, { id: uid(), role: 'coordinator', person_id: staff[1].id, name: staff[1].name, email: staff[1].email!, active: true, must_change: false });
    for (const p of staff.slice(2)) d.profiles.push({ id: uid(), role: 'faculty', person_id: p.id, name: p.name, email: p.email!, active: true, must_change: false });
  }
  const at = new Date(`${addDays(today, -2)}T10:00:00+05:30`), go = async (a: Actor, n: string, p: any, w = at) => (await run(store, a, n, p, w)).result;
  const [mid, gtu] = d.exams;
  await go(boss, 'exam.build', { exam_id: mid.id });
  await go(boss, 'exam.fill', { exam_id: mid.id, items: autofill(store.data, mid.id, { ms: 500 }).items });
  await go(boss, 'exam.publish', { exam_id: mid.id, force: true });
  await go(boss, 'exam.build', { exam_id: gtu.id });
  // Most people have confirmed, one cannot come, two want to swap.
  const mine = store.data.duties.filter((x) => x.exam_id === mid.id && x.person_id);
  for (const [i, x] of mine.entries()) if (i % 5 !== 3) Object.assign(x, { status: 'confirmed', confirmed_at: at.toISOString() });
  const day2 = mine.filter((x) => x.duty_key === 'supervisor' && store.data.sessions.find((s) => s.id === x.session_id)!.date > today);
  if (day2[4]) await go({ role: 'faculty', person_id: day2[4].person_id, name: 'x' }, 'duty.decline', { duty_id: day2[4].id, reason: 'Medical appointment' });
  for (const x of day2.slice(5)) {
    const who: Actor = { role: 'faculty', person_id: x.person_id, name: 'x' }, o = (await go(who, 'swap.options', { duty_id: x.id }).catch(() => [])).find((q: any) => q.trade.length);
    if (o) { await go(who, 'swap.request', { duty_id: x.id, to_person: o.person_id, other_duty_id: o.trade[0].duty_id, reason: 'Travelling that morning' }); await go({ role: 'faculty', person_id: o.person_id, name: 'x' }, 'swap.answer', { swap_id: store.data.swaps[0].id, accept: true }); break; }
  }
  store.data.settings.general.team_note = 'Collect question paper packets from the strong room 30 minutes before each session.';
  return { d: store.data, log: [] };
};

export const demo = (): Backend => {
  let store: MemoryStore, log: HistoryRow[] = [], ready: Promise<void> | null = null; const subs = new Set<() => void>();
  const keep = () => { try { localStorage.setItem(SLOT, JSON.stringify({ day: localNow('Asia/Kolkata').date, d: store.data, log: log.slice(0, 200) })); } catch { /* The demo still works, it just starts fresh next time. */ } };
  const open = () => (ready ??= (async () => {
    const raw = localStorage.getItem(SLOT);
    const saved = raw ? JSON.parse(raw) : null;
    if (saved?.day === localNow('Asia/Kolkata').date) { store = new MemoryStore(tidy(saved.d)); log = saved.log; } else { const b = await buildDemo(); store = new MemoryStore(b.d); log = b.log; keep(); }
  })());
  const me = (): Me => {
    const p = store.data.profiles.find((x) => x.id === demoAs() || x.person_id === demoAs()) ?? store.data.profiles[0];
    return { ...p };
  };
  const note = (ops: { t: string; op: string; id: Id; before: any; after: any }[]) => {
    const at = new Date().toISOString(), who = me().name;
    for (const o of ops) if (!['notices', 'offers'].includes(o.t)) log.unshift({ id: uid(), at, actor_name: who, tbl: o.t, row_id: o.id, action: o.op, before: o.before, after: o.after });
  };
  const row = (t: string, id: Id) => (store.data as any)[t]?.find((x: any) => x.id === id);
  const diff = (a: any, b: any) => { const k = Object.keys(b).filter((x) => !['flags', 'history'].includes(x) && JSON.stringify(a?.[x]) !== JSON.stringify(b[x])); return [Object.fromEntries(k.map((x) => [x, a?.[x] ?? null])), Object.fromEntries(k.map((x) => [x, b[x]]))]; };
  const edit = async (f: (d: any) => void) => { const d: any = structuredClone(store.data); f(d); store.data = d; keep(); };
  return {
    demo: true,
    async load() {
      await open();
      const m = me(), data = structuredClone(store.data);
      // The real database hides these rows. Do the same here, so the demo shows what each person would really see.
      if (m.role === 'faculty') {
        const openExam = new Set(data.exams.filter((e) => ['published', 'closed'].includes(e.status)).map((e) => e.id));
        data.duties = data.duties.filter((x) => x.person_id === m.person_id && openExam.has(x.exam_id));
        data.exams = data.exams.filter((e) => openExam.has(e.id)); data.absences = data.absences.filter((a) => a.person_id === m.person_id);
        data.timetable = data.timetable.filter((t) => t.person_id === m.person_id); data.swaps = data.swaps.filter((s) => s.from_person === m.person_id || s.to_person === m.person_id);
        for (const s of data.sessions) delete s.checkin_code;
      }
      data.notices = data.notices.filter((n) => (n.person_id && n.person_id === m.person_id) || n.profile_id === m.id).sort((a, b) => (b.created_at ?? '').localeCompare(a.created_at ?? ''));
      (data as any).sample = false;
      return { data, me: m };
    },
    async act(action, payload) {
      await open(); await new Promise((r) => setTimeout(r, 60));
      if (/^(account|push|sample)\./.test(action)) throw new AppError('This is switched off in the demo. It works after you sign in to the real system.', 'demo');
      const m = me(), before = store.data;
      const r = await run(store, { profile_id: m.id, role: m.role, person_id: m.person_id, name: m.name }, action, payload);
      if (store.data !== before) {
        const changes: any[] = [];
        for (const t of TABLES) {
          const a = new Map((before as any)[t].map((x: any) => [x.id, x])), b = new Map((store.data as any)[t].map((x: any) => [x.id, x]));
          for (const [id, x] of b) { const o: any = a.get(id); if (!o) changes.push({ t, op: 'insert', id, before: null, after: x }); else { const [p, q] = diff(o, x); if (Object.keys(q as any).length) changes.push({ t, op: 'update', id, before: p, after: q }); } }
          for (const [id, x] of a) if (!b.has(id)) changes.push({ t, op: 'delete', id, before: x, after: null });
        }
        note(changes.slice(0, 60)); keep();
      }
      return r.result;
    },
    async insert(t, rows) { await edit((d) => d[t].push(...rows.map((r) => ({ created_at: new Date().toISOString(), ...structuredClone(r) })))); note(rows.map((r) => ({ t, op: 'insert', id: r.id, before: null, after: r }))); keep(); },
    async update(t, id, v) { const [a, b] = diff(row(t, id), v); await edit((d) => { Object.assign(d[t].find((x: any) => x.id === id), structuredClone(v)); }); note([{ t, op: 'update', id, before: a, after: b }]); keep(); },
    async remove(t, ids) { note(ids.map((id) => ({ t, op: 'delete', id, before: row(t, id), after: null }))); await edit((d) => { for (const id of ids) { const i = d[t].findIndex((x: any) => x.id === id); if (i >= 0) d[t].splice(i, 1); cascade(d, t, id); } }); },
    async setting(key, value) { note([{ t: 'settings', op: 'update', id: key, before: { key, value: store.data.settings[key] }, after: { key, value } }]); await edit((d) => { d.settings[key] = structuredClone(value); }); },
    async college(v) { await edit((d) => { Object.assign(d.college, v); }); },
    async read(ids) { await edit((d) => { for (const n of d.notices) if (ids.includes(n.id)) n.read_at = new Date().toISOString(); }); },
    async history({ table, before, limit }) { const l = table ? log.filter((x) => x.tbl === table) : log, i = before ? l.findIndex((x) => x.id === before) + 1 : 0; return l.slice(i, i + limit); },
    watch(f) { subs.add(f); return () => subs.delete(f); },
  };
};
export { AppError, Engine };
export type { Op };
