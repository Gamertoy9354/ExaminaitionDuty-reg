import test from 'node:test';
import assert from 'node:assert/strict';
import { Engine } from './engine.ts';
import { autofill } from './solver.ts';
import { planBlocks } from './plan.ts';
import { withDefaults } from './defaults.ts';
import { addDays, dow, localNow, minutesUntil, weekStart } from './time.ts';
import { TODAY, act, boss, first, fresh, gtu, ids, me, mid, no, ready, rule, sess } from './testkit.ts';


test('dates and times', () => {
  assert.equal(dow('2027-03-01'), 1); assert.equal(dow('2027-03-07'), 7);
  assert.equal(weekStart('2027-03-07'), '2027-03-01'); assert.equal(addDays('2027-02-28', 1), '2027-03-01');
  const n = localNow('Asia/Kolkata', new Date('2027-03-01T20:00:00Z'));
  assert.deepEqual([n.date, n.time], ['2027-03-02', '01:30']);
  assert.equal(minutesUntil(n, '2027-03-02', '10:30'), 540);
});

test('sample timetable never puts a teacher or class in two places', () => {
  const s = fresh();
  for (const k of ['person_id', 'group_id'] as const) { const seen = new Set(); for (const t of s.data.timetable) { const x = `${t[k]}-${t.day}-${t.start_time}`; assert.ok(!seen.has(x)); seen.add(x); } }
});

test('block count: 110 + 40 students need 6 rooms apart and 5 rooms mixed', () => {
  const s = fresh(), d = s.data, x = d.sessions[0];
  d.papers = d.papers.filter((p) => p.session_id !== x.id);
  d.papers.push({ id: 'a', session_id: x.id, subject_id: d.subjects[0].id, group_id: d.groups[0].id, students: 110 }, { id: 'b', session_id: x.id, subject_id: d.subjects[6].id, group_id: d.groups[3].id, students: 40 });
  const go = () => { const en = new Engine(d); return planBlocks(en, en.exam.get(x.exam_id)!, x, ids()); };
  assert.equal(go().blocks.length, 6);
  rule(s, 'mixed_blocks', { value: { allowed: true } });
  const m = go(); assert.equal(m.blocks.length, 5); assert.equal(m.blocks.reduce((n, b) => n + b.students, 0), 150);
  d.rooms.forEach((r, i) => { r.active = i < 2; });
  assert.equal(go().left, 90);
});

test('staffing follows its rules', async () => {
  const s = fresh(), e = mid(s);
  rule(s, 'staff_squad', { strength: 'warn' });
  await act(s, boss, 'exam.build', { exam_id: e.id });
  const x = s.data.sessions.find((y) => y.exam_id === e.id)!, b = s.data.blocks.filter((y) => y.session_id === x.id).length;
  const n = (k: string) => s.data.duties.filter((y) => y.session_id === x.id && y.duty_key === k).length;
  assert.equal(n('supervisor'), b); assert.equal(n('reliever'), Math.ceil(b / 10)); assert.equal(n('standby'), 1); assert.equal(n('senior'), 1); assert.equal(n('squad'), 3 * Math.ceil(b / 10)); assert.equal(n('support'), 0);
});

test('auto-fill fills everything, breaks no hard rule and is fair', async () => {
  for (const kind of ['mid', 'gtu']) {
    const s = await ready(false, kind), e = kind === 'mid' ? mid(s) : gtu(s);
    const list = s.data.duties.filter((x) => x.exam_id === e.id), en = new Engine(s.data);
    assert.equal(list.filter((x) => !x.person_id).length, 0, kind + ' has empty places');
    assert.deepEqual(en.problems(e.id, 'approval'), []);
    const t = en.targets(e.id), sum = [...t.values()].reduce((a, b) => a + b, 0), work = list.reduce((a, x) => a + en.pointsFor(x), 0);
    assert.ok(Math.abs(sum - work) < 0.01, 'targets add up to the work');
    const gap = [...t].map(([p, v]) => Math.abs(en.load(p, e.id) - v));
    assert.ok(Math.max(...gap) <= 1.6, `${kind} worst gap ${Math.max(...gap)}`);
  }
});

test('auto-fill keeps pinned people', async () => {
  const s = await ready(false), e = mid(s), x = first(s);
  x.pinned = true; const who = x.person_id;
  const f = autofill(s.data, e.id, { ms: 200, restart: true });
  assert.ok(!f.items.some((i) => i.duty_id === x.id));
  await act(s, boss, 'exam.fill', { exam_id: e.id, items: f.items, replace: true });
  assert.equal(s.data.duties.find((y) => y.id === x.id)!.person_id, who);
  assert.deepEqual(new Engine(s.data).problems(e.id, 'approval'), []);
});

test('not enough people: leaves places empty and explains why', async () => {
  const s = fresh(), e = mid(s);
  s.data.people.forEach((p, i) => { if (i > 9) p.active = false; });
  await act(s, boss, 'exam.build', { exam_id: e.id });
  const f = autofill(s.data, e.id, { ms: 200 });
  assert.ok(f.empty.length > 0);
  const w = new Engine(s.data).whyNot(s.data.sessions.find((x) => x.exam_id === e.id)!.id);
  assert.equal(w.free + w.warn + w.reasons.reduce((n, r) => n + r.n, 0), w.total);
});

test('own subject is refused, and one rule change allows it', async () => {
  const s = fresh(), e = mid(s);
  await act(s, boss, 'exam.build', { exam_id: e.id });
  rule(s, 'class_clash', { strength: 'off' });
  const b = s.data.blocks[0], p = s.data.papers.find((x) => x.id === b.paper_ids[0])!, duty = s.data.duties.find((x) => x.block_id === b.id)!;
  const t = s.data.people.find((x) => x.subject_ids.includes(p.subject_id!) && x.active && !s.data.absences.some((a) => a.person_id === x.id))!;
  await no(act(s, boss, 'duty.assign', { duty_id: duty.id, person_id: t.id }), /Teaches/);
  rule(s, 'own_subject', { strength: 'off' });
  await act(s, boss, 'duty.assign', { duty_id: duty.id, person_id: t.id });
  assert.equal(s.data.duties.find((x) => x.id === duty.id)!.person_id, t.id);
});

test('the most specific rule wins, and dates are respected', () => {
  const s = fresh(), p = s.data.people[3], base = rule(s, 'max_day', {});
  s.data.rules.push({ ...base, id: 'dept', value: { n: 1 }, scope: { department_id: p.department_id! } }, { ...base, id: 'person', value: { n: 3 }, scope: { person_id: p.id } }, { ...base, id: 'dated', value: { n: 5 }, scope: { person_id: p.id }, from_date: '2027-05-01', to_date: '2027-05-31' });
  const en = new Engine(s.data);
  assert.equal(en.rule('max_day', { person: p, date: TODAY }).value.n, 3);
  assert.equal(en.rule('max_day', { person: p, date: '2027-05-10' }).value.n, 5);
  assert.equal(en.rule('max_day', { person: s.data.people.find((x) => x.department_id === p.department_id && x.id !== p.id)!, date: TODAY }).value.n, 1);
  assert.equal(en.rule('max_day', { person: s.data.people.find((x) => x.department_id !== p.department_id)!, date: TODAY }).value.n, 2);
});

test('even the most basic rule can be switched off', async () => {
  const s = await ready(false), a = first(s), b = s.data.duties.find((x) => x.session_id === a.session_id && x.duty_key === 'reliever')!;
  for (const k of ['max_exam', 'who_can', 'new_staff']) rule(s, k, { strength: 'off' });
  await no(act(s, boss, 'duty.assign', { duty_id: b.id, person_id: a.person_id }), /Already on/);
  rule(s, 'double_booking', { strength: 'off' });
  await act(s, boss, 'duty.assign', { duty_id: b.id, person_id: a.person_id });
});

test('class clash asks for a reason; cover removes the clash; GTU week suspends classes', async () => {
  const s = fresh(), e = mid(s);
  await act(s, boss, 'exam.build', { exam_id: e.id });
  let hit: any;
  const en = new Engine(s.data);
  for (const x of s.data.duties.filter((y) => y.exam_id === e.id && y.duty_key === 'supervisor')) for (const p of s.data.people) { const c = en.check(p.id, x); if (c.level === 'approval' && c.issues.filter((i) => i.strength === 'approval').every((i) => i.key === 'class_clash') && en.clashingClasses(p.id, x).length === 1) { hit = { x, p }; break; } }
  assert.ok(hit);
  await no(act(s, boss, 'duty.assign', { duty_id: hit.x.id, person_id: hit.p.id }), /reason/);
  const coord = me(hit.p.id, 'coordinator');
  await no(act(s, coord, 'duty.assign', { duty_id: hit.x.id, person_id: hit.p.id, reason: 'x' }), /cannot approve/);
  await act(s, boss, 'duty.assign', { duty_id: hit.x.id, person_id: hit.p.id, reason: 'Class moved' });
  const per = new Engine(s.data).clashingClasses(hit.p.id, s.data.duties.find((y) => y.id === hit.x.id)!)[0], date = sess(s, hit.x).date;
  const sub = s.data.people.find((p) => p.id !== hit.p.id && p.active)!;
  await act(s, boss, 'cover.set', { duty_id: hit.x.id, period_id: per.id, date, person_id: sub.id });
  assert.equal(new Engine(s.data).clashingClasses(hit.p.id, s.data.duties.find((y) => y.id === hit.x.id)!).length, 0);
  s.data.exams.find((y) => y.id === e.id)!.class_policy = 'suspended'; s.data.covers = [];
  assert.equal(new Engine(s.data).clashingClasses(hit.p.id, hit.x).length, 0);
});

test('publishing: warns about gaps, tells each person once, and can need sign-off', async () => {
  const s = await ready(false), e = mid(s);
  const x = first(s); await act(s, boss, 'duty.clear', { duty_id: x.id });
  await no(act(s, boss, 'exam.publish', { exam_id: e.id }), /1 place is still empty/);
  rule(s, 'signoff', { strength: 'approval' });
  s.data.settings.roles = { ...withDefaults({}).roles, chief: { name: 'Chief', can: ['publish'] } };
  await no(act(s, me('z', 'chief'), 'exam.publish', { exam_id: e.id, force: true }), /sign-off/);
  await act(s, boss, 'exam.publish', { exam_id: e.id, force: true });
  const people = new Set(s.data.duties.filter((y) => y.exam_id === e.id && y.person_id).map((y) => y.person_id));
  assert.equal(s.data.notices.length, people.size);
  assert.equal(new Set(s.data.notices.map((n) => n.person_id)).size, people.size);
  assert.ok(s.data.notices.every((n) => !/[{}]/.test(n.title + n.body)));
});
