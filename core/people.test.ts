import test from 'node:test';
import assert from 'node:assert/strict';
import type { Duty } from './types.ts';
import { Engine } from './engine.ts';
import { rng } from './solver.ts';
import { drawBlocks } from './plan.ts';
import { addDays } from './time.ts';
import { act, at, boss, first, gtu, me, mid, no, ready, rule, sess } from './testkit.ts';


test('permissions: faculty cannot act for others or touch the board', async () => {
  const s = await ready(), x = first(s), other = s.data.people.find((p) => p.id !== x.person_id)!;
  await no(act(s, me(other.id), 'duty.confirm', { duty_id: x.id }), /not yours/);
  for (const [a, p] of [['duty.assign', { duty_id: x.id, person_id: other.id }], ['exam.publish', { exam_id: x.exam_id }], ['exam.fill', { exam_id: x.exam_id }], ['session.draw', { session_id: x.session_id }], ['message.send', { title: 'x' }], ['duty.checkin', { duty_id: x.id, state: 'present' }], ['tick', {}]] as any) await assert.rejects(act(s, me(other.id), a, p));
  await no(act(s, boss, 'constructor', {}), /Unknown/);
  const coord = s.data.people.find((p) => p.department_id !== other.department_id)!;
  await no(act(s, me(coord.id, 'coordinator'), 'duty.assign', { duty_id: x.id, person_id: other.id }), /own department/);
});

test('sick at 8:10: exam cell is told, standby moves in, points follow the replacement', async () => {
  const s = await ready(), x = first(s), day = sess(s, x).date, sick = x.person_id!, m = at(day, '08:10');
  await no(act(s, me(sick), 'duty.decline', { duty_id: x.id }, m), /reason/);
  const r = await act(s, me(sick), 'duty.decline', { duty_id: x.id, reason: 'Unwell' }, m);
  assert.equal(r.late, true);
  assert.equal(s.data.notices.filter((n) => n.kind === 'declined').length, 2);
  const list = new Engine(s.data).suggest(s.data.duties.find((y) => y.id === x.id)!);
  assert.ok(list[0].standby, 'standby is offered first');
  const sub = list[0].person.id, sb = list[0].standby!.id;
  await act(s, boss, 'duty.replace', { duty_id: x.id, person_id: sub }, m);
  assert.equal(s.data.duties.find((y) => y.id === x.id)!.person_id, sub);
  assert.equal(s.data.duties.find((y) => y.id === sb)!.person_id, null);
  assert.ok(s.data.notices.some((n) => n.person_id === sub && n.kind === 'published'));
  assert.ok(!s.data.duties.some((y) => y.session_id === x.session_id && y.person_id === sick));
});

test('automatic replacement when the college switches it on', async () => {
  const s = await ready(); rule(s, 'replace', { value: { auto: true, minutes: 10 } });
  const x = first(s), sick = x.person_id!;
  await act(s, me(sick), 'duty.decline', { duty_id: x.id, reason: 'Unwell' }, at(sess(s, x).date, '08:10'));
  const y = s.data.duties.find((z) => z.id === x.id)!;
  assert.ok(y.person_id && y.person_id !== sick);
});

test('offers: accept, expire, and only for the right person', async () => {
  const s = await ready(), x = first(s), m = at(sess(s, x).date, '08:15');
  const [a, b] = new Engine(s.data).suggest(x).filter((q) => !q.standby);
  await act(s, boss, 'duty.replace', { duty_id: x.id, person_id: a.person.id, mode: 'offer' }, m);
  const o = s.data.offers[0];
  await no(act(s, me(b.person.id), 'offer.answer', { offer_id: o.id, accept: true }, m), /not for you/);
  await no(act(s, me(a.person.id), 'offer.answer', { offer_id: o.id, accept: true }, at(sess(s, x).date, '08:40')), /ended/);
  await act(s, me(a.person.id), 'offer.answer', { offer_id: o.id, accept: true }, m);
  const y = s.data.duties.find((z) => z.id === x.id)!; assert.equal(y.person_id, a.person.id); assert.equal(y.status, 'confirmed');
});

test('swap: only possible partners, both agree, exam cell approves', async () => {
  const s = await ready();
  let x!: Duty, opt: any;
  for (const y of s.data.duties.filter((z) => z.exam_id === mid(s).id && z.duty_key === 'supervisor' && z.person_id)) { const l = await act(s, me(y.person_id!), 'swap.options', { duty_id: y.id }); const g = l.find((q: any) => q.trade.length); if (g) { x = y; opt = g; break; } }
  assert.ok(x); const a = x.person_id!, b = opt.person_id, od = opt.trade[0].duty_id;
  await act(s, me(a), 'swap.request', { duty_id: x.id, to_person: b, other_duty_id: od, reason: 'Travel' });
  const w = s.data.swaps[0];
  await no(act(s, boss, 'swap.decide', { swap_id: w.id, ok: true }), /not agreed/);
  await act(s, me(b), 'swap.answer', { swap_id: w.id, accept: true });
  assert.equal(s.data.duties.find((z) => z.id === x.id)!.person_id, a, 'nothing moves before approval');
  await act(s, boss, 'swap.decide', { swap_id: w.id, ok: true });
  assert.equal(s.data.duties.find((z) => z.id === x.id)!.person_id, b); assert.equal(s.data.duties.find((z) => z.id === od)!.person_id, a);
  assert.deepEqual(new Engine(s.data).problems(x.exam_id, 'approval'), []);
  rule(s, 'swaps', { strength: 'off' });
  await no(act(s, me(b), 'swap.options', { duty_id: x.id }), /switched off/);
});

test('leave goes through each approver and flags duties', async () => {
  const s = await ready(), x = first(s), p = s.data.people.find((q) => q.id === x.person_id)!, day = sess(s, x).date;
  const r = await act(s, me(p.id), 'leave.request', { kind: 'casual', from_date: day, to_date: day, reason: 'Wedding' });
  assert.equal(r.status, 'requested');
  const hod = s.data.people.find((q) => q.department_id === p.department_id && q.id !== p.id)!, stranger = s.data.people.find((q) => q.department_id !== p.department_id)!;
  await no(act(s, me(stranger.id, 'hod'), 'leave.decide', { leave_id: r.id, ok: true }), /own department/);
  assert.equal((await act(s, me(hod.id, 'hod'), 'leave.decide', { leave_id: r.id, ok: true })).status, 'requested');
  const f = await act(s, boss, 'leave.decide', { leave_id: r.id, ok: true });
  assert.equal(f.status, 'approved'); assert.ok(f.clashes.some((c: any) => c.duty_id === x.id));
  assert.equal(new Engine(s.data).check(p.id, s.data.duties.find((y) => y.id === x.id)!).level, 'block');
});

test('postponing rechecks everyone and only frees people who now clash', async () => {
  const s = await ready(), x = first(s), n = s.data.duties.filter((y) => y.session_id === x.session_id && y.person_id).length;
  const r = await act(s, boss, 'session.move', { session_id: x.session_id, date: addDays(mid(s).end_date, 1), start_time: '10:30', end_time: '13:00', release: true });
  assert.equal(r.kept + r.clash.length, n);
  assert.equal(mid(s).end_date, sess(s, x).date);
  assert.ok(s.data.duties.filter((y) => y.session_id === x.session_id && y.person_id).every((y) => y.status === 'assigned'));
  assert.deepEqual(new Engine(s.data).problems(x.exam_id, 'approval').filter((q) => q.duty.session_id === x.session_id), []);
});

test('random draw: rooms hidden first, everyone placed once, own subject respected', async () => {
  const s = await ready(true, 'gtu'), e = gtu(s), x = s.data.sessions.find((y) => y.exam_id === e.id)!;
  const sup = () => s.data.duties.filter((y) => y.session_id === x.id && y.duty_key === 'supervisor');
  assert.ok(sup().every((y) => !y.block_id));
  assert.ok(s.data.notices.every((n) => !/Block [ABC]-/.test(n.body)));
  await act(s, boss, 'session.draw', { session_id: x.id });
  const blocks = s.data.blocks.filter((b) => b.session_id === x.id);
  assert.equal(new Set(sup().map((y) => y.block_id)).size, blocks.length);
  const en = new Engine(s.data);
  for (const y of sup()) assert.ok(!en.check(y.person_id!, y).issues.some((i) => i.key === 'own_subject' && i.strength === 'block'));
  const seen = new Set<string>(); const d0 = structuredClone(s.data); d0.duties.forEach((y: Duty) => { if (y.duty_key === 'supervisor' && y.exam_id === e.id) y.block_id = null; });
  for (let i = 1; i <= 40; i++) { const g = new Engine(d0), r = drawBlocks(g, g.session.get(x.id)!, rng(i))!; seen.add(r.find((q) => q.duty.id === sup()[0].id)!.block_id); }
  assert.ok(seen.size > 4, 'the draw really varies');
});
