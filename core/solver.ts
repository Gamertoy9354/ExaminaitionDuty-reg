import type { Data, Duty, Id } from './types.ts';
import { Engine, levelRank, round } from './engine.ts';

export type FillOptions = { ms?: number; allowWarn?: boolean; sessionIds?: Id[]; restart?: boolean; seed?: number; onProgress?: (done: number) => void };
export type FillResult = { items: { duty_id: Id; person_id: Id; why: string }[]; empty: Id[]; before: number; after: number; tries: number };

/** Small seeded random generator, so a run can be repeated exactly in tests. */
export const rng = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

/**
 * Auto-fill. Three stages:
 *  1. Fill the hardest places first, each with the person furthest below their fair share.
 *  2. For places still empty, move someone out of another place that is easier to refill.
 *  3. Keep improving fairness and preferences until time runs out.
 * Nothing it returns breaks a Block or Approval rule, and pinned people never move.
 */
export const autofill = (data: Data, examId: Id, o: FillOptions = {}): FillResult => {
  const en = new Engine({ ...data, duties: data.duties.map((x) => ({ ...x })) });
  const rnd = rng(o.seed ?? 7), limit = o.allowWarn === false ? 1 : 2, started = Date.now(), budget = o.ms ?? 2500;
  const wanted = o.sessionIds && new Set(o.sessionIds);
  const seats = (en.byExam.get(examId) ?? []).filter((x) => en.session.get(x.session_id)?.status !== 'cancelled' && (!wanted || wanted.has(x.session_id)));
  const free = seats.filter((x) => !(x.person_id && x.pinned) && x.status !== 'confirmed');
  if (o.restart) for (const x of free) en.put(x, null);
  const movable = free.filter((x) => !x.person_id || o.restart);
  const targets = en.targets(examId), exam = en.exam.get(examId)!;
  const pts = new Map(seats.map((x) => [x.id, en.pointsFor(x)]));
  const people = data.people.filter((p) => p.active).map((p) => p.id);
  const minEach = en.rule('min_exam', { exam }), shareWeight = en.rule('share', { exam }).weight / 8 || 1;

  // Reasons that do not depend on who else is assigned are worked out once.
  const fixed = new Set(['inactive', 'who_can', 'exempt_designation', 'on_leave', 'leave_pending', 'external_duty', 'exemption', 'off_hours', 'vacation', 'class_clash', 'own_subject', 'own_department', 'relative']);
  const candidates = new Map<Id, Id[]>();
  for (const s of movable) candidates.set(s.id, people.filter((p) => !en.check(p, s).issues.some((i) => fixed.has(i.key) && levelRank(i.strength) > limit)));

  const fair = (pid: Id): number => {
    const t = targets.get(pid);
    const l = en.load(pid, examId);
    if (t === undefined) return l * l * 2 + l; // allowed for this duty, but not part of the shared pool
    let c = (l - t) ** 2 * shareWeight;
    if (minEach.strength !== 'off' && t > 0) c += Math.max(0, +minEach.value.n - l) * minEach.weight * 0.15;
    return c;
  };
  const issueCost = (pid: Id, s: Duty): number => {
    const c = en.check(pid, s);
    if (levelRank(c.level) > limit) return Infinity;
    let n = 0;
    for (const i of c.issues) n += i.strength === 'warn' ? 4 : i.weight * 0.2;
    return n;
  };
  const personCost = (pid: Id): number => {
    let n = fair(pid);
    for (const x of en.byPerson.get(pid) ?? []) if (x.exam_id === examId) { const c = issueCost(pid, x); n += c === Infinity ? 1000 : c; }
    return n;
  };
  /** Cost of adding someone to a place, or Infinity if a rule forbids it. */
  const addCost = (pid: Id, s: Duty): number => {
    const c = issueCost(pid, s);
    if (c === Infinity) return c;
    const t = targets.get(pid) ?? 0, l = en.load(pid, examId), w = pts.get(s.id)!;
    return c + (targets.has(pid) ? ((l + w - t) ** 2 - (l - t) ** 2) * shareWeight - (l === 0 && t > 0 && minEach.strength !== 'off' ? minEach.weight * 0.15 : 0) : 3 + l * 3);
  };
  const best = (s: Duty, not?: Id): Id | null => {
    let who: Id | null = null, low = Infinity;
    for (const p of candidates.get(s.id) ?? []) {
      if (p === not) continue;
      const c = addCost(p, s) + rnd() * 0.01;
      if (c < low) { low = c; who = p; }
    }
    return who;
  };
  const total = (): number => people.reduce((n, p) => n + fair(p), 0);

  // 1. Hardest first
  const open = movable.filter((x) => !x.person_id).sort((a, b) => candidates.get(a.id)!.length - candidates.get(b.id)!.length || (a.duty_key === 'standby' ? 1 : 0) - (b.duty_key === 'standby' ? 1 : 0));
  for (const s of open) { const p = best(s); if (p) en.put(s, p); }

  // 2. Chains: free a person from an easier place
  const mine = new Set(movable.map((x) => x.id));
  const chain = (s: Duty, depth: number, seen: Set<Id>): boolean => {
    const direct = best(s);
    if (direct) { en.put(s, direct); return true; }
    if (depth === 0) return false;
    for (const p of candidates.get(s.id) ?? []) {
      for (const t of [...(en.byPerson.get(p) ?? [])]) {
        if (!mine.has(t.id) || seen.has(t.id)) continue;
        if (levelRank(en.check(p, s, new Set([t.id])).level) > limit) continue;
        seen.add(t.id);
        en.put(t, null); en.put(s, p);
        if (levelRank(en.check(p, s).level) <= limit && chain(t, depth - 1, seen)) return true;
        en.put(s, null); en.put(t, p);
      }
      if (Date.now() - started > budget * 0.6) return false;
    }
    return false;
  };
  for (const s of open) if (!s.person_id) chain(s, 2, new Set([s.id]));
  const before = total();

  // 3. Improve
  let tries = 0;
  const full = movable.filter((x) => x.person_id);
  while (full.length && Date.now() - started < budget) {
    tries++;
    if (o.onProgress && tries % 500 === 0) o.onProgress((Date.now() - started) / budget);
    const heat = 0.6 * Math.max(0, 1 - (Date.now() - started) / (budget * 0.8));
    const a = full[Math.floor(rnd() * full.length)], p = a.person_id!;
    if (rnd() < 0.6) {
      const list = candidates.get(a.id)!;
      if (!list.length) continue;
      const q = list[Math.floor(rnd() * list.length)];
      if (q === p) continue;
      const was = personCost(p) + personCost(q);
      en.put(a, q);
      if (issueCost(q, a) === Infinity || personCost(p) + personCost(q) - was > heat * -Math.log(rnd() + 1e-9) * 0.3) en.put(a, p);
    } else {
      const b = full[Math.floor(rnd() * full.length)], q = b.person_id!;
      if (p === q || a === b || !candidates.get(a.id)!.includes(q) || !candidates.get(b.id)!.includes(p)) continue;
      const was = personCost(p) + personCost(q);
      en.put(a, null); en.put(b, null); en.put(a, q); en.put(b, p);
      if (issueCost(q, a) === Infinity || issueCost(p, b) === Infinity || personCost(p) + personCost(q) - was > heat * -Math.log(rnd() + 1e-9) * 0.3) {
        en.put(a, null); en.put(b, null); en.put(a, p); en.put(b, q);
      }
    }
  }

  // A last pass for anything an exchange may have opened up
  for (const s of movable) if (!s.person_id) chain(s, 1, new Set([s.id]));

  const items = movable.filter((x) => x.person_id && levelRank(en.check(x.person_id, x).level) <= limit).map((x) => {
    const t = targets.get(x.person_id!), l = en.load(x.person_id!, examId), c = en.check(x.person_id!, x);
    const bits = [c.level === 'ok' ? 'Free' : c.issues[0].text];
    if (t !== undefined) bits.push(`${round(l)} of a fair ${round(t)} points in this exam`);
    if (x.duty_key === 'standby') bits.push('kept ready as standby');
    return { duty_id: x.id, person_id: x.person_id!, why: bits.join('; ') };
  });
  const done = new Set(items.map((i) => i.duty_id));
  return { items, empty: movable.filter((x) => !done.has(x.id)).map((x) => x.id), before, after: total(), tries };
};
