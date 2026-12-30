import type { Absence, Block, Data, Duty, Id, Notice, Op, Person, Session, Swap } from './types.ts';
import { Engine, levelRank, round } from './engine.ts';
import { buildSession, drawBlocks, newDuty } from './plan.ts';
import { allows, withDefaults } from './defaults.ts';
import { addDays, hhmm, localNow, mins, minutesUntil, niceDate, niceTime, type Now } from './time.ts';

export class AppError extends Error {
  code: string;
  constructor(message: string, code = 'refused') { super(message); this.code = code; }
}
export type Actor = { system?: boolean; profile_id?: Id; role: string; person_id?: Id | null; name: string };
export type Store = {
  snapshot(): Promise<Data>;
  /** Save everything or nothing. Must throw AppError('...', 'stale') if someone else saved since `rev`. */
  apply(rev: number, ops: Op[], actor: Actor): Promise<void>;
};
export type Outcome = { result: any; notices: Notice[] };

const uid = (): Id => globalThis.crypto.randomUUID();
const random = (): number => globalThis.crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296;
const FIRM = ['assigned', 'confirmed'];

class Ctx {
  d: Data; en: Engine; ops: Op[] = []; notices: Notice[] = []; now: Now; actor: Actor;
  constructor(d: Data, actor: Actor, at: Date) {
    this.d = d; this.actor = actor;
    d.settings = withDefaults(d.settings);
    this.now = localNow(d.settings.general.timezone || 'Asia/Kolkata', at);
    this.en = new Engine(d);
  }
  /* saving */
  ins(t: string, v: any): any { this.ops.push({ t, op: 'insert', id: v.id, v }); (this.d as any)[t]?.push(v); return v; }
  upd(t: string, row: any, v: any): void {
    const { person_id, ...rest } = v;
    if (t === 'duties' && 'person_id' in v) this.en.put(row, person_id); else if ('person_id' in v) row.person_id = person_id;
    Object.assign(row, rest);
    const prev = this.ops.find((o) => o.t === t && o.id === row.id && o.op !== 'delete');
    if (prev) Object.assign(prev.v, v); else this.ops.push({ t, op: 'update', id: row.id, v: { ...v } });
  }
  del(t: string, id: Id): void {
    this.ops.push({ t, op: 'delete', id });
    const a = (this.d as any)[t] as any[], i = a.findIndex((x) => x.id === id);
    if (i >= 0) a.splice(i, 1);
  }
  /* permission */
  can(perm: string): boolean { return !!this.actor.system || allows(this.d.settings, this.actor.role, perm); }
  need(perm: string): void { if (!this.can(perm)) throw new AppError('Your role does not allow this.', 'forbidden'); }
  /** Department roles may only act on their own people. */
  needPerson(perm: string, pid: Id | null | undefined): void {
    this.need(perm);
    if (this.actor.system || !pid || this.d.settings.roles[this.actor.role]?.scope !== 'department') return;
    const mine = this.actor.person_id && this.en.person.get(this.actor.person_id)?.department_id;
    if (this.en.person.get(pid)?.department_id !== mine) throw new AppError('You can only do this for your own department.', 'forbidden');
  }
  /* finding */
  get<T>(m: Map<Id, T>, id: Id, what: string): T { const x = m.get(id); if (!x) throw new AppError(`This ${what} no longer exists. Refresh and try again.`, 'missing'); return x; }
  duty(id: Id): Duty { return this.get(this.en.duty, id, 'duty'); }
  sess(x: Duty): Session { return this.en.session.get(x.session_id)!; }
  exam(x: Duty) { return this.en.exam.get(x.exam_id)!; }
  name(pid?: Id | null): string { return (pid && this.en.person.get(pid)?.name) || 'Someone'; }
  live(x: Duty): boolean { return this.exam(x).status === 'published' && this.sess(x).status !== 'cancelled'; }
  rule(key: string, x: Duty) { return this.en.rule(key, { exam: this.exam(x), duty_key: x.duty_key, date: this.sess(x).date, person: x.person_id ? this.en.person.get(x.person_id) : undefined }); }
  /* telling people */
  vars(x: Duty): Record<string, string> {
    const s = this.sess(x);
    return { duty: this.en.dutyName(x.duty_key), date: niceDate(s.date), time: niceTime(s.start_time), place: this.en.place(x), report: niceTime(hhmm(this.en.reportTime(x))), person: this.name(x.person_id), exam: this.exam(x).name };
  }
  tell(to: { person?: Id | null; profile?: Id }, kind: string, vars: Record<string, any>, data: any = {}): void {
    const t = this.d.settings.notifications[kind];
    if (!t?.on || (!to.person && !to.profile)) return;
    const fill = (s: string) => s.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? '')).replace(/\s+$/, '');
    const n: Notice = { id: uid(), person_id: to.person ?? null, profile_id: to.person ? null : to.profile, kind, title: fill(t.title), body: fill(t.body), data, push: t.push ? 'pending' : 'none' };
    this.notices.push(n);
    this.ops.push({ t: 'notices', op: 'insert', id: n.id, v: n });
  }
  /** Everyone whose role holds a permission. Department roles only hear about their own people. */
  tellRole(perm: string, about: Id | null, kind: string, vars: Record<string, any>, data: any = {}): void {
    const dept = about && this.en.person.get(about)?.department_id;
    for (const p of this.d.profiles) {
      if (!p.active || !allows(this.d.settings, p.role, perm) || p.id === this.actor.profile_id) continue;
      if (this.d.settings.roles[p.role]?.scope === 'department' && dept && this.en.person.get(p.person_id ?? '')?.department_id !== dept) continue;
      this.tell({ profile: p.id }, kind, vars, data);
    }
  }
  log(x: Duty, what: string, more: any = {}): any[] { return [...(x.history ?? []), { at: this.now.iso, by: this.actor.name, what, ...more }].slice(-30); }
  /** Give a place to someone, or empty it, and tell whoever is affected. */
  seat(x: Duty, pid: Id | null, o: { why?: string | null; reason?: string | null; what?: string; status?: Duty['status']; quiet?: boolean; pinned?: boolean } = {}): void {
    const old = x.person_id;
    if (old && old !== pid) {
      if (this.live(x) && !o.quiet) this.tell({ person: old }, 'removed', this.vars(x), { duty_id: x.id });
      for (const c of this.d.covers.filter((c) => c.duty_id === x.id)) this.del('covers', c.id);
      for (const s of this.d.swaps.filter((s) => ['requested', 'accepted'].includes(s.status) && (s.duty_id === x.id || s.other_duty_id === x.id))) this.upd('swaps', s, { status: 'cancelled', decide_note: 'The duty changed' });
    }
    for (const f of this.d.offers.filter((f) => f.duty_id === x.id && f.status === 'offered')) this.upd('offers', f, { status: 'expired' });
    this.upd('duties', x, {
      person_id: pid, status: pid ? o.status ?? 'assigned' : 'open', why: pid ? o.why ?? null : null, override_reason: pid ? o.reason ?? null : null, decline_reason: null,
      pinned: pid ? o.pinned ?? x.pinned : false, assigned_at: pid ? this.now.iso : null, confirmed_at: o.status === 'confirmed' ? this.now.iso : null, attendance: null, attended_at: null, flags: {},
      history: this.log(x, o.what ?? (pid ? 'assigned' : 'cleared'), { from: old, to: pid, ...(o.reason ? { reason: o.reason } : {}) }),
    });
    if (pid && this.live(x) && !o.quiet) this.tell({ person: pid }, 'published', this.vars(x), { duty_id: x.id });
  }
  /** Refuse, or ask for a reason, exactly as the rules say. */
  guard(pid: Id, x: Duty, reason?: string, ignore?: Set<Id>): void {
    const c = this.en.check(pid, x, ignore), text = c.issues.filter((i) => i.strength === c.level).map((i) => i.text).join('; ');
    if (c.level === 'block') throw new AppError(`${this.name(pid)}: ${text}.`, 'rule');
    if (c.level === 'approval') {
      if (!this.can('override')) throw new AppError(`${this.name(pid)}: ${text}. Your role cannot approve this.`, 'rule');
      if (!reason?.trim()) throw new AppError(`${this.name(pid)}: ${text}. Give a reason to go ahead.`, 'reason');
    }
  }
}

type Handler = (c: Ctx, p: any) => any;
const str = (v: any, max = 500): string => String(v ?? '').trim().slice(0, max);

const mineOnly = (c: Ctx, x: Duty): void => { if (!c.actor.person_id || x.person_id !== c.actor.person_id) throw new AppError('This duty is not yours.', 'forbidden'); };
const editable = (c: Ctx, x: Duty): void => { if (['closed', 'archived'].includes(c.exam(x).status)) throw new AppError('This exam is closed.', 'closed'); };

const applySwap = (c: Ctx, s: Swap): void => {
  const a = c.duty(s.duty_id), b = s.other_duty_id ? c.duty(s.other_duty_id) : null;
  if (a.person_id !== s.from_person || (b && b.person_id !== s.to_person)) throw new AppError('One of these duties has changed. Ask for a new swap.', 'stale-swap');
  const check = (pid: Id, x: Duty, give?: Duty | null) => {
    const k = c.en.check(pid, x, give ? new Set([give.id]) : undefined);
    if (levelRank(k.level) >= 3) throw new AppError(`${c.name(pid)}: ${k.issues[0].text}.`, 'rule');
  };
  check(s.to_person, a, b); if (b) check(s.from_person, b, a);
  const why = `Swapped with ${c.name(s.from_person)}`, why2 = `Swapped with ${c.name(s.to_person)}`;
  c.upd('swaps', s, { status: 'approved' });
  c.seat(a, null, { quiet: true, what: 'swap' }); if (b) c.seat(b, null, { quiet: true, what: 'swap' });
  c.seat(a, s.to_person, { quiet: true, status: 'confirmed', why, what: 'swap' }); if (b) c.seat(b, s.from_person, { quiet: true, status: 'confirmed', why: why2, what: 'swap' });
  c.tell({ person: s.to_person }, 'swap_result', { ...c.vars(a), answer: 'done' }, { duty_id: a.id });
  c.tell({ person: s.from_person }, 'swap_result', { ...(b ? c.vars(b) : c.vars(a)), answer: 'done' }, { duty_id: (b ?? a).id });
};

const moveIn = (c: Ctx, x: Duty, pid: Id, o: { why: string; reason?: string; status?: Duty['status'] }): void => {
  const sb = (c.en.bySession.get(x.session_id) ?? []).find((y) => y.duty_key === 'standby' && y.person_id === pid && y.id !== x.id);
  c.guard(pid, x, o.reason, sb && new Set([sb.id]));
  if (sb && x.duty_key !== 'standby') c.seat(sb, null, { quiet: true, what: 'moved from standby' });
  c.seat(x, pid, { ...o, what: 'replacement' });
};

const flagged = (c: Ctx, x: Duty, reason: string): void => {
  c.tellRole('duties.assign', x.person_id, 'declined', { ...c.vars(x), reason: reason || 'not given' }, { duty_id: x.id, exam_id: x.exam_id });
  if (!c.rule('replace', x).value.auto) return;
  const first = c.en.suggest(x).find((s) => s.standby);
  if (first) moveIn(c, x, first.person.id, { why: `Moved in from standby for ${c.name(x.person_id)}` });
};

const A: Record<string, Handler> = {
  /* ---------- building an exam ---------- */
  'exam.build': (c, { exam_id, session_ids, keep_blocks }) => {
    c.need('exams.edit');
    const e = c.get(c.en.exam, exam_id, 'exam');
    if (['closed', 'archived'].includes(e.status)) throw new AppError('This exam is closed.', 'closed');
    const list = c.d.sessions.filter((s) => s.exam_id === exam_id && s.status !== 'cancelled' && (!session_ids || session_ids.includes(s.id)));
    const short: any[] = []; let blocks = 0, places = 0, dropped = 0;
    for (const s of list) {
      if (s.drawn_at) { const x = s; c.upd('sessions', x, { drawn_at: null, drawn_by: null }); }
      const b = buildSession(c.en, s, uid, !!keep_blocks);
      const old = [...(c.en.bySession.get(s.id) ?? [])];
      const kept = new Set(b.duties.filter((x) => x.person_id).map((x) => x.person_id));
      for (const o of old) {
        if (o.person_id && !kept.has(o.person_id)) { dropped++; if (c.live(o)) c.tell({ person: o.person_id }, 'removed', c.vars(o)); }
        c.del('duties', o.id);
      }
      if (!keep_blocks) {
        for (const o of c.d.blocks.filter((x) => x.session_id === s.id)) c.del('blocks', o.id);
        for (const n of b.blocks) c.ins('blocks', n);
      }
      for (const n of b.duties) { n.points = 1; c.ins('duties', n); }
      if (b.short) short.push({ session_id: s.id, date: s.date, label: s.label, ...b.short });
      blocks += b.blocks.length; places += b.duties.length;
      c.en = new Engine(c.d);
    }
    return { sessions: list.length, blocks, places, dropped, short };
  },
  'seat.add': (c, { session_id, block_id, duty_key }) => {
    c.need('duties.assign');
    const s = c.get(c.en.session, session_id, 'session');
    if (!c.d.settings.duties.some((k: any) => k.key === duty_key)) throw new AppError('Unknown kind of duty.');
    const n = (c.en.bySession.get(s.id) ?? []).filter((x) => x.duty_key === duty_key && x.block_id === (block_id ?? null)).length;
    return c.ins('duties', newDuty(uid(), s.exam_id, s.id, block_id ?? null, duty_key, n));
  },
  'seat.remove': (c, { duty_id }) => {
    c.need('duties.assign');
    const x = c.duty(duty_id); editable(c, x);
    if (x.person_id && c.live(x)) c.tell({ person: x.person_id }, 'removed', c.vars(x));
    c.del('duties', x.id);
  },

  /* ---------- assigning ---------- */
  'duty.assign': (c, { duty_id, person_id, reason }) => {
    const x = c.duty(duty_id); editable(c, x); c.needPerson('duties.assign', person_id);
    if (x.person_id === person_id) return;
    c.guard(person_id, x, reason);
    c.seat(x, person_id, { why: 'Chosen by ' + c.actor.name, reason: str(reason) || null, pinned: true });
  },
  'duty.clear': (c, { duty_id }) => { const x = c.duty(duty_id); editable(c, x); c.needPerson('duties.assign', x.person_id); if (x.person_id) c.seat(x, null); },
  'duty.pin': (c, { duty_id, pinned }) => { const x = c.duty(duty_id); editable(c, x); c.needPerson('duties.assign', x.person_id); c.upd('duties', x, { pinned: !!pinned && !!x.person_id }); },
  /** Drag from one place to another. If the target is taken, the two people change places. */
  'duty.move': (c, { from, to, reason }) => {
    const a = c.duty(from), b = c.duty(to); editable(c, a); editable(c, b);
    c.needPerson('duties.assign', a.person_id); c.needPerson('duties.assign', b.person_id);
    if (!a.person_id || a.id === b.id) return;
    const p = a.person_id, q = b.person_id;
    c.guard(p, b, reason, new Set([a.id])); if (q) c.guard(q, a, reason, new Set([b.id]));
    const quiet = { quiet: true }, why = 'Moved by ' + c.actor.name;
    c.seat(a, null, quiet); c.seat(b, null, quiet);
    c.seat(b, p, { ...quiet, why, reason, pinned: true }); if (q) c.seat(a, q, { ...quiet, why, reason, pinned: true });
    if (c.live(b)) { c.tell({ person: p }, 'changed', c.vars(b), { duty_id: b.id }); if (q) c.tell({ person: q }, 'changed', c.vars(a), { duty_id: a.id }); }
  },
  'exam.fill': (c, { exam_id, items, replace }) => {
    c.need('duties.assign');
    const e = c.get(c.en.exam, exam_id, 'exam');
    if (['closed', 'archived'].includes(e.status)) throw new AppError('This exam is closed.', 'closed');
    if (c.d.settings.roles[c.actor.role]?.scope === 'department') throw new AppError('Auto-fill covers every department, so it needs a college-wide role.', 'forbidden');
    const want = new Map<Id, any>((items ?? []).map((i: any) => [i.duty_id, i]));
    if (replace) for (const x of c.en.byExam.get(exam_id) ?? []) if (x.person_id && !x.pinned && x.status !== 'confirmed' && want.has(x.id) && want.get(x.id).person_id !== x.person_id) c.seat(x, null, { quiet: !c.live(x) });
    let done = 0; const skipped: any[] = [];
    for (const i of want.values()) {
      const x = c.en.duty.get(i.duty_id);
      if (x && x.person_id === i.person_id) continue;
      const k = x && c.en.person.has(i.person_id) ? c.en.check(i.person_id, x) : null;
      const why = !x || x.exam_id !== exam_id ? 'This place no longer exists' : x.person_id ? 'Someone else was placed here first' : !k ? 'This person is no longer listed' : levelRank(k.level) >= 3 ? k.issues[0].text : null;
      if (why) { skipped.push({ duty_id: i.duty_id, person_id: i.person_id, why }); continue; }
      c.seat(x!, i.person_id, { why: str(i.why, 200), what: 'auto-fill' }); done++;
    }
    return { done, skipped };
  },
  'exam.clear': (c, { exam_id, session_id, all }) => {
    c.need('duties.assign');
    if (c.d.settings.roles[c.actor.role]?.scope === 'department') throw new AppError('This needs a college-wide role.', 'forbidden');
    let n = 0;
    for (const x of c.en.byExam.get(exam_id) ?? []) if (x.person_id && (all || !x.pinned) && (!session_id || x.session_id === session_id)) { editable(c, x); c.seat(x, null); n++; }
    return { cleared: n };
  },

  /* ---------- publishing ---------- */
  'exam.submit': (c, { exam_id }) => {
    c.need('exams.edit');
    const e = c.get(c.en.exam, exam_id, 'exam');
    if (e.status !== 'draft') throw new AppError('Only a draft can be sent for sign-off.');
    c.upd('exams', e, { status: 'review' });
    c.tellRole('signoff', null, 'message', { title: `${e.name} is ready for sign-off`, body: 'Open the exam to check and publish it.' }, { exam_id });
  },
  'exam.publish': (c, { exam_id, force }) => {
    c.need('publish');
    const e = c.get(c.en.exam, exam_id, 'exam');
    if (!['draft', 'review'].includes(e.status)) throw new AppError('This exam is already published or closed.');
    if (c.en.rule('signoff', { exam: e, date: e.start_date }).strength !== 'off' && !c.can('signoff')) throw new AppError('This exam needs sign-off from a role that has that permission. Send it for sign-off instead.', 'signoff');
    const seats = (c.en.byExam.get(exam_id) ?? []).filter((x) => c.sess(x).status !== 'cancelled');
    if (!seats.length) throw new AppError('There are no duties to publish yet. Work out the blocks first.', 'empty');
    const open = seats.filter((x) => !x.person_id).length, bad = c.en.problems(exam_id, 'block').length;
    if ((open || bad) && !force) throw new AppError([open && `${open} ${open === 1 ? 'place is' : 'places are'} still empty`, bad && `${bad} ${bad === 1 ? 'duty breaks' : 'duties break'} a rule`].filter(Boolean).join(' and ') + '.', 'force');
    c.upd('exams', e, { status: 'published', published_at: c.now.iso });
    // One message per person, however many duties they have.
    const mine = new Map<Id, Duty[]>();
    for (const x of seats) if (x.person_id) { c.upd('duties', x, { assigned_at: c.now.iso }); mine.set(x.person_id, [...(mine.get(x.person_id) ?? []), x]); }
    for (const [pid, l] of mine) {
      l.sort((p, q) => (c.sess(p).date + c.sess(p).start_time).localeCompare(c.sess(q).date + c.sess(q).start_time));
      if (l.length === 1) c.tell({ person: pid }, 'published', c.vars(l[0]), { duty_id: l[0].id });
      else c.tell({ person: pid }, 'roster', { ...c.vars(l[0]), count: l.length, list: l.map((x) => { const v = c.vars(x); return `${v.date}, ${v.time}`; }).join('; ') }, { exam_id });
    }
    return { told: new Set(seats.map((x) => x.person_id).filter(Boolean)).size, open };
  },
  'exam.unpublish': (c, { exam_id }) => { c.need('publish'); const e = c.get(c.en.exam, exam_id, 'exam'); if (e.status === 'published' || e.status === 'review') c.upd('exams', e, { status: 'draft' }); },
  'exam.close': (c, { exam_id }) => {
    c.need('publish');
    const e = c.get(c.en.exam, exam_id, 'exam');
    if (e.status !== 'published') throw new AppError('Only a published exam can be closed.');
    if (e.end_date > c.now.date) throw new AppError('This exam has not finished yet.');
    const result: any = {};
    for (const [pid, target] of c.en.targets(exam_id)) result[pid] = { target: round(target), points: 0 };
    for (const x of c.en.byExam.get(exam_id) ?? []) {
      if (!x.person_id || c.sess(x).status === 'cancelled') continue;
      const pts = c.en.pointsFor(x);
      c.upd('duties', x, { points: pts });
      if (x.attendance !== 'absent') (result[x.person_id] ??= { target: 0, points: 0 }).points += pts;
    }
    c.upd('exams', e, { status: 'closed', result });
  },
  'exam.reopen': (c, { exam_id }) => { c.need('publish'); const e = c.get(c.en.exam, exam_id, 'exam'); if (e.status === 'closed') c.upd('exams', e, { status: 'published', result: null }); },

  /* ---------- changing a session ---------- */
  'session.move': (c, { session_id, date, start_time, end_time, release }) => {
    c.need('exams.edit');
    const s = c.get(c.en.session, session_id, 'session'), e = c.en.exam.get(s.exam_id)!;
    if (!/^\d{4}-\d\d-\d\d$/.test(date) || mins(end_time) <= mins(start_time)) throw new AppError('Check the new date and times.');
    c.upd('sessions', s, { date, start_time, end_time });
    c.upd('exams', e, { start_date: date < e.start_date ? date : e.start_date, end_date: date > e.end_date ? date : e.end_date });
    c.en = new Engine(c.d);
    const clash: any[] = [], tell: Duty[] = [];
    for (const x of c.en.bySession.get(s.id) ?? []) {
      if (!x.person_id) continue;
      const k = c.en.check(x.person_id, x);
      if (levelRank(k.level) >= 3) { clash.push({ duty_id: x.id, person_id: x.person_id, text: k.issues[0].text }); if (release) { c.seat(x, null); continue; } }
      tell.push(x);
    }
    for (const x of tell) { c.upd('duties', x, { status: 'assigned', confirmed_at: null, assigned_at: c.now.iso, flags: {} }); if (c.live(x)) c.tell({ person: x.person_id }, 'changed', c.vars(x), { duty_id: x.id }); }
    return { clash, kept: tell.length };
  },
  'session.cancel': (c, { session_id, restore }) => {
    c.need('exams.edit');
    const s = c.get(c.en.session, session_id, 'session');
    for (const x of c.en.bySession.get(s.id) ?? []) if (x.person_id && c.exam(x).status === 'published') c.tell({ person: x.person_id }, restore ? 'changed' : 'removed', c.vars(x), { duty_id: x.id });
    c.upd('sessions', s, { status: restore ? 'scheduled' : 'cancelled' });
  },
  'session.draw': (c, { session_id }) => {
    c.need('draw');
    const s = c.get(c.en.session, session_id, 'session'), e = c.en.exam.get(s.exam_id)!;
    if (e.room_mode !== 'draw') throw new AppError('This exam names its rooms in advance, so there is nothing to draw.');
    if (e.status !== 'published') throw new AppError('Publish the exam before drawing blocks.');
    for (const x of c.en.bySession.get(s.id) ?? []) if (x.block_id && c.en.placeKind(x.duty_key) === 'block') c.upd('duties', x, { block_id: null });
    c.en = new Engine(c.d);
    const got = drawBlocks(c.en, s, random);
    if (!got) throw new AppError('No draw is possible: someone here may not supervise any of the remaining blocks. Replace them and draw again.', 'rule');
    for (const { duty, block_id } of got) c.upd('duties', duty, { block_id });
    c.upd('sessions', s, { drawn_at: c.now.iso, drawn_by: c.actor.name });
    c.en = new Engine(c.d);
    for (const { duty } of got) if (duty.person_id) c.tell({ person: duty.person_id }, 'drawn', c.vars(duty), { duty_id: duty.id });
    return { drawn: got.length };
  },

  /* ---------- what a faculty member does ---------- */
  'duty.confirm': (c, { duty_id }) => {
    const x = c.duty(duty_id); mineOnly(c, x);
    if (!c.live(x)) throw new AppError('This duty is not published.');
    c.upd('duties', x, { status: 'confirmed', confirmed_at: c.now.iso, decline_reason: null, history: c.log(x, 'confirmed') });
  },
  'duty.decline': (c, { duty_id, reason }) => {
    const x = c.duty(duty_id); mineOnly(c, x);
    if (!c.live(x)) throw new AppError('This duty is not published.');
    const r = c.rule('decline', x), s = c.sess(x), late = minutesUntil(c.now, s.date, s.start_time) < +r.value.hours * 60;
    if (late && r.strength === 'block') throw new AppError('It is too late to decline in the app. Please call the exam cell.', 'late');
    if (!str(reason)) throw new AppError('Please give a reason.', 'reason');
    if (x.attendance) throw new AppError('You have already checked in.');
    c.upd('duties', x, { status: 'declined', decline_reason: str(reason), flags: { ...x.flags, late_decline: late }, history: c.log(x, 'declined', { reason: str(reason) }) });
    flagged(c, x, str(reason));
    return { late };
  },
  'duty.checkin': (c, { duty_id, code, state }) => {
    const x = c.duty(duty_id), s = c.sess(x);
    if (!x.person_id || !c.live(x)) throw new AppError('Nobody is on this duty yet.');
    if (state !== undefined && c.can('examday')) {
      c.needPerson('examday', x.person_id);
      if (![null, 'present', 'late', 'absent'].includes(state)) throw new AppError('Unknown attendance.');
      c.upd('duties', x, { attendance: state, attended_at: state && state !== 'absent' ? c.now.iso : null, history: c.log(x, state ? `marked ${state}` : 'attendance removed') });
      return;
    }
    mineOnly(c, x);
    const m = c.rule('checkin', x).value.method;
    if (m === 'admin') throw new AppError('The exam cell marks attendance for this exam.');
    const until = minutesUntil(c.now, s.date, hhmm(c.en.reportTime(x)));
    if (until > 90) throw new AppError('Check-in opens 90 minutes before the reporting time.');
    if (minutesUntil(c.now, s.date, s.end_time) < 0) throw new AppError('This session is over.');
    if (m === 'code' && (!s.checkin_code || str(code) !== String(s.checkin_code))) throw new AppError(s.checkin_code ? 'That code is not right. Check the number in the control room.' : 'The control room has not started check-in yet.', 'code');
    const l = c.rule('late', x), late = l.strength !== 'off' && -until > +l.value.late;
    c.upd('duties', x, { attendance: late ? 'late' : 'present', attended_at: c.now.iso, status: 'confirmed', history: c.log(x, 'checked in') });
    return { late };
  },
  'session.code': (c, { session_id }) => {
    c.need('examday');
    const s = c.get(c.en.session, session_id, 'session'), code = String(1000 + Math.floor(random() * 9000));
    c.upd('sessions', s, { checkin_code: code });
    return { code };
  },
  'prefs.save': (c, { avoid_days, avoid_sessions }) => {
    const p = c.actor.person_id && c.en.person.get(c.actor.person_id);
    if (!p) throw new AppError('Your login is not linked to a staff record.');
    c.upd('people', p, { prefs: { avoid_days: (avoid_days ?? []).map(Number).filter((n: number) => n >= 1 && n <= 7), avoid_sessions: (avoid_sessions ?? []).map((x: any) => str(x, 40)).slice(0, 10) } });
  },

  /* ---------- replacing someone ---------- */
  'duty.replace': (c, { duty_id, person_id, mode, reason }) => {
    const x = c.duty(duty_id); editable(c, x); c.needPerson('duties.assign', person_id);
    if (mode === 'offer') {
      if (!c.live(x)) throw new AppError('Offers work only after the exam is published.');
      const sb = (c.en.bySession.get(x.session_id) ?? []).find((y) => y.duty_key === 'standby' && y.person_id === person_id);
      c.guard(person_id, x, reason, sb && new Set([sb.id]));
      const m = +c.rule('replace', x).value.minutes;
      c.ins('offers', { id: uid(), duty_id: x.id, person_id, status: 'offered', expires_at: new Date(Date.parse(c.now.iso) + m * 60000).toISOString() });
      c.tell({ person: person_id }, 'offer', { ...c.vars(x), minutes: m }, { duty_id: x.id });
    } else moveIn(c, x, person_id, { why: `Replaced ${x.person_id ? c.name(x.person_id) : 'an empty place'}`, reason: str(reason) });
  },
  'offer.answer': (c, { offer_id, accept }) => {
    const f = c.d.offers.find((o) => o.id === offer_id);
    if (!f || f.person_id !== c.actor.person_id) throw new AppError('This offer is not for you.', 'forbidden');
    if (f.status !== 'offered' || f.expires_at < c.now.iso) throw new AppError('This offer has ended. Thank you for replying.', 'expired');
    const x = c.duty(f.duty_id);
    c.upd('offers', f, { status: accept ? 'accepted' : 'declined' });
    if (accept) moveIn(c, x, f.person_id, { why: 'Accepted a replacement offer', status: 'confirmed' });
    c.tellRole('duties.assign', f.person_id, 'offer_answer', { ...c.vars(x), person: c.name(f.person_id), answer: accept ? 'yes' : 'no' }, { duty_id: x.id });
  },
  'cover.set': (c, { duty_id, period_id, date, person_id }) => {
    const x = c.duty(duty_id); c.need('duties.assign');
    const p = c.d.timetable.find((t) => t.id === period_id);
    if (!p) throw new AppError('That class is no longer in the timetable.');
    if (p.person_id === person_id) throw new AppError('Choose a different person.');
    const old = c.d.covers.find((v) => v.period_id === period_id && v.date === date);
    if (old) c.del('covers', old.id);
    if (!person_id) return;
    c.ins('covers', { id: uid(), duty_id: x.id, period_id, date, person_id });
    c.tell({ person: person_id }, 'cover', { subject: c.en.subject.get(p.subject_id ?? '')?.name ?? 'A class', date: niceDate(date), time: niceTime(p.start_time), person: c.name(p.person_id) });
  },

  /* ---------- swaps ---------- */
  'swap.options': (c, { duty_id }) => {
    const x = c.duty(duty_id); mineOnly(c, x);
    if (c.rule('swaps', x).strength === 'off') throw new AppError('Swaps are switched off for this exam.');
    const me = c.actor.person_id!, out: any[] = [];
    for (const p of c.d.people) {
      if (p.id === me || !p.active) continue;
      const give = levelRank(c.en.check(p.id, x).level) < 3;
      const trade = c.en.dutiesOf(p.id).filter((y) => y.exam_id === x.exam_id && y.session_id !== x.session_id && c.live(y) && FIRM.includes(y.status) && !y.attendance && minutesUntil(c.now, c.sess(y).date, c.sess(y).start_time) > 0
        && levelRank(c.en.check(p.id, x, new Set([y.id])).level) < 3 && levelRank(c.en.check(me, y, new Set([x.id])).level) < 3)
        .map((y) => ({ duty_id: y.id, ...c.vars(y) }));
      if (give || trade.length) out.push({ person_id: p.id, name: p.name, department: c.en.dept.get(p.department_id ?? '')?.name ?? '', give, trade });
    }
    return out.sort((a, b) => a.name.localeCompare(b.name));
  },
  'swap.request': (c, { duty_id, to_person, other_duty_id, reason }) => {
    const x = c.duty(duty_id); mineOnly(c, x);
    const r = c.rule('swaps', x), s = c.sess(x);
    if (r.strength === 'off') throw new AppError('Swaps are switched off for this exam.');
    if (!c.live(x) || x.attendance) throw new AppError('This duty can no longer be swapped.');
    if (minutesUntil(c.now, s.date, s.start_time) < +r.value.hours * 60) throw new AppError(`Swaps close ${r.value.hours} hours before the exam.`, 'late');
    const y = other_duty_id ? c.duty(other_duty_id) : null;
    if (y && y.person_id !== to_person) throw new AppError('That duty belongs to someone else now.');
    if (levelRank(c.en.check(to_person, x, y ? new Set([y.id]) : undefined).level) >= 3) throw new AppError(`${c.name(to_person)} cannot take this duty.`, 'rule');
    if (y && levelRank(c.en.check(c.actor.person_id!, y, new Set([x.id])).level) >= 3) throw new AppError('You cannot take that duty.', 'rule');
    if (c.d.swaps.some((w) => w.duty_id === x.id && ['requested', 'accepted'].includes(w.status))) throw new AppError('You already have an open swap request for this duty.');
    c.ins('swaps', { id: uid(), duty_id: x.id, from_person: c.actor.person_id, to_person, other_duty_id: y?.id ?? null, reason: str(reason) || null, status: 'requested', decide_note: null });
    c.tell({ person: to_person }, 'swap', c.vars(x), { swap: true });
  },
  'swap.answer': (c, { swap_id, accept }) => {
    const s = c.d.swaps.find((w) => w.id === swap_id);
    if (!s || s.to_person !== c.actor.person_id) throw new AppError('This request is not for you.', 'forbidden');
    if (s.status !== 'requested') throw new AppError('This request is no longer open.');
    const x = c.duty(s.duty_id);
    if (!accept) { c.upd('swaps', s, { status: 'rejected' }); c.tell({ person: s.from_person }, 'swap_result', { ...c.vars(x), answer: 'declined' }, { duty_id: x.id }); return; }
    if (c.rule('swaps', x).strength === 'approval') { c.upd('swaps', s, { status: 'accepted' }); c.tellRole('requests', s.from_person, 'message', { title: 'A swap needs approval', body: `${c.name(s.from_person)} and ${c.name(s.to_person)}, ${niceDate(c.sess(x).date)}.` }, { swap_id: s.id }); } else applySwap(c, s);
  },
  'swap.decide': (c, { swap_id, ok, note }) => {
    const s = c.d.swaps.find((w) => w.id === swap_id);
    if (!s) throw new AppError('This request no longer exists.');
    c.needPerson('requests', s.from_person);
    if (!['requested', 'accepted'].includes(s.status)) throw new AppError('This request has already been decided.');
    if (ok && s.status !== 'accepted') throw new AppError('The other person has not agreed yet.');
    if (ok) applySwap(c, s);
    else { c.upd('swaps', s, { status: 'rejected', decide_note: str(note) || null }); for (const p of [s.from_person, s.to_person]) c.tell({ person: p }, 'swap_result', { ...c.vars(c.duty(s.duty_id)), answer: 'not approved' }); }
  },
  'swap.cancel': (c, { swap_id }) => {
    const s = c.d.swaps.find((w) => w.id === swap_id);
    if (!s || s.from_person !== c.actor.person_id) throw new AppError('This request is not yours.', 'forbidden');
    if (['requested', 'accepted'].includes(s.status)) c.upd('swaps', s, { status: 'cancelled' });
  },

  /* ---------- leave ---------- */
  'leave.request': (c, p) => {
    const pid: Id = p.person_id ?? c.actor.person_id, own = pid === c.actor.person_id;
    if (!own) c.needPerson('leave.decide', pid);
    const who = c.get(c.en.person, pid, 'person') as Person, kind = c.d.settings.leave_kinds.find((k: any) => k.key === p.kind);
    if (!kind) throw new AppError('Choose the kind of leave.');
    if (!/^\d{4}-\d\d-\d\d$/.test(p.from_date) || !/^\d{4}-\d\d-\d\d$/.test(p.to_date) || p.to_date < p.from_date) throw new AppError('Check the dates.');
    if (!!p.from_time !== !!p.to_time || (p.from_time && mins(p.to_time) <= mins(p.from_time))) throw new AppError('Check the times.');
    const direct = !own || kind.category === 'preference';
    const a: Absence = c.ins('absences', {
      id: uid(), person_id: pid, category: kind.category, kind: kind.key, from_date: p.from_date, to_date: p.to_date, from_time: p.from_time || null, to_time: p.to_time || null,
      reason: str(p.reason) || null, ref: str(p.ref, 200) || null, status: direct ? 'approved' : 'requested', step: 0, decided_by: direct ? c.actor.name : null, decided_at: direct ? c.now.iso : null, decide_note: null,
    });
    const v = { person: who.name, from: niceDate(a.from_date), to: niceDate(a.to_date), reason: `${kind.name}. ${a.reason ?? ''}` };
    if (!direct) c.tellRole('leave.decide', pid, 'leave', v, { leave_id: a.id });
    c.en = new Engine(c.d);
    return { id: a.id, status: a.status, clashes: clashes(c, a) };
  },
  'leave.decide': (c, { leave_id, ok, note }) => {
    const a = c.d.absences.find((x) => x.id === leave_id);
    if (!a) throw new AppError('This request no longer exists.');
    c.needPerson('leave.decide', a.person_id);
    if (a.person_id === c.actor.person_id && !allows(c.d.settings, c.actor.role, '*')) throw new AppError('Someone else must decide your own request.', 'forbidden');
    if (a.status !== 'requested') throw new AppError('This request has already been decided.');
    const path: string[] = c.en.rule('leave_path', { person: c.en.person.get(a.person_id), date: a.from_date }).value.roles ?? [];
    const at = path.indexOf(c.actor.role), last = c.actor.role === 'controller' || c.actor.system || path.length === 0 || at === path.length - 1;
    if (!last && at !== a.step) throw new AppError(at < 0 ? 'Your role is not part of the approval path.' : 'This request is waiting for someone else.', 'forbidden');
    const kind = c.d.settings.leave_kinds.find((k: any) => k.key === a.kind)?.name ?? a.kind;
    const v = { person: c.name(a.person_id), from: niceDate(a.from_date), to: niceDate(a.to_date), reason: str(note) || kind };
    if (ok && !last) { c.upd('absences', a, { step: a.step + 1 }); return { status: 'requested', next: path[a.step] }; }
    c.upd('absences', a, { status: ok ? 'approved' : 'rejected', decided_by: c.actor.name, decided_at: c.now.iso, decide_note: str(note) || null });
    c.tell({ person: a.person_id }, 'leave_result', { ...v, answer: ok ? 'approved' : 'not approved' }, { leave_id: a.id });
    c.en = new Engine(c.d);
    const hit = ok ? clashes(c, a) : [];
    if (hit.length) c.tellRole('duties.assign', a.person_id, 'message', { title: `${v.person} needs replacing`, body: `Leave was approved and ${hit.length} ${hit.length === 1 ? 'duty falls' : 'duties fall'} on those dates.` }, { person_id: a.person_id });
    return { status: a.status, clashes: hit };
  },
  'leave.cancel': (c, { leave_id }) => {
    const a = c.d.absences.find((x) => x.id === leave_id);
    if (!a) throw new AppError('This request no longer exists.');
    if (a.person_id !== c.actor.person_id) c.needPerson('leave.decide', a.person_id);
    if (a.person_id === c.actor.person_id && a.status === 'approved' && a.from_date <= c.now.date && a.category !== 'preference') throw new AppError('This leave has already started. Ask the exam cell to change it.');
    if (['requested', 'approved'].includes(a.status)) c.upd('absences', a, { status: 'cancelled' });
  },

  /* ---------- messages and clean-up ---------- */
  'message.send': (c, { title, body, person_ids, department_id }) => {
    c.need('message');
    if (!str(title)) throw new AppError('Write a title.');
    const to = c.d.people.filter((p) => p.active && (!person_ids?.length || person_ids.includes(p.id)) && (!department_id || p.department_id === department_id));
    for (const p of to) c.tell({ person: p.id }, 'message', { title: str(title, 120), body: str(body, 1000) });
    return { sent: to.length };
  },
  'exam.delete': (c, { exam_id }) => {
    c.need('exams.edit');
    const e = c.get(c.en.exam, exam_id, 'exam');
    if (e.status === 'published') throw new AppError('Unpublish the exam first, so nobody turns up for a deleted duty.');
    c.del('exams', e.id);
  },

  /* ---------- runs every few minutes ---------- */
  tick: (c) => {
    if (!c.actor.system) throw new AppError('Not allowed.', 'forbidden');
    const sent: Record<string, number> = {};
    const once = (x: Duty, k: string, f: () => void) => { if (x.flags?.[k]) return; f(); c.upd('duties', x, { flags: { ...x.flags, [k]: c.now.iso } }); sent[k] = (sent[k] ?? 0) + 1; };
    for (const f of c.d.offers) if (f.status === 'offered' && f.expires_at < c.now.iso) {
      c.upd('offers', f, { status: 'expired' });
      const x = c.en.duty.get(f.duty_id);
      if (x) c.tellRole('duties.assign', f.person_id, 'offer_answer', { ...c.vars(x), person: c.name(f.person_id), answer: 'nothing yet' }, { duty_id: x.id });
    }
    for (const x of c.d.duties) {
      if (!x.person_id || !c.live(x)) continue;
      const s = c.sess(x), toStart = minutesUntil(c.now, s.date, s.start_time), toReport = minutesUntil(c.now, s.date, hhmm(c.en.reportTime(x)));
      if (minutesUntil(c.now, s.date, s.end_time) < 0) continue;
      const v = c.vars(x), data = { duty_id: x.id };
      const cf = c.rule('confirm', x);
      if (cf.strength !== 'off' && x.status === 'assigned' && toStart > 0 && x.assigned_at && Date.parse(c.now.iso) - Date.parse(x.assigned_at) > +cf.value.hours * 3600000) once(x, 'nudged', () => c.tell({ person: x.person_id }, 'confirm', v, data));
      const rm = c.rule('reminders', x);
      if (rm.strength !== 'off' && x.status !== 'declined') {
        if (s.date === addDays(c.now.date, 1) && mins(c.now.time) >= mins(rm.value.evening || '18:00')) once(x, 'evening', () => c.tell({ person: x.person_id }, 'reminder', v, data));
        if (s.date === c.now.date && toReport > 0 && toReport <= +rm.value.hours * 60) once(x, 'today', () => c.tell({ person: x.person_id }, 'today', v, data));
      }
      const l = c.rule('late', x);
      if (l.strength !== 'off' && !x.attendance && s.date === c.now.date && x.status !== 'declined') {
        if (-toReport > +l.value.late) once(x, 'late', () => c.tell({ person: x.person_id }, 'late', v, data));
        if (-toReport > +l.value.noshow) once(x, 'noshow', () => c.tellRole('examday', x.person_id, 'noshow', v, data));
      }
    }
    return sent;
  },
};

/** Duties that an approved absence now makes impossible. */
const clashes = (c: Ctx, a: Absence): any[] => a.status !== 'approved' ? [] :
  c.en.dutiesOf(a.person_id).filter((x) => c.sess(x).date >= c.now.date && c.sess(x).date >= a.from_date && c.sess(x).date <= a.to_date && levelRank(c.en.check(a.person_id, x).level) >= 3)
    .map((x) => ({ duty_id: x.id, exam_id: x.exam_id, ...c.vars(x) }));

export const ACTIONS = Object.keys(A);
/** Actions that only read, so nothing needs saving. */
const READS = new Set(['swap.options']);

/** Run one action. If someone else saved in the meantime, load again and re-check from the start. */
export const run = async (store: Store, actor: Actor, action: string, payload: any, at: Date = new Date()): Promise<Outcome> => {
  const h = Object.hasOwn(A, action) ? A[action] : null;
  if (!h) throw new AppError('Unknown action.', 'unknown');
  for (let i = 0; ; i++) {
    const c = new Ctx(await store.snapshot(), actor, at);
    const result = h(c, payload ?? {}) ?? null;
    if (READS.has(action) || !c.ops.length) return { result, notices: [] };
    try {
      await store.apply(c.d.rev, c.ops, actor);
      return { result, notices: c.notices };
    } catch (e: any) {
      if (e?.code !== 'stale' || i >= 5) throw e;
    }
  }
};

/** In-memory store. Runs the demo in the browser and every test. */
export class MemoryStore implements Store {
  data: Data;
  onChange?: () => void;
  constructor(d: Data) { this.data = d; }
  async snapshot(): Promise<Data> { return structuredClone(this.data); }
  async apply(rev: number, ops: Op[]): Promise<void> {
    if (rev !== this.data.rev) throw new AppError('Someone else saved first.', 'stale');
    const d = structuredClone(this.data) as any;
    for (const o of ops) {
      const t = d[o.t] as any[], i = t.findIndex((x) => x.id === o.id);
      if (o.op === 'insert') t.push({ created_at: new Date().toISOString(), ...structuredClone(o.v) });
      else if (i < 0) throw new AppError('This record no longer exists.', 'missing');
      else if (o.op === 'update') t[i] = { ...t[i], ...structuredClone(o.v) };
      else { t.splice(i, 1); cascade(d, o.t, o.id); }
    }
    d.rev++;
    this.data = d;
    this.onChange?.();
  }
}
const CHILD: Record<string, [string, string][]> = {
  exams: [['sessions', 'exam_id'], ['duties', 'exam_id']], sessions: [['papers', 'session_id'], ['blocks', 'session_id'], ['duties', 'session_id']],
  duties: [['swaps', 'duty_id'], ['offers', 'duty_id'], ['covers', 'duty_id']],
  people: [['timetable', 'person_id'], ['absences', 'person_id'], ['relations', 'person_id'], ['covers', 'person_id']], timetable: [['covers', 'period_id']],
};
export const cascade = (d: any, t: string, id: Id): void => {
  for (const [ct, col] of CHILD[t] ?? []) for (const x of d[ct].filter((r: any) => r[col] === id)) { d[ct].splice(d[ct].indexOf(x), 1); cascade(d, ct, x.id); }
  if (t === 'people') for (const x of d.duties) if (x.person_id === id) Object.assign(x, { person_id: null, status: 'open' });
};
export type { Block };
