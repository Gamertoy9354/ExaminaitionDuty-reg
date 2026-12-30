import type { Block, Duty, Exam, Id, Paper, Session } from './types.ts';
import { Engine } from './engine.ts';

export type Built = { blocks: Block[]; duties: Duty[]; short: { students: number; rooms: number } | null };

/** Split a session's papers into rooms. Papers stay apart unless the college allows mixing. */
export const planBlocks = (en: Engine, exam: Exam, session: Session, id: () => Id): { blocks: Block[]; left: number } => {
  const c = { exam, date: session.date };
  const size = Math.max(1, +en.rule('block_size', c).value.n), mixed = !!en.rule('mixed_blocks', c).value.allowed;
  // Rooms already used by another exam at the same time are not free.
  const taken = new Set(en.d.blocks.filter((b) => {
    const o = en.session.get(b.session_id);
    return o && o.id !== session.id && o.status !== 'cancelled' && o.date === session.date && o.start_time < session.end_time && session.start_time < o.end_time && en.exam.get(o.exam_id)?.status !== 'archived';
  }).map((b) => b.room_id));
  const rooms = en.d.rooms.filter((r) => r.active && r.capacity > 0 && !taken.has(r.id)).sort((a, b) => a.sort - b.sort || a.code.localeCompare(b.code, 'en', { numeric: true }));
  const papers = (en.papersIn.get(session.id) ?? []).filter((p) => p.students > 0);
  const blocks: Block[] = [];
  let cur: Block | null = null, room = 0, left = 0;
  const cap = () => Math.min(size, rooms[room - 1]?.capacity ?? size);
  for (const p of papers) {
    let rest = p.students;
    if (!mixed) cur = null;
    while (rest > 0) {
      if (!cur || cur.students >= cap()) {
        if (room >= rooms.length) { left += rest; break; }
        const r = rooms[room++];
        cur = { id: id(), session_id: session.id, room_id: r.id, label: r.code, students: 0, paper_ids: [], extra_minutes: 0, note: null };
        blocks.push(cur);
      }
      const take = Math.min(rest, cap() - cur.students);
      cur.students += take; rest -= take;
      if (!cur.paper_ids.includes(p.id)) cur.paper_ids.push(p.id);
    }
  }
  return { blocks, left };
};

/** How many people of each kind a session needs, from the staffing rules. */
export const staffing = (en: Engine, exam: Exam, session: Session, blocks: Block[]): { duty_key: string; block_id: Id | null; n: number }[] => {
  const out: { duty_key: string; block_id: Id | null; n: number }[] = [];
  const students = blocks.reduce((n, b) => n + b.students, 0);
  if (!blocks.length) return out;
  for (const kind of en.d.settings.duties ?? []) {
    const r = en.rule('staff_' + kind.key, { exam, duty_key: kind.key, date: session.date });
    if (r.strength === 'off') continue;
    const v = r.value, over = (n: number) => (v.above != null && v.above !== '' && v.then != null && v.then !== '' && n > +v.above ? +v.then : +(v.n ?? 0));
    if (v.basis === 'block') for (const b of blocks) out.push({ duty_key: kind.key, block_id: b.id, n: over(b.students) });
    else if (v.basis === 'blocks') out.push({ duty_key: kind.key, block_id: null, n: Math.ceil(blocks.length / Math.max(1, +(v.every ?? 1))) * +(v.n ?? 0) });
    else out.push({ duty_key: kind.key, block_id: null, n: over(students) });
  }
  return out.filter((x) => x.n > 0);
};

export const newDuty = (id: Id, exam_id: Id, session_id: Id, block_id: Id | null, duty_key: string, idx: number): Duty => ({
  id, exam_id, session_id, block_id, duty_key, idx, person_id: null, pinned: false, status: 'open', points: 1, flags: {}, history: [],
});

/** Build the empty places for a session. Existing people are carried over when their room and role still exist. */
export const buildSession = (en: Engine, session: Session, id: () => Id, keepBlocks = false): Built => {
  const exam = en.exam.get(session.exam_id)!;
  const oldBlocks = en.d.blocks.filter((b) => b.session_id === session.id);
  const plan = keepBlocks ? { blocks: oldBlocks, left: 0 } : planBlocks(en, exam, session, id);
  if (!keepBlocks) for (const b of plan.blocks) {
    const o = oldBlocks.find((x) => x.room_id === b.room_id);
    if (o) { b.extra_minutes = o.extra_minutes; b.note = o.note; }
  }
  const draw = exam.room_mode === 'draw' && !session.drawn_at;
  const duties: Duty[] = [];
  for (const need of staffing(en, exam, session, plan.blocks))
    for (let i = 0; i < need.n; i++) {
      const same = duties.filter((x) => x.duty_key === need.duty_key && (draw || x.block_id === need.block_id)).length;
      duties.push(newDuty(id(), exam.id, session.id, draw ? null : need.block_id, need.duty_key, same));
    }
  const old = (en.bySession.get(session.id) ?? []).filter((x) => x.person_id);
  const roomOf = (bid: Id | null, bs: Block[]) => (bid ? bs.find((b) => b.id === bid)?.room_id ?? null : null);
  for (const o of old) {
    const free = (x: Duty) => !x.person_id && x.duty_key === o.duty_key;
    const t = duties.find((x) => free(x) && x.idx === o.idx && roomOf(x.block_id, plan.blocks) === roomOf(o.block_id, oldBlocks));
    if (t) Object.assign(t, { person_id: o.person_id, pinned: o.pinned, status: o.status, why: o.why, override_reason: o.override_reason, assigned_at: o.assigned_at, confirmed_at: o.confirmed_at, flags: o.flags, history: o.history });
  }
  return { blocks: plan.blocks, duties, short: plan.left ? { students: plan.left, rooms: Math.ceil(plan.left / Math.max(1, +en.rule('block_size', { exam }).value.n)) } : null };
};

/**
 * Draw blocks at random, as university observers do. Randomly ordered matching, so every allowed
 * arrangement is possible but nobody lands on a block that a Block rule forbids.
 */
export const drawBlocks = (en: Engine, session: Session, rnd: () => number): { duty: Duty; block_id: Id }[] | null => {
  const exam = en.exam.get(session.exam_id)!;
  const blocks = en.d.blocks.filter((b) => b.session_id === session.id);
  const kinds = new Set(staffing(en, exam, session, blocks).filter((x) => x.block_id).map((x) => x.duty_key));
  const shuffle = <T>(a: T[]): T[] => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const result: { duty: Duty; block_id: Id }[] = [];
  for (const kind of kinds) {
    const places = shuffle(staffing(en, exam, session, blocks).filter((x) => x.duty_key === kind && x.block_id).flatMap((x) => Array(x.n).fill(x.block_id as Id) as Id[]));
    const seats = shuffle((en.bySession.get(session.id) ?? []).filter((x) => x.duty_key === kind));
    const staffed = seats.filter((x) => x.person_id), empty = seats.filter((x) => !x.person_id);
    const okFor = staffed.map((d) => shuffle(places.map((_, i) => i).filter((i) => {
      const probe = { ...d, block_id: places[i] };
      return !en.check(d.person_id!, probe).issues.some((x) => x.strength === 'block' && ['own_subject', 'own_department', 'relative'].includes(x.key) || x.strength === 'block' && x.key.startsWith('custom:'));
    })));
    const takenBy: number[] = Array(places.length).fill(-1);
    const seek = (i: number, seen: Set<number>): boolean => {
      for (const j of okFor[i]) {
        if (seen.has(j)) continue;
        seen.add(j);
        if (takenBy[j] < 0 || seek(takenBy[j], seen)) { takenBy[j] = i; return true; }
      }
      return false;
    };
    for (let i = 0; i < staffed.length; i++) if (!seek(i, new Set())) return null;
    takenBy.forEach((i, j) => { if (i >= 0) result.push({ duty: staffed[i], block_id: places[j] }); });
    const open = places.filter((_, j) => takenBy[j] < 0);
    empty.forEach((d, i) => { if (open[i]) result.push({ duty: d, block_id: open[i] }); });
  }
  return result;
};

export const paperText = (en: Engine, p: Paper): string => [en.subject.get(p.subject_id ?? '')?.name, en.grp.get(p.group_id ?? '')?.name].filter(Boolean).join(', ');
