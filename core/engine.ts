import type { Block, Check, Condition, Data, Duty, Exam, Id, Issue, Paper, Period, Person, Absence, Relation, RuleRow, Session, Strength } from './types.ts';
import { DEF } from './catalog.ts';
import { addDays, cut, daysBetween, dow, mins, niceDate, niceTime, overlap, weekStart } from './time.ts';

const ORDER: Record<string, number> = { ok: 0, off: 0, prefer: 1, warn: 2, approval: 3, block: 4 };
export const worse = (a: string, b: string): boolean => ORDER[a] > ORDER[b];
export const levelRank = (l: string): number => ORDER[l];

type Ctx = { person?: Person; exam?: Exam; duty_key?: string; date?: string };
const byId = <T extends { id: Id }>(a: T[]): Map<Id, T> => new Map(a.map((x) => [x.id, x]));
const group = <T>(a: T[], k: (x: T) => string | null | undefined): Map<string, T[]> => {
  const m = new Map<string, T[]>();
  for (const x of a) {
    const key = k(x);
    if (!key) continue;
    const l = m.get(key);
    if (l) l.push(x); else m.set(key, [x]);
  }
  return m;
};

/**
 * The one place where rules are evaluated. The board, Auto-fill, the server and the tests all use this class,
 * so they can never disagree about who is allowed to do what.
 */
export class Engine {
  d: Data;
  person: Map<Id, Person>; exam: Map<Id, Exam>; session: Map<Id, Session>; block: Map<Id, Block>; paper: Map<Id, Paper>; duty: Map<Id, Duty>;
  dept: Map<Id, any>; desig: Map<Id, any>; subject: Map<Id, any>; grp: Map<Id, any>; room: Map<Id, any>;
  bySession: Map<string, Duty[]>; byPerson: Map<string, Duty[]>; byExam: Map<string, Duty[]>; byBlock: Map<string, Duty[]>;
  papersIn: Map<string, Paper[]>; classes: Map<string, Period[]>; away: Map<string, Absence[]>; kin: Map<string, Relation[]>;
  covered: Set<string>; covering: Map<string, { date: string; period: Period }[]>;
  ruleList: Map<string, RuleRow[]>; custom: RuleRow[]; deptSize: Map<string, number>;
  private targetCache = new Map<string, Map<Id, number>>();

  constructor(d: Data) {
    this.d = d;
    this.person = byId(d.people); this.exam = byId(d.exams); this.session = byId(d.sessions); this.block = byId(d.blocks);
    this.paper = byId(d.papers); this.duty = byId(d.duties); this.dept = byId(d.departments); this.desig = byId(d.designations);
    this.subject = byId(d.subjects); this.grp = byId(d.groups); this.room = byId(d.rooms);
    this.bySession = group(d.duties, (x) => x.session_id); this.byPerson = group(d.duties, (x) => x.person_id);
    this.byExam = group(d.duties, (x) => x.exam_id); this.byBlock = group(d.duties, (x) => x.block_id);
    this.papersIn = group(d.papers, (x) => x.session_id); this.classes = group(d.timetable, (x) => x.person_id);
    this.away = group(d.absences.filter((a) => a.status === 'approved' || a.status === 'requested'), (x) => x.person_id);
    this.kin = group(d.relations, (x) => x.person_id);
    this.covered = new Set(d.covers.map((c) => c.period_id + c.date));
    const per = byId(d.timetable);
    this.covering = new Map();
    for (const c of d.covers) {
      const p = per.get(c.period_id);
      if (!p) continue;
      const l = this.covering.get(c.person_id) ?? [];
      l.push({ date: c.date, period: p });
      this.covering.set(c.person_id, l);
    }
    const live = d.rules.filter((r) => r.enabled);
    this.ruleList = group(live.filter((r) => !r.custom), (r) => r.key);
    this.custom = live.filter((r) => r.custom && r.strength !== 'off');
    this.deptSize = new Map();
    for (const p of d.people) if (p.active && p.department_id) this.deptSize.set(p.department_id, (this.deptSize.get(p.department_id) ?? 0) + 1);
  }

  /* ---------- rules ---------- */

  static fits(r: RuleRow, c: Ctx): boolean {
    const s = r.scope ?? {};
    if (s.person_id && s.person_id !== c.person?.id) return false;
    if (s.designation_id && s.designation_id !== c.person?.designation_id) return false;
    if (s.department_id && s.department_id !== c.person?.department_id) return false;
    if (s.duty_key && s.duty_key !== c.duty_key) return false;
    if (s.exam_kind && s.exam_kind !== c.exam?.kind) return false;
    if (r.from_date && c.date && c.date < r.from_date) return false;
    if (r.to_date && c.date && c.date > r.to_date) return false;
    return true;
  }

  /** The most specific version of a rule wins: person, then designation, department, duty, exam type, whole college. */
  rule(key: string, c: Ctx = {}): { strength: Strength; value: any; weight: number; id?: Id } {
    const def = DEF[key];
    let best: RuleRow | null = null, score = -1;
    for (const r of this.ruleList.get(key) ?? []) {
      if (!Engine.fits(r, c)) continue;
      const s = r.scope ?? {};
      const v = (s.person_id ? 32 : 0) + (s.designation_id ? 16 : 0) + (s.department_id ? 8 : 0) + (s.duty_key ? 4 : 0) + (s.exam_kind ? 2 : 0) + (r.from_date || r.to_date ? 1 : 0);
      if (v >= score) { best = r; score = v; }
    }
    if (best) return { strength: best.strength, value: { ...(def?.value ?? {}), ...(best.value ?? {}) }, weight: best.weight, id: best.id };
    // A rule row that was switched off or deleted must stay off; only a rule never seen by this college uses its built-in value.
    const known = this.d.rules.some((r) => r.key === key);
    return { strength: known ? 'off' : def?.strength ?? 'off', value: def?.value ?? {}, weight: def?.weight ?? 5 };
  }

  /* ---------- names and times ---------- */

  dutyName(key: string): string { return this.d.settings.duties?.find((x: any) => x.key === key)?.name ?? key; }
  placeKind(key: string): 'block' | 'session' { return this.d.settings.duties?.find((x: any) => x.key === key)?.place ?? 'session'; }
  label(k: string): string { return this.d.settings.labels?.[k] ?? k; }
  reportMinutes(duty: Duty): number {
    const s = this.session.get(duty.session_id)!;
    return +(this.rule('report', { exam: this.exam.get(s.exam_id), duty_key: duty.duty_key, date: s.date }).value.minutes?.[duty.duty_key] ?? 30);
  }
  reportTime(duty: Duty): number { return mins(this.session.get(duty.session_id)!.start_time) - this.reportMinutes(duty); }
  window(duty: Duty): { date: string; a: number; b: number } {
    const s = this.session.get(duty.session_id)!;
    return { date: s.date, a: mins(s.start_time), b: mins(s.end_time) + (duty.block_id ? this.block.get(duty.block_id)?.extra_minutes ?? 0 : 0) };
  }
  place(duty: Duty): string {
    if (duty.block_id) return `${this.label('block')} ${this.block.get(duty.block_id)?.label ?? ''}`.trim();
    const s = this.session.get(duty.session_id);
    const e = s && this.exam.get(s.exam_id);
    return this.placeKind(duty.duty_key) === 'block' && e?.room_mode === 'draw' ? `${this.label('block')} drawn on exam day` : 'Control room';
  }

  private counts(duty: Duty): boolean {
    const s = this.session.get(duty.session_id);
    const e = s && this.exam.get(s.exam_id);
    return !!s && !!e && s.status !== 'cancelled' && e.status !== 'archived';
  }
  dutiesOf(pid: Id): Duty[] { return (this.byPerson.get(pid) ?? []).filter((x) => this.counts(x)); }

  /** Is a class actually taking place on that date, given this exam's class setting? */
  classRuns(p: Period, date: string, exam?: Exam): boolean {
    if (p.day !== dow(date)) return false;
    if (p.valid_from && date < p.valid_from) return false;
    if (p.valid_to && date > p.valid_to) return false;
    if (this.covered.has(p.id + date)) return false;
    if (this.d.holidays.some((h) => date >= h.from_date && date <= h.to_date)) return false;
    if (exam?.class_policy === 'suspended') return false;
    if (exam?.class_policy === 'semesters') {
      const sem = p.group_id ? this.grp.get(p.group_id)?.semester : null;
      if (sem != null && exam.suspended_semesters.includes(sem)) return false;
    }
    return true;
  }
  clashingClasses(pid: Id, duty: Duty): Period[] {
    const s = this.session.get(duty.session_id)!, e = this.exam.get(s.exam_id), w = this.window(duty);
    const from = this.rule('class_clash', { person: this.person.get(pid), exam: e, duty_key: duty.duty_key, date: s.date }).value.reporting === false ? w.a : this.reportTime(duty);
    return (this.classes.get(pid) ?? []).filter((p) => this.classRuns(p, s.date, e) && overlap(from, w.b, mins(p.start_time), mins(p.end_time)));
  }

  /* ---------- points and fair targets ---------- */

  pointsFor(duty: Duty): number {
    const s = this.session.get(duty.session_id)!, w = this.window(duty);
    const v = this.rule('points', { exam: this.exam.get(s.exam_id), duty_key: duty.duty_key, date: s.date }).value;
    const base = +(v.duty?.[duty.duty_key] ?? 1);
    const extra = Math.max(0, (w.b - w.a) / 60 - 3) * +(v.extra_hour ?? 0);
    return Math.round((base + (base ? extra : 0)) * (dow(s.date) >= 6 ? +(v.weekend ?? 1) : 1) * 100) / 100;
  }

  /** May this person do any duty at all in this exam? Used to share out the fair targets. */
  inPool(p: Person, exam: Exam): boolean {
    if (!p.active || (p.left_on && p.left_on < exam.start_date) || (p.joined_on && p.joined_on > exam.end_date)) return false;
    const c = { person: p, exam, duty_key: 'supervisor', date: exam.start_date };
    const ex = this.rule('exempt_designation', c);
    if (ex.strength === 'block' && p.designation_id && ex.value.ids?.includes(p.designation_id)) return false;
    const who = this.rule('who_can', c);
    if (who.strength === 'block' && who.value.types?.supervisor && !who.value.types.supervisor.includes(p.staff_type)) return false;
    if (this.rule('exemption', c).strength === 'block' && (this.away.get(p.id) ?? []).some((a) => a.category === 'exemption' && a.status === 'approved' && a.from_date <= exam.start_date && a.to_date >= exam.end_date)) return false;
    return true;
  }

  balance(pid: Id, exam: Exam): number {
    const c = this.rule('carry', { person: this.person.get(pid), exam, date: exam.start_date });
    if (c.strength === 'off') return 0;
    let b = +(this.person.get(pid)?.opening_balance ?? 0);
    for (const e of this.d.exams) {
      const r = e.id !== exam.id && e.status === 'closed' && e.result?.[pid];
      if (r && daysBetween(e.end_date, exam.start_date) <= +(c.value.days ?? 365) && e.end_date <= exam.start_date) b += r.points - r.target;
    }
    return b;
  }

  /** Fair number of points for each person in an exam. The targets always add up to the total work. */
  targets(examId: Id): Map<Id, number> {
    const hit = this.targetCache.get(examId);
    if (hit) return hit;
    const exam = this.exam.get(examId)!;
    const pool = this.d.people.filter((p) => this.inPool(p, exam));
    const teachDuties = (this.byExam.get(examId) ?? []).filter((x) => this.counts(x) && this.forPool(x, exam));
    const total = teachDuties.reduce((n, x) => n + this.pointsFor(x), 0);
    const days = Math.max(1, daysBetween(exam.start_date, exam.end_date) + 1);
    const unit = new Map<Id, number>(), bal = new Map<Id, number>();
    for (const p of pool) {
      const shareOn = this.rule('share', { person: p, exam, date: exam.start_date }).strength !== 'off';
      let u = shareOn && p.designation_id ? +(this.desig.get(p.designation_id)?.share ?? 1) : 1;
      const from = p.joined_on && p.joined_on > exam.start_date ? p.joined_on : exam.start_date;
      const to = p.left_on && p.left_on < exam.end_date ? p.left_on : exam.end_date;
      let there = 0;
      for (let i = 0; i < days; i++) {
        const day = addDays(exam.start_date, i);
        if (day < from || day > to) continue;
        if ((this.away.get(p.id) ?? []).some((a) => a.status === 'approved' && a.category !== 'preference' && !a.from_time && a.from_date <= day && a.to_date >= day)) continue;
        there++;
      }
      u *= there / days;
      unit.set(p.id, u); bal.set(p.id, this.balance(p.id, exam));
    }
    // Give credit for past extra work. Targets stay at or above zero, so solve for the level by bisection.
    const at = (lvl: number) => pool.reduce((n, p) => n + (unit.get(p.id)! > 0 ? Math.max(0, lvl * unit.get(p.id)! - bal.get(p.id)!) : 0), 0);
    let lo = 0, hi = 1;
    if (pool.some((p) => unit.get(p.id)! > 0)) {
      while (at(hi) < total && hi < 1e6) hi *= 2;
      for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (at(m) < total) lo = m; else hi = m; }
    }
    const out = new Map<Id, number>();
    for (const p of pool) out.set(p.id, unit.get(p.id)! > 0 ? Math.max(0, hi * unit.get(p.id)! - bal.get(p.id)!) : 0);
    this.targetCache.set(examId, out);
    return out;
  }
  private forPool(x: Duty, exam: Exam): boolean {
    const w = this.rule('who_can', { exam, duty_key: x.duty_key, date: exam.start_date });
    const mine = w.value.types?.[x.duty_key], sup = w.value.types?.supervisor;
    return w.strength !== 'block' || !mine || !sup || mine.some((t: string) => sup.includes(t));
  }
  load(pid: Id, examId: Id, ignore?: Id): number {
    let n = 0;
    for (const x of this.byPerson.get(pid) ?? []) if (x.exam_id === examId && x.id !== ignore && this.counts(x)) n += this.pointsFor(x);
    return n;
  }

  /* ---------- the check ---------- */

  /**
   * Can this person take this duty? `ignore` lets a caller ask "what if they gave up those other duties first",
   * which is what swaps and moves need.
   */
  check(pid: Id, duty: Duty, ignore?: Set<Id>): Check {
    const p = this.person.get(pid), s = this.session.get(duty.session_id);
    const out: Issue[] = [];
    if (!p || !s) return { level: 'block', issues: [{ key: 'missing', text: 'No longer in the list', strength: 'block', weight: 0 }] };
    const exam = this.exam.get(s.exam_id)!, c: Ctx = { person: p, exam, duty_key: duty.duty_key, date: s.date };
    const add = (key: string, text: string, when = true) => {
      if (!when) return;
      const r = this.rule(key, c);
      if (r.strength !== 'off') out.push({ key, text, strength: r.strength, weight: r.weight });
    };
    const hard = (text: string) => out.push({ key: 'inactive', text, strength: 'block', weight: 0 });
    if (!p.active) hard('No longer active');
    else if (p.left_on && p.left_on < s.date) hard('Has left the college');
    else if (p.joined_on && p.joined_on > s.date) hard(`Joins on ${niceDate(p.joined_on)}`);

    const w = this.window(duty), report = this.reportTime(duty);
    const block = duty.block_id ? this.block.get(duty.block_id) : null;
    const papers = block ? block.paper_ids.map((i) => this.paper.get(i)).filter(Boolean) as Paper[] : this.papersIn.get(s.id) ?? [];
    const others = this.dutiesOf(pid).filter((x) => x.id !== duty.id && !ignore?.has(x.id));

    // Who may do it
    const types = this.rule('who_can', c).value.types?.[duty.duty_key];
    add('who_can', `${this.dutyName(duty.duty_key)} duty is not open to ${p.staff_type} staff`, !!types && !types.includes(p.staff_type));
    add('exempt_designation', `${this.desig.get(p.designation_id ?? '')?.name ?? 'This designation'} is exempt`, !!p.designation_id && !!this.rule('exempt_designation', c).value.ids?.includes(p.designation_id));
    const min = this.rule('senior_rank', c).value.min?.[duty.duty_key];
    add('senior_rank', 'Usually given to someone more senior', !!min && (this.desig.get(p.designation_id ?? '')?.rank ?? 0) < +min);

    // Away
    for (const a of this.away.get(pid) ?? []) {
      if (s.date < a.from_date || s.date > a.to_date) continue;
      if (a.from_time && a.to_time && !overlap(report, w.b, mins(a.from_time), mins(a.to_time))) continue;
      const until = a.to_date > s.date ? ` until ${niceDate(a.to_date)}` : '';
      if (a.category === 'preference') { if (a.status === 'approved') add('preferences', 'Would rather avoid this date'); }
      else if (a.status === 'requested') add('leave_pending', a.category === 'external' ? 'Outside duty waiting for approval' : 'Leave request waiting for a decision');
      else if (a.category === 'external') add('external_duty', `On outside duty${until}`);
      else if (a.category === 'exemption') add('exemption', `Exempt${until}`);
      else add('on_leave', `On leave${until}`);
    }
    const day = dow(s.date);
    add('off_hours', 'Weekly day off', p.weekly_off?.includes(day));
    add('off_hours', `Works ${niceTime(p.work_start || '00:00')} to ${niceTime(p.work_end || '23:59')}`, !p.weekly_off?.includes(day) && ((!!p.work_start && report < mins(p.work_start)) || (!!p.work_end && w.b > mins(p.work_end))));
    const hol = this.d.holidays.find((h) => s.date >= h.from_date && s.date <= h.to_date);
    if (hol) add('vacation', hol.name);

    // Clashes in time
    const same = others.filter((x) => { const o = this.window(x); return o.date === w.date && overlap(o.a, o.b, w.a, w.b); });
    if (same.length) add('double_booking', `Already on ${same.map((x) => (x.block_id ? this.place(x) : this.dutyName(x.duty_key).toLowerCase() + ' duty')).join(', ')}`);
    const cls = this.clashingClasses(pid, duty);
    if (cls.length) add('class_clash', `Class at ${cls.map((x) => niceTime(x.start_time) + (x.group_id ? ` (${this.grp.get(x.group_id)?.name ?? ''})` : '')).join(', ')}`);
    for (const cv of this.covering.get(pid) ?? []) if (cv.date === s.date && overlap(report, w.b, mins(cv.period.start_time), mins(cv.period.end_time))) add('class_clash', `Covering a class at ${niceTime(cv.period.start_time)}`);

    // Papers
    const teaches = (x: Paper) => !!x.subject_id && p.subject_ids?.includes(x.subject_id);
    if (papers.length && (this.placeKind(duty.duty_key) === 'block')) {
      const mine = papers.filter(teaches);
      if (block ? mine.length : mine.length === papers.length) add('own_subject', `Teaches ${this.subject.get(mine[0].subject_id!)?.name ?? 'this subject'}`);
      const own = papers.filter((x) => x.group_id && this.grp.get(x.group_id)?.department_id === p.department_id && p.department_id);
      if (block ? own.length : own.length === papers.length) add('own_department', 'Same department as these students');
      const rel = (this.kin.get(pid) ?? []).filter((k) => papers.some((x) => x.group_id === k.group_id));
      if (rel.length && (block || papers.every((x) => rel.some((k) => k.group_id === x.group_id)))) add('relative', 'Has a relative in this class');
    }

    // Limits
    const sameDay = others.filter((x) => this.session.get(x.session_id)!.date === s.date);
    const md = this.rule('max_day', c), mw = this.rule('max_week', c), me = this.rule('max_exam', c);
    add('max_day', `Already has ${sameDay.length} that day, the limit is ${md.value.n}`, sameDay.length + 1 > +md.value.n);
    if (sameDay.length && !same.length) {
      add('same_day', 'Already has a duty that day');
      const need = +this.rule('rest', c).value.minutes;
      const gap = Math.min(...sameDay.map((x) => { const o = this.window(x); return o.a >= w.b ? o.a - w.b : w.a - o.b; }));
      add('rest', `Only ${gap} minutes between duties`, gap < need);
    }
    const wk = weekStart(s.date);
    const inWeek = others.filter((x) => weekStart(this.session.get(x.session_id)!.date) === wk).length;
    add('max_week', `Already has ${inWeek} that week, the limit is ${mw.value.n}`, inWeek + 1 > +mw.value.n);
    const inExam = others.filter((x) => x.exam_id === exam.id);
    if (me.strength !== 'off') {
      if (me.value.mode === 'fixed') add('max_exam', `Already has ${inExam.length} in this exam, the limit is ${me.value.n}`, inExam.length + 1 > +me.value.n);
      else {
        const t = this.targets(exam.id).get(pid);
        if (t !== undefined) {
          const pts = inExam.reduce((n, x) => n + this.pointsFor(x), 0) + this.pointsFor(duty);
          add('max_exam', `Would reach ${round(pts)} points, fair share is ${round(t)}`, pts > Math.ceil(t) + +me.value.n);
        }
      }
    }
    const cons = this.rule('consecutive', c);
    if (cons.strength !== 'off' && others.length) {
      const days = new Set(others.map((x) => this.session.get(x.session_id)!.date));
      let run = 1;
      for (let i = 1; days.has(addDays(s.date, -i)); i++) run++;
      for (let i = 1; days.has(addDays(s.date, i)); i++) run++;
      add('consecutive', `${run} duty days in a row`, run > +cons.value.n);
    }
    add('preferences', 'Prefers other days or sessions', !!p.prefs?.avoid_days?.includes(day) || !!p.prefs?.avoid_sessions?.includes(s.label));

    // Who else is on this duty
    const mates = (duty.block_id ? this.byBlock.get(duty.block_id) : duty.duty_key === 'squad' ? this.bySession.get(s.id) : undefined)?.filter((x) => x.duty_key === duty.duty_key && x.id !== duty.id) ?? [];
    if (mates.length) {
      const filled = mates.filter((x) => x.person_id).map((x) => this.person.get(x.person_id!)!).filter(Boolean);
      add('gender_mix', 'No woman in this team yet', p.gender !== 'F' && filled.length === mates.length && !filled.some((x) => x.gender === 'F'));
    }
    const ns = this.rule('new_staff', c);
    if (ns.strength !== 'off' && this.placeKind(duty.duty_key) === 'block' && p.joined_on && daysBetween(p.joined_on, s.date) < +ns.value.months * 30)
      add('new_staff', 'New here, better with an experienced partner', !mates.some((x) => { const q = x.person_id && this.person.get(x.person_id); return q && (!q.joined_on || daysBetween(q.joined_on, s.date) >= +ns.value.months * 30); }));

    // Department left with too few people
    if (p.department_id) {
      const size = this.deptSize.get(p.department_id) ?? 0, ds = this.rule('department_share', c);
      if (ds.strength !== 'off' && size >= 4) {
        const n = new Set((this.bySession.get(s.id) ?? []).filter((x) => x.person_id && x.person_id !== pid && x.id !== duty.id && this.person.get(x.person_id)?.department_id === p.department_id).map((x) => x.person_id)).size + 1;
        add('department_share', `${n} of ${size} from ${this.dept.get(p.department_id)?.code ?? 'this department'} would be on duty`, (n / size) * 100 > +ds.value.pct);
      }
    }

    // Rules written by the college
    for (const r of this.custom) {
      if (!Engine.fits(r, c) || !this.matches(r, p, duty)) continue;
      const ef = r.custom!.effect;
      if (ef.type === 'limit') {
        const n = this.countLike(r, p, duty, ignore) + 1;
        if (n <= +(ef.n ?? 0)) continue;
      }
      out.push({ key: 'custom:' + r.id, text: r.title || 'College rule', strength: r.strength, weight: r.weight });
    }

    let level: Check['level'] = 'ok';
    for (const i of out) if (worse(i.strength, level)) level = i.strength;
    out.sort((a, b) => ORDER[b.strength] - ORDER[a.strength]);
    return { level, issues: out };
  }

  fact(f: string, p: Person, duty: Duty): any {
    const s = this.session.get(duty.session_id)!, b = duty.block_id ? this.block.get(duty.block_id) : null;
    const papers = b ? b.paper_ids.map((i) => this.paper.get(i)).filter(Boolean) as Paper[] : this.papersIn.get(s.id) ?? [];
    switch (f) {
      case 'person': return p.id;
      case 'department': return p.department_id;
      case 'designation': return p.designation_id;
      case 'staff_type': return p.staff_type;
      case 'gender': return p.gender;
      case 'tag': return p.tags ?? [];
      case 'service_months': return p.joined_on ? daysBetween(p.joined_on, s.date) / 30.44 : 999;
      case 'duties_in_exam': return this.dutiesOf(p.id).filter((x) => x.exam_id === s.exam_id && x.id !== duty.id).length;
      case 'duty': return duty.duty_key;
      case 'exam_kind': return this.exam.get(s.exam_id)?.kind;
      case 'weekday': return dow(s.date);
      case 'start': return cut(s.start_time);
      case 'building': return b?.room_id ? this.room.get(b.room_id)?.building : null;
      case 'floor': return b?.room_id ? this.room.get(b.room_id)?.floor : null;
      case 'students': return b?.students ?? null;
      case 'paper_department': return papers.map((x) => x.group_id && this.grp.get(x.group_id)?.department_id);
      case 'semester': return papers.map((x) => x.group_id && this.grp.get(x.group_id)?.semester);
      default: return f.startsWith('extra.') ? p.extra?.[f.slice(6)] : undefined;
    }
  }
  static test(c: Condition, got: any): boolean {
    const eq = (x: any) => x != null && String(x).toLowerCase() === String(c.v).toLowerCase();
    const n = (x: any) => (typeof x === 'string' && x.includes(':') ? mins(x) : +x);
    switch (c.op) {
      case 'is': case 'has': return Array.isArray(got) ? got.some(eq) : c.op === 'has' ? String(got ?? '').toLowerCase().includes(String(c.v).toLowerCase()) : eq(got);
      case 'not': return !(Array.isArray(got) ? got.some(eq) : eq(got));
      case 'gt': return got != null && n(got) > n(c.v);
      case 'lt': return got != null && n(got) < n(c.v);
      default: return false;
    }
  }
  matches(r: RuleRow, p: Person, duty: Duty): boolean {
    const w = r.custom!.when;
    const one = (c: Condition) => Engine.test(c, this.fact(c.f, p, duty));
    return r.custom!.match === 'any' ? w.some(one) : w.every(one);
  }
  private countLike(r: RuleRow, p: Person, duty: Duty, ignore?: Set<Id>): number {
    const ef = r.custom!.effect, s = this.session.get(duty.session_id)!;
    const pool = ef.per === 'session' ? this.bySession.get(s.id) ?? [] : ef.by === 'person' ? this.dutiesOf(p.id) : this.d.duties;
    let n = 0;
    for (const x of pool) {
      if (!x.person_id || x.id === duty.id || ignore?.has(x.id) || !this.counts(x)) continue;
      const xs = this.session.get(x.session_id)!;
      if (ef.per === 'day' && xs.date !== s.date) continue;
      if (ef.per === 'week' && weekStart(xs.date) !== weekStart(s.date)) continue;
      if (ef.per === 'exam' && xs.exam_id !== s.exam_id) continue;
      const q = this.person.get(x.person_id);
      if (!q || (ef.by === 'person' && q.id !== p.id) || (ef.by === 'department' && q.department_id !== p.department_id)) continue;
      if (this.matches(r, q, x)) n++;
    }
    return n;
  }

  /* ---------- trying things out ---------- */

  /** Put a person on a duty (or clear it) and keep the indexes right. */
  put(duty: Duty, pid: Id | null): void {
    if (duty.person_id) {
      const l = this.byPerson.get(duty.person_id);
      if (l) l.splice(l.indexOf(duty), 1);
    }
    duty.person_id = pid;
    if (pid) {
      const l = this.byPerson.get(pid);
      if (l) l.push(duty); else this.byPerson.set(pid, [duty]);
    }
  }

  /** People who could take this duty, best first. Standby people in the same session lead the list. */
  suggest(duty: Duty, opts: { max?: Strength; exclude?: Id[] } = {}): { person: Person; check: Check; standby?: Duty; load: number; target: number; busy?: Duty }[] {
    const max = ORDER[opts.max ?? 'warn'], targets = this.targets(duty.exam_id);
    const standby = new Map((this.bySession.get(duty.session_id) ?? []).filter((x) => x.duty_key === 'standby' && x.person_id && x.id !== duty.id).map((x) => [x.person_id!, x]));
    const out = [];
    for (const p of this.d.people) {
      if (p.id === duty.person_id || opts.exclude?.includes(p.id)) continue;
      const sb = standby.get(p.id);
      const check = this.check(p.id, duty, sb && new Set([sb.id]));
      if (ORDER[check.level] > max) continue;
      out.push({ person: p, check, standby: sb, load: this.load(p.id, duty.exam_id), target: targets.get(p.id) ?? 0 });
    }
    const key = (x: any) => (x.standby ? 0 : 1000) + ORDER[x.check.level] * 100 + (x.load - x.target) * 5 + x.check.issues.reduce((n: number, i: Issue) => n + (i.strength === 'prefer' ? i.weight : 0), 0) * 0.5;
    return out.sort((a, b) => key(a) - key(b) || a.person.name.localeCompare(b.person.name));
  }

  /** For one session: how many people are free, and what is stopping the others. */
  whyNot(sessionId: Id, dutyKey = 'supervisor'): { free: number; warn: number; total: number; reasons: { key: string; label: string; n: number; only: number }[] } {
    const s = this.session.get(sessionId)!;
    const probe: Duty = { id: 'probe', exam_id: s.exam_id, session_id: s.id, block_id: null, duty_key: dutyKey, idx: 0, person_id: null, pinned: false, status: 'open', points: 1, flags: {}, history: [] };
    const m = new Map<string, { n: number; only: number }>();
    let free = 0, warn = 0, total = 0;
    for (const p of this.d.people) {
      const c = this.check(p.id, probe);
      if (c.issues.some((i) => ['inactive', 'who_can', 'exempt_designation'].includes(i.key) && i.strength === 'block')) continue;
      total++;
      const stop = c.issues.filter((i) => ORDER[i.strength] >= 3);
      if (!stop.length) { if (c.level === 'warn') warn++; else free++; continue; }
      const top = m.get(stop[0].key) ?? { n: 0, only: 0 };
      top.n++;
      if (new Set(stop.map((i) => i.key)).size === 1) top.only++;
      m.set(stop[0].key, top);
    }
    const label = (k: string) => DEF[k]?.title ?? this.d.rules.find((r) => 'custom:' + r.id === k)?.title ?? k;
    return { free, warn, total, reasons: [...m].map(([key, v]) => ({ key, label: label(key), ...v })).sort((a, b) => b.n - a.n) };
  }

  /** Every assignment in an exam that currently breaks a rule. */
  problems(examId: Id, from: Strength = 'approval'): { duty: Duty; check: Check }[] {
    return (this.byExam.get(examId) ?? []).filter((x) => x.person_id && this.counts(x)).map((duty) => ({ duty, check: this.check(duty.person_id!, duty) })).filter((x) => ORDER[x.check.level] >= ORDER[from]);
  }
}

export const round = (n: number): number => Math.round(n * 10) / 10;
