import test from 'node:test';
import assert from 'node:assert/strict';
import type { Data, Duty } from './types.ts';
import { seedData } from './seed.ts';
import { Engine, levelRank } from './engine.ts';
import { autofill } from './solver.ts';
import { MemoryStore } from './service.ts';
import { addDays } from './time.ts';
import { TODAY, act, at, boss, first, fresh, gtu, ids, me, mid, no, ready, rule, sess } from './testkit.ts';


test('check-in with code, late marking, no-show alert, reminders sent once', async () => {
  const s = await ready(), x = first(s), day = sess(s, x).date, who = me(x.person_id!);
  const t0 = await act(s, { system: true, role: 'system', name: 'Clock' }, 'tick', {}, at(addDays(day, -1), '18:05')); assert.ok(t0.evening > 0);
  const again = await act(s, { system: true, role: 'system', name: 'Clock' }, 'tick', {}, at(addDays(day, -1), '18:10')); assert.equal(again.evening, undefined);
  await no(act(s, who, 'duty.checkin', { duty_id: x.id, code: '1' }, at(day, '07:00')), /90 minutes/);
  await no(act(s, who, 'duty.checkin', { duty_id: x.id, code: '' }, at(day, '09:40')), /not started/);
  const { code } = await act(s, boss, 'session.code', { session_id: x.session_id }, at(day, '09:30'));
  await no(act(s, who, 'duty.checkin', { duty_id: x.id, code: 'nope' }, at(day, '09:40')), /not right/);
  assert.equal((await act(s, who, 'duty.checkin', { duty_id: x.id, code }, at(day, '09:44'))).late, false);
  const y = s.data.duties.find((z) => z.session_id === x.session_id && z.duty_key === 'supervisor' && z.id !== x.id)!;
  const t = await act(s, { system: true, role: 'system', name: 'Clock' }, 'tick', {}, at(day, '10:01'));
  assert.ok(t.late > 0 && t.noshow > 0);
  assert.ok(!s.data.duties.find((z) => z.id === x.id)!.flags.late, 'a person who checked in is left alone');
  assert.equal((await act(s, me(y.person_id!), 'duty.checkin', { duty_id: y.id, code }, at(day, '10:05'))).late, true);
});

test('closing an exam carries the balance to the next one', async () => {
  const s = await ready(), e = mid(s), x = first(s), p = x.person_id!;
  await no(act(s, boss, 'exam.close', { exam_id: e.id }), /not finished/);
  await act(s, boss, 'duty.checkin', { duty_id: x.id, state: 'absent' });
  await act(s, boss, 'exam.close', { exam_id: e.id }, at(addDays(e.end_date, 1), '10:00'));
  const r = mid(s).result!; assert.ok(r[p]);
  const en = new Engine(s.data), g = gtu(s), hi = Object.entries(r).sort((a, b) => (b[1].points - b[1].target) - (a[1].points - a[1].target))[0];
  await act(s, boss, 'exam.build', { exam_id: g.id });
  const w = new Engine(s.data).targets(g.id).get(hi[0])!; rule(s, 'carry', { strength: 'off' });
  assert.ok(w < new Engine(s.data).targets(g.id).get(hi[0])!); assert.ok(en);
  await no(act(s, boss, 'duty.clear', { duty_id: x.id }), /closed/);
});

test('rules the college writes itself', async () => {
  const s = fresh(), e = mid(s), dep = s.data.departments[4];
  await act(s, boss, 'exam.build', { exam_id: e.id });
  const add = (id: string, when: any[], effect: any, strength: any = 'block', match: any = 'all') => s.data.rules.push({ id, key: 'custom', title: 'Our rule ' + id, strength, value: {}, weight: 5, scope: {}, enabled: true, sort: 99, custom: { match, when, effect } });
  add('sat', [{ f: 'designation', op: 'is', v: s.data.designations[0].id }], { type: 'flag' });
  add('cap', [{ f: 'department', op: 'is', v: dep.id }], { type: 'limit', n: 1, per: 'session', by: 'department' });
  const f = autofill(s.data, e.id, { ms: 300 }); await act(s, boss, 'exam.fill', { exam_id: e.id, items: f.items });
  const P = new Map(s.data.people.map((p) => [p.id, p]));
  for (const x of s.data.sessions.filter((y) => y.exam_id === e.id)) { const on = s.data.duties.filter((y) => y.session_id === x.id && y.person_id).map((y) => P.get(y.person_id!)!); assert.ok(on.filter((p) => p.department_id === dep.id).length <= 1); assert.ok(on.every((p) => p.designation_id !== s.data.designations[0].id)); }
});

test('two admins at once: the second save is re-checked, never silently overwritten', async () => {
  const s = await ready(false), [a, b] = s.data.duties.filter((x) => x.session_id === first(s).session_id && x.duty_key === 'supervisor').slice(0, 2);
  await act(s, boss, 'duty.clear', { duty_id: a.id }); await act(s, boss, 'duty.clear', { duty_id: b.id });
  const en = new Engine(s.data), who = s.data.people.find((p) => [a, b].every((x) => levelRank(en.check(p.id, s.data.duties.find((y) => y.id === x.id)!).level) < 3))!;
  const res = await Promise.allSettled([act(s, boss, 'duty.assign', { duty_id: a.id, person_id: who.id }), act(s, { ...boss, profile_id: 'boss2' }, 'duty.assign', { duty_id: b.id, person_id: who.id })]);
  assert.equal(res.filter((r) => r.status === 'fulfilled').length, 1, 'the same person cannot be taken twice');
  assert.equal(s.data.duties.filter((x) => x.session_id === a.session_id && x.person_id === who.id).length, 1);
});

test('moving onto a taken place exchanges the two people', async () => {
  const s = await ready(false), en = new Engine(s.data), l = s.data.duties.filter((x) => x.session_id === first(s).session_id && x.duty_key === 'supervisor');
  let pair: Duty[] | null = null;
  for (const a of l) for (const b of l) if (!pair && a !== b && levelRank(en.check(a.person_id!, b, new Set([a.id])).level) < 3 && levelRank(en.check(b.person_id!, a, new Set([b.id])).level) < 3) pair = [a, b];
  const [a, b] = pair!, [p, q] = [a.person_id, b.person_id];
  await act(s, boss, 'duty.move', { from: a.id, to: b.id });
  assert.equal(s.data.duties.find((x) => x.id === a.id)!.person_id, q); assert.equal(s.data.duties.find((x) => x.id === b.id)!.person_id, p);
});

test('rebuilding keeps people whose room still exists', async () => {
  const s = await ready(false), e = mid(s), n = s.data.duties.filter((x) => x.person_id).length;
  const r = await act(s, boss, 'exam.build', { exam_id: e.id });
  assert.equal(r.dropped, 0); assert.equal(s.data.duties.filter((x) => x.person_id).length, n);
});

test('college size: 150 people and a large exam stay quick', async () => {
  const d: Data = seedData(TODAY, ids(), 150), s = new MemoryStore(d), e = gtu(s);
  await act(s, boss, 'exam.build', { exam_id: e.id });
  const t = Date.now(), f = autofill(s.data, e.id, { ms: 1500 }), took = Date.now() - t;
  assert.equal(f.empty.length, 0); assert.ok(took < 6000, `${took} ms`);
  const t2 = Date.now(); await act(s, boss, 'exam.fill', { exam_id: e.id, items: f.items }); assert.ok(Date.now() - t2 < 1500, `save ${Date.now() - t2} ms`);
});
