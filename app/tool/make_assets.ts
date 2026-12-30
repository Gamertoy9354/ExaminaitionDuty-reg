// Writes assets/defaults.json and assets/demo.json from the shared core, so the app never carries its own copy of the rules.
// Run from the repository root: node app/tool/make_assets.ts
import { writeFileSync } from 'node:fs';
import { CATALOG } from '../../core/catalog.ts';
import { DEFAULTS } from '../../core/defaults.ts';
import { seedData } from '../../core/seed.ts';
import { rng, autofill } from '../../core/solver.ts';
import { MemoryStore, run, type Actor } from '../../core/service.ts';
import { addDays } from '../../core/time.ts';

const out = (f: string, x: any) => writeFileSync(new URL(`../assets/${f}`, import.meta.url), JSON.stringify(x));
out('defaults.json', { settings: DEFAULTS, rules: Object.fromEntries(CATALOG.map((c) => [c.key, { strength: c.strength, value: c.value }])) });

// The demo starts on a Wednesday. The app moves every date so that this day is today.
const BASE = '2026-12-30', at = new Date(`${addDays(BASE, -2)}T10:00:00+05:30`), r = rng(7);
const uid = () => 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => Math.floor(r() * 16).toString(16));
const real = Object.getOwnPropertyDescriptor(globalThis, 'crypto')!;
Object.defineProperty(globalThis, 'crypto', { configurable: true, value: { ...(real.get?.call(globalThis) ?? {}), randomUUID: uid } });
const store = new MemoryStore(seedData(BASE, uid, 60, BASE)), boss: Actor = { role: 'controller', profile_id: 'demo-controller', name: 'Exam cell' };
const go = async (a: Actor, n: string, p: any) => (await run(store, a, n, p, at)).result, [mid] = store.data.exams;
await go(boss, 'exam.build', { exam_id: mid.id });
await go(boss, 'exam.fill', { exam_id: mid.id, items: autofill(store.data, mid.id, { ms: 800, seed: 3 }).items });
await go(boss, 'exam.publish', { exam_id: mid.id, force: true });
const d = store.data, date = (x: any) => d.sessions.find((s) => s.id === x.session_id)!.date, faculty = (id: string) => id;
const mine = new Map<string, any[]>();
for (const x of d.duties) if (x.person_id && x.duty_key === 'supervisor') mine.set(x.person_id, [...(mine.get(x.person_id) ?? []), x]);
const [who] = [...mine].filter(([, l]) => l.some((x) => date(x) > BASE)).sort((a, b) => b[1].length - a[1].length)[0];
// Someone asks our person to swap, and someone else has to be replaced.
for (const x of d.duties.filter((q) => q.person_id && q.person_id !== who && q.duty_key === 'supervisor' && date(q) > BASE)) {
  const o = (await go({ role: 'faculty', person_id: x.person_id, name: 'x' }, 'swap.options', { duty_id: x.id })).find((q: any) => q.person_id === who && q.trade.length);
  if (o) { await go({ role: 'faculty', person_id: x.person_id, name: 'x' }, 'swap.request', { duty_id: x.id, to_person: who, other_duty_id: o.trade[0].duty_id, reason: 'Travelling that morning' }); break; }
}
const keep = store.data, me = keep.people.find((p) => p.id === faculty(who))!;
for (const [i, x] of keep.duties.entries()) if (x.person_id && x.person_id !== who && i % 4) x.status = 'confirmed';
out('demo.json', { base: BASE, me: { id: 'demo-faculty', role: 'faculty', person_id: who, name: me.name, email: me.email, active: true, must_change: false },
  data: { ...keep, exams: [mid].map((e) => keep.exams.find((x) => x.id === e.id)), sessions: keep.sessions.filter((s) => s.exam_id === mid.id), papers: [], timetable: [], relations: [], settings: { general: keep.settings.general },
    people: keep.people.map((p) => ({ id: p.id, name: p.name, code: p.code, department_id: p.department_id, designation_id: p.designation_id, phone: p.phone, prefs: p.prefs })),
    duties: keep.duties.filter((x) => x.exam_id === mid.id).map(({ history, why, ...x }) => x), rules: [], profiles: [] } });
