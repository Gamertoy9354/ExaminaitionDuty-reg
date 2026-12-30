import { withDefaults } from './defaults.ts';
export type Strength = 'block' | 'approval' | 'warn' | 'prefer' | 'off';
export type Id = string;

export type Department = { id: Id; code: string; name: string; extra?: any };
export type Designation = { id: Id; name: string; share: number; rank: number; extra?: any };
export type Person = {
  id: Id; code: string; name: string; email?: string | null; phone?: string | null;
  department_id: Id | null; designation_id: Id | null; staff_type: string; gender?: string | null;
  joined_on?: string | null; left_on?: string | null; active: boolean; tags: string[]; subject_ids: Id[];
  weekly_off: number[]; work_start?: string | null; work_end?: string | null;
  opening_balance: number; prefs: { avoid_days?: number[]; avoid_sessions?: string[] }; extra: any;
};
export type Subject = { id: Id; code: string; name: string; department_id: Id | null; semester: number | null; extra?: any };
export type Group = { id: Id; name: string; department_id: Id | null; semester: number | null; strength: number; extra?: any };
export type Room = { id: Id; code: string; building?: string | null; floor?: string | null; capacity: number; sort: number; active: boolean; extra?: any };
export type Period = {
  id: Id; person_id: Id; day: number; start_time: string; end_time: string; subject_id: Id | null; group_id: Id | null;
  room?: string | null; valid_from?: string | null; valid_to?: string | null;
};
export type Holiday = { id: Id; from_date: string; to_date: string; name: string; kind: 'holiday' | 'vacation' };
export type Absence = {
  id: Id; person_id: Id; category: 'leave' | 'external' | 'exemption' | 'preference'; kind: string;
  from_date: string; to_date: string; from_time?: string | null; to_time?: string | null;
  reason?: string | null; ref?: string | null; status: 'requested' | 'approved' | 'rejected' | 'cancelled'; step: number;
  decided_by?: string | null; decided_at?: string | null; decide_note?: string | null; created_at?: string;
};
export type Relation = { id: Id; person_id: Id; group_id: Id; note?: string | null };
export type Exam = {
  id: Id; name: string; kind: string; status: 'draft' | 'review' | 'published' | 'closed' | 'archived';
  start_date: string; end_date: string; room_mode: 'named' | 'draw'; class_policy: 'running' | 'suspended' | 'semesters';
  suspended_semesters: number[]; published_at?: string | null; result?: Record<Id, { points: number; target: number }> | null; notes?: string | null; extra?: any;
};
export type Session = {
  id: Id; exam_id: Id; date: string; start_time: string; end_time: string; label: string;
  status: 'scheduled' | 'cancelled'; drawn_at?: string | null; drawn_by?: string | null; checkin_code?: string | null;
};
export type Paper = { id: Id; session_id: Id; subject_id: Id | null; group_id: Id | null; students: number };
export type Block = { id: Id; session_id: Id; room_id: Id | null; label: string; students: number; paper_ids: Id[]; extra_minutes: number; note?: string | null };
export type Duty = {
  id: Id; exam_id: Id; session_id: Id; block_id: Id | null; duty_key: string; idx: number;
  person_id: Id | null; pinned: boolean; status: 'open' | 'assigned' | 'confirmed' | 'declined';
  why?: string | null; override_reason?: string | null; decline_reason?: string | null; points: number;
  assigned_at?: string | null; confirmed_at?: string | null; attendance?: 'present' | 'late' | 'absent' | null; attended_at?: string | null;
  flags: Record<string, any>; history: any[];
};
export type RuleScope = { exam_kind?: string; department_id?: Id; designation_id?: Id; person_id?: Id; duty_key?: string };
export type Condition = { f: string; op: string; v: any };
export type RuleRow = {
  id: Id; key: string; title?: string | null; strength: Strength; value: any; weight: number; scope: RuleScope;
  from_date?: string | null; to_date?: string | null; enabled: boolean; note?: string | null; sort: number;
  custom?: null | { match: 'all' | 'any'; when: Condition[]; effect: { type: 'flag' | 'limit'; n?: number; per?: 'session' | 'day' | 'week' | 'exam'; by?: 'person' | 'department' | 'everyone' } };
};
export type Swap = {
  id: Id; duty_id: Id; from_person: Id; to_person: Id; other_duty_id?: Id | null; reason?: string | null;
  status: 'requested' | 'accepted' | 'approved' | 'rejected' | 'cancelled'; created_at?: string; decide_note?: string | null;
};
export type Offer = { id: Id; duty_id: Id; person_id: Id; status: 'offered' | 'accepted' | 'declined' | 'expired'; expires_at: string; created_at?: string };
export type Cover = { id: Id; duty_id: Id; period_id: Id; date: string; person_id: Id };
export type Notice = { id: Id; person_id: Id | null; profile_id?: Id | null; kind: string; title: string; body: string; data: any; read_at?: string | null; created_at?: string; push?: string };
export type Profile = { id: Id; role: string; person_id: Id | null; name: string; email: string; active: boolean; must_change: boolean };

export type Data = {
  rev: number;
  college: { id: Id; name: string; code: string };
  settings: Record<string, any>;
  departments: Department[]; designations: Designation[]; people: Person[]; subjects: Subject[]; groups: Group[]; rooms: Room[];
  timetable: Period[]; holidays: Holiday[]; absences: Absence[]; relations: Relation[];
  exams: Exam[]; sessions: Session[]; papers: Paper[]; blocks: Block[]; duties: Duty[];
  rules: RuleRow[]; swaps: Swap[]; offers: Offer[]; covers: Cover[]; notices: Notice[]; profiles: Profile[];
};

export type Issue = { key: string; text: string; strength: Strength; weight: number };
export type Check = { level: 'ok' | Strength; issues: Issue[] };
export type Op = { t: string; op: 'insert' | 'update' | 'delete'; id: Id; v?: any };

export const TABLES = [
  'departments', 'designations', 'people', 'subjects', 'groups', 'rooms', 'timetable', 'holidays', 'absences', 'relations',
  'exams', 'sessions', 'papers', 'blocks', 'duties', 'rules', 'swaps', 'offers', 'covers', 'notices', 'profiles',
] as const;

export const emptyData = (): Data => {
  const d: any = { rev: 0, college: { id: '', name: '', code: '' }, settings: {} };
  for (const t of TABLES) d[t] = [];
  return d;
};

/** Postgres sends times as 10:30:00 and leaves out empty lists. Bring everything into the shape the engine expects. */
export const tidy = (d: any): Data => {
  for (const t of TABLES) d[t] ??= [];
  // Saved settings hold only what the college changed. Without the defaults the engine would not know where each duty sits.
  d.settings = withDefaults(d.settings ?? {});
  for (const t of ['sessions', 'timetable', 'absences', 'people']) for (const x of d[t]) for (const k of ['start_time', 'end_time', 'from_time', 'to_time', 'work_start', 'work_end']) if (typeof x[k] === 'string') x[k] = x[k].slice(0, 5);
  // Roles without access to full staff records still get names, and absences without reasons.
  const have = new Set(d.people.map((p: any) => p.id));
  for (const p of d.directory ?? []) if (!have.has(p.id)) d.people.push({ staff_type: 'teaching', active: true, tags: [], subject_ids: [], weekly_off: [], opening_balance: 0, prefs: {}, extra: {}, ...p });
  const seen = new Set(d.absences.map((a: any) => a.id));
  for (const a of d.blackout ?? []) if (!seen.has(a.id)) d.absences.push(a);
  return d;
};
