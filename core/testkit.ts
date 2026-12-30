import assert from 'node:assert/strict';
import type { Data, Duty } from './types.ts';
import { seedData } from './seed.ts';
import { Engine, levelRank } from './engine.ts';
import { autofill, rng } from './solver.ts';
import { drawBlocks, planBlocks } from './plan.ts';
import { MemoryStore, run, type Actor } from './service.ts';
import { withDefaults } from './defaults.ts';
import { addDays, dow, localNow, minutesUntil, weekStart } from './time.ts';

export const ids = () => { let n = 0; return () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`; };
export const TODAY = '2027-03-03'; // a Wednesday
export const at = (d: string, t: string) => new Date(`${d}T${t}:00+05:30`);
export const NOW = at(TODAY, '10:00');
export const boss: Actor = { profile_id: 'boss', role: 'controller', name: 'Exam cell', person_id: null };
export const me = (id: string, role = 'faculty'): Actor => ({ profile_id: 'p-' + id, role, name: 'x', person_id: id });

export const fresh = (): MemoryStore => {
  const d = seedData(TODAY, ids());
  d.profiles.push({ id: 'boss', role: 'controller', person_id: null, name: 'Exam cell', email: '', active: true, must_change: false }, { id: 'boss2', role: 'controller', person_id: null, name: 'Second', email: '', active: true, must_change: false });
  return new MemoryStore(d);
};
export const act = async (s: MemoryStore, a: Actor, action: string, p: any = {}, when = NOW) => (await run(s, a, action, p, when)).result;
export const mid = (s: MemoryStore) => s.data.exams.find((e) => e.kind === 'mid')!;
export const gtu = (s: MemoryStore) => s.data.exams.find((e) => e.kind === 'gtu')!;
export const rule = (s: MemoryStore, key: string, v: any) => Object.assign(s.data.rules.find((r) => r.key === key)!, v);
export const ready = async (publish = true, kind = 'mid') => {
  const s = fresh(), e = kind === 'mid' ? mid(s) : gtu(s);
  await act(s, boss, 'exam.build', { exam_id: e.id });
  const f = autofill(s.data, e.id, { ms: 400 });
  await act(s, boss, 'exam.fill', { exam_id: e.id, items: f.items });
  if (publish) await act(s, boss, 'exam.publish', { exam_id: e.id, force: true });
  return s;
};
export const no = (p: Promise<any>, re: RegExp) => assert.rejects(p, (e: any) => { assert.match(e.message, re); return true; });
export const first = (s: MemoryStore, key = 'supervisor') => s.data.duties.filter((x) => x.exam_id === mid(s).id && x.duty_key === key && x.person_id)
  .sort((a, b) => { const g = (x: Duty) => s.data.sessions.find((y) => y.id === x.session_id)!; return (g(a).date + g(a).start_time).localeCompare(g(b).date + g(b).start_time); })[0];
export const sess = (s: MemoryStore, x: Duty) => s.data.sessions.find((y) => y.id === x.session_id)!;
