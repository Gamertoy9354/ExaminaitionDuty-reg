import type { RuleRow, Strength } from './types.ts';

/** One editable value inside a rule. The admin panel draws its form from this list. */
export type Field =
  | { k: string; label: string; type: 'number'; min?: number; max?: number; step?: number }
  | { k: string; label: string; type: 'yesno' | 'time' | 'text' }
  | { k: string; label: string; type: 'choice'; options: [string, string][] }
  | { k: string; label: string; type: 'perDuty'; of: 'number' | 'staffTypes'; step?: number }
  | { k: string; label: string; type: 'designations' | 'roles' };

export type RuleDef = {
  key: string; group: string; title: string; help: string; strength: Strength; value: any; weight?: number;
  fields: Field[]; strengths?: Strength[];
};

const ANY: Strength[] = ['block', 'approval', 'warn', 'prefer', 'off'];
const SETTING: Strength[] = ['warn', 'off'];

const need = (key: string, title: string, help: string, value: any, strength: Strength = 'warn'): RuleDef => ({
  key: 'staff_' + key, group: 'How many people', title, help, strength, value, strengths: SETTING, fields: STAFF_FIELDS,
});

export const STAFF_FIELDS: Field[] = [
  { k: 'basis', label: 'Counted', type: 'choice', options: [['block', 'For each block'], ['session', 'For each session'], ['blocks', 'For every group of blocks']] },
  { k: 'n', label: 'People', type: 'number', min: 0, max: 50 },
  { k: 'every', label: 'Blocks in a group', type: 'number', min: 1, max: 100 },
  { k: 'above', label: 'If students are more than', type: 'number', min: 0, max: 10000 },
  { k: 'then', label: 'Then people', type: 'number', min: 0, max: 50 },
];

export const CATALOG: RuleDef[] = [
  // Clashes
  { key: 'double_booking', group: 'Clashes', title: 'One person, one place at a time', help: 'Stops a person being put in two duties that overlap.', strength: 'block', value: {}, fields: [], strengths: ANY },
  { key: 'class_clash', group: 'Clashes', title: 'Class at the same time', help: 'Uses the weekly timetable. A class that has been covered by someone else no longer counts.', strength: 'approval', value: { reporting: true }, fields: [{ k: 'reporting', label: 'Include the reporting time before the exam', type: 'yesno' }], strengths: ANY },
  { key: 'on_leave', group: 'Clashes', title: 'Approved leave', help: 'Any approved leave that overlaps the duty.', strength: 'block', value: {}, fields: [], strengths: ANY },
  { key: 'leave_pending', group: 'Clashes', title: 'Leave requested, not decided', help: 'Someone has applied for leave on that date.', strength: 'warn', value: {}, fields: [], strengths: ANY },
  { key: 'external_duty', group: 'Clashes', title: 'Outside duty', help: 'Called away by the university, for example as an observer or squad member.', strength: 'block', value: {}, fields: [], strengths: ANY },
  { key: 'own_subject', group: 'Clashes', title: 'Teacher supervises own subject', help: 'The paper in the block is a subject this person teaches.', strength: 'block', value: {}, fields: [], strengths: ANY },
  { key: 'own_department', group: 'Clashes', title: 'Teacher supervises own department', help: 'The students in the block belong to the person’s own department.', strength: 'off', value: {}, fields: [], strengths: ANY },
  { key: 'relative', group: 'Clashes', title: 'Relative sitting the exam', help: 'The person has declared a relative in that class.', strength: 'block', value: {}, fields: [], strengths: ANY },
  { key: 'off_hours', group: 'Clashes', title: 'Weekly off and working hours', help: 'Days off and working hours come from the person’s profile.', strength: 'block', value: {}, fields: [], strengths: ANY },
  { key: 'vacation', group: 'Clashes', title: 'Holiday or vacation', help: 'The date is marked in the holiday list.', strength: 'warn', value: {}, fields: [], strengths: ANY },

  // Limits
  { key: 'max_day', group: 'Limits on each person', title: 'Most duties in a day', help: 'Counted across every exam.', strength: 'block', value: { n: 2 }, fields: [{ k: 'n', label: 'Duties', type: 'number', min: 1, max: 6 }], strengths: ANY },
  { key: 'max_week', group: 'Limits on each person', title: 'Most duties in a week', help: 'Monday to Sunday.', strength: 'warn', value: { n: 6 }, fields: [{ k: 'n', label: 'Duties', type: 'number', min: 1, max: 20 }], strengths: ANY },
  { key: 'max_exam', group: 'Limits on each person', title: 'Most duties in an exam', help: 'Either a fixed number, or the fair target plus a margin.', strength: 'warn', value: { mode: 'target', n: 1 }, fields: [{ k: 'mode', label: 'Measured as', type: 'choice', options: [['target', 'Fair target plus'], ['fixed', 'A fixed number']] }, { k: 'n', label: 'Number', type: 'number', min: 0, max: 40 }], strengths: ANY },
  { key: 'min_exam', group: 'Limits on each person', title: 'Fewest duties in an exam', help: 'Auto-fill tries to give everyone at least this many.', strength: 'prefer', value: { n: 1 }, weight: 4, fields: [{ k: 'n', label: 'Duties', type: 'number', min: 0, max: 20 }], strengths: ['prefer', 'off'] },
  { key: 'rest', group: 'Limits on each person', title: 'Rest between two duties', help: 'Gap needed between the end of one duty and the start of the next on the same day.', strength: 'warn', value: { minutes: 45 }, fields: [{ k: 'minutes', label: 'Minutes', type: 'number', min: 0, max: 600, step: 5 }], strengths: ANY },
  { key: 'consecutive', group: 'Limits on each person', title: 'Duty days in a row', help: 'More days than this in a row is flagged.', strength: 'prefer', value: { n: 3 }, weight: 4, fields: [{ k: 'n', label: 'Days', type: 'number', min: 1, max: 30 }], strengths: ANY },
  { key: 'same_day', group: 'Limits on each person', title: 'Two sessions on one day', help: 'Avoids giving someone both the morning and the afternoon.', strength: 'prefer', value: {}, weight: 5, fields: [], strengths: ANY },

  // Staffing
  { key: 'block_size', group: 'How many people', title: 'Students in a block', help: 'Used to work out how many blocks each session needs. Room capacity still applies.', strength: 'warn', value: { n: 30 }, fields: [{ k: 'n', label: 'Students', type: 'number', min: 1, max: 500 }], strengths: ['warn'] },
  { key: 'mixed_blocks', group: 'How many people', title: 'Different papers in one block', help: 'Mixing papers can save rooms and supervisors.', strength: 'warn', value: { allowed: false }, fields: [{ k: 'allowed', label: 'Allow mixing', type: 'yesno' }], strengths: ['warn'] },
  need('supervisor', 'Supervisors', 'People in each block for the whole exam.', { basis: 'block', n: 1, every: 1, above: 40, then: 2 }),
  need('reliever', 'Relievers', 'Give supervisors a short break.', { basis: 'blocks', n: 1, every: 10, above: null, then: null }),
  need('standby', 'Standby people', 'Ready to step in if someone cannot attend.', { basis: 'session', n: 1, every: 1, above: null, then: null }),
  need('senior', 'Senior supervisors', 'In charge of the session.', { basis: 'session', n: 1, every: 1, above: 800, then: 2 }),
  need('squad', 'Internal squad', 'Moves between blocks to prevent unfair means.', { basis: 'blocks', n: 3, every: 10, above: null, then: null }, 'off'),
  need('support', 'Support staff', 'Peons and helpers.', { basis: 'blocks', n: 1, every: 4, above: null, then: null }, 'off'),

  // Eligibility
  { key: 'who_can', group: 'Who may do it', title: 'Staff types for each duty', help: 'For example, only teaching staff may supervise a block.', strength: 'block', value: { types: { supervisor: ['teaching'], reliever: ['teaching'], standby: ['teaching'], senior: ['teaching'], squad: ['teaching'], support: ['non-teaching'] } }, fields: [{ k: 'types', label: 'Allowed staff', type: 'perDuty', of: 'staffTypes' }], strengths: ANY },
  { key: 'exempt_designation', group: 'Who may do it', title: 'Designations that never do duty', help: 'For example the Principal.', strength: 'block', value: { ids: [] }, fields: [{ k: 'ids', label: 'Exempt', type: 'designations' }], strengths: ANY },
  { key: 'exemption', group: 'Who may do it', title: 'Personal exemption', help: 'Medical, maternity or other exemptions with dates.', strength: 'block', value: {}, fields: [], strengths: ANY },
  { key: 'senior_rank', group: 'Who may do it', title: 'Seniority for senior and squad duties', help: 'Rank comes from the designation list. A higher number is more senior.', strength: 'prefer', value: { min: { senior: 2, squad: 2 } }, weight: 6, fields: [{ k: 'min', label: 'Lowest rank', type: 'perDuty', of: 'number' }], strengths: ANY },
  { key: 'new_staff', group: 'Who may do it', title: 'New staff need a partner', help: 'Someone new should share the block with an experienced colleague.', strength: 'prefer', value: { months: 6 }, weight: 3, fields: [{ k: 'months', label: 'Months counted as new', type: 'number', min: 0, max: 60 }], strengths: ANY },
  { key: 'gender_mix', group: 'Who may do it', title: 'At least one woman in shared duties', help: 'Applies to squads and to blocks with two or more supervisors.', strength: 'prefer', value: {}, weight: 4, fields: [], strengths: ANY },

  // Fairness
  { key: 'points', group: 'Fairness', title: 'Points for each kind of duty', help: 'Auto-fill balances points, not just the number of duties.', strength: 'warn', value: { duty: { supervisor: 1, reliever: 1, standby: 0.5, senior: 1, squad: 1, support: 1 }, weekend: 1.25, extra_hour: 0.25 }, fields: [{ k: 'duty', label: 'Points', type: 'perDuty', of: 'number', step: 0.25 }, { k: 'weekend', label: 'Weekend multiplier', type: 'number', min: 1, max: 5, step: 0.05 }, { k: 'extra_hour', label: 'Extra for each hour over three', type: 'number', min: 0, max: 5, step: 0.05 }], strengths: ['warn'] },
  { key: 'share', group: 'Fairness', title: 'Different share by designation', help: 'Shares are set in the designation list. Off means everyone gets an equal share.', strength: 'prefer', value: {}, weight: 8, fields: [], strengths: ['prefer', 'off'] },
  { key: 'carry', group: 'Fairness', title: 'Carry balance to the next exam', help: 'Someone who did more last time gets less this time.', strength: 'prefer', value: { days: 365 }, weight: 8, fields: [{ k: 'days', label: 'Look back, in days', type: 'number', min: 30, max: 1500 }], strengths: ['prefer', 'off'] },
  { key: 'department_share', group: 'Fairness', title: 'Share taken from one department', help: 'Keeps enough people in each department during a session.', strength: 'warn', value: { pct: 40 }, fields: [{ k: 'pct', label: 'Most, in percent', type: 'number', min: 5, max: 100, step: 5 }], strengths: ANY },
  { key: 'preferences', group: 'Fairness', title: 'Personal time preferences', help: 'Days or sessions a person would rather avoid.', strength: 'prefer', value: {}, weight: 3, fields: [], strengths: ['warn', 'prefer', 'off'] },

  // Process
  { key: 'signoff', group: 'Process and timing', title: 'Sign-off before publishing', help: 'Only a role with the sign-off permission can publish.', strength: 'off', value: {}, fields: [], strengths: ['approval', 'off'] },
  { key: 'confirm', group: 'Process and timing', title: 'People must confirm their duty', help: 'A reminder goes out if nobody confirms in time.', strength: 'warn', value: { hours: 24 }, fields: [{ k: 'hours', label: 'Hours allowed', type: 'number', min: 1, max: 240 }], strengths: SETTING },
  { key: 'reminders', group: 'Process and timing', title: 'Duty reminders', help: 'One the evening before and one on the day.', strength: 'warn', value: { evening: '18:00', hours: 2 }, fields: [{ k: 'evening', label: 'Evening before, at', type: 'time' }, { k: 'hours', label: 'Hours before reporting', type: 'number', min: 0, max: 24 }], strengths: SETTING },
  { key: 'report', group: 'Process and timing', title: 'Reporting time', help: 'Minutes before the exam starts.', strength: 'warn', value: { minutes: { supervisor: 45, reliever: 45, standby: 45, senior: 60, squad: 30, support: 60 } }, fields: [{ k: 'minutes', label: 'Minutes before', type: 'perDuty', of: 'number', step: 5 }], strengths: ['warn'] },
  { key: 'swaps', group: 'Process and timing', title: 'Swaps between people', help: 'Approval means the exam cell must agree after both people do. Warn means it happens straight away. Off removes the button.', strength: 'approval', value: { hours: 12 }, fields: [{ k: 'hours', label: 'Closes this many hours before', type: 'number', min: 0, max: 240 }], strengths: ['approval', 'warn', 'off'] },
  { key: 'decline', group: 'Process and timing', title: 'Declining a duty', help: 'Block means people cannot decline late in the app and must call. Anything softer accepts it and alerts the exam cell.', strength: 'warn', value: { hours: 48 }, fields: [{ k: 'hours', label: 'Counts as late within, hours', type: 'number', min: 0, max: 240 }], strengths: ['block', 'warn', 'off'] },
  { key: 'late', group: 'Process and timing', title: 'Late and no-show alerts', help: 'Measured from the reporting time.', strength: 'warn', value: { late: 5, noshow: 15 }, fields: [{ k: 'late', label: 'Late after, minutes', type: 'number', min: 0, max: 120 }, { k: 'noshow', label: 'No-show after, minutes', type: 'number', min: 1, max: 180 }], strengths: SETTING },
  { key: 'checkin', group: 'Process and timing', title: 'How people check in', help: 'With a code, people type the number shown in the control room.', strength: 'warn', value: { method: 'code' }, fields: [{ k: 'method', label: 'Method', type: 'choice', options: [['admin', 'Exam cell marks them'], ['code', 'Phone, with the control room code'], ['self', 'Phone, without a code']] }], strengths: ['warn'] },
  { key: 'replace', group: 'Process and timing', title: 'Replacing someone who cannot attend', help: 'With automatic on, the standby person is moved in without waiting for the admin.', strength: 'warn', value: { auto: false, minutes: 10 }, fields: [{ k: 'auto', label: 'Move the standby person in automatically', type: 'yesno' }, { k: 'minutes', label: 'Minutes to answer an offer', type: 'number', min: 2, max: 240 }], strengths: ['warn'] },
  { key: 'leave_path', group: 'Process and timing', title: 'Who approves leave', help: 'Requests go to each role in turn. The exam controller can decide at any point.', strength: 'approval', value: { roles: ['hod', 'controller'] }, fields: [{ k: 'roles', label: 'In this order', type: 'roles' }], strengths: ['approval'] },
  { key: 'pay', group: 'Process and timing', title: 'Payment for each duty', help: 'Used in the payment report. Leave at zero until you have the official rates.', strength: 'warn', value: { rate: { supervisor: 0, reliever: 0, standby: 0, senior: 0, squad: 0, support: 0 } }, fields: [{ k: 'rate', label: 'Rupees', type: 'perDuty', of: 'number', step: 5 }], strengths: SETTING },
];

export const DEF: Record<string, RuleDef> = Object.fromEntries(CATALOG.map((c) => [c.key, c]));

export const baseRules = (id: () => string): RuleRow[] =>
  CATALOG.map((c, i) => ({
    id: id(), key: c.key, title: null, strength: c.strength, value: structuredClone(c.value), weight: c.weight ?? 5,
    scope: {}, from_date: null, to_date: null, enabled: true, note: null, sort: i, custom: null,
  }));

/** Fields available in the "write your own rule" builder. */
export const FACTS: { f: string; label: string; type: 'department' | 'designation' | 'staffType' | 'gender' | 'tag' | 'number' | 'weekday' | 'time' | 'duty' | 'examKind' | 'text' | 'person' | 'semester' }[] = [
  { f: 'person', label: 'Person', type: 'person' },
  { f: 'department', label: 'Person’s department', type: 'department' },
  { f: 'designation', label: 'Person’s designation', type: 'designation' },
  { f: 'staff_type', label: 'Staff type', type: 'staffType' },
  { f: 'gender', label: 'Gender', type: 'gender' },
  { f: 'tag', label: 'Person’s tag', type: 'tag' },
  { f: 'service_months', label: 'Months of service', type: 'number' },
  { f: 'duties_in_exam', label: 'Duties already in this exam', type: 'number' },
  { f: 'duty', label: 'Kind of duty', type: 'duty' },
  { f: 'exam_kind', label: 'Type of exam', type: 'examKind' },
  { f: 'weekday', label: 'Day of the week', type: 'weekday' },
  { f: 'start', label: 'Exam start time', type: 'time' },
  { f: 'building', label: 'Building', type: 'text' },
  { f: 'floor', label: 'Floor', type: 'text' },
  { f: 'students', label: 'Students in the block', type: 'number' },
  { f: 'paper_department', label: 'Students’ department', type: 'department' },
  { f: 'semester', label: 'Students’ semester', type: 'semester' },
];
export const OPS: Record<string, string> = { is: 'is', not: 'is not', gt: 'is more than', lt: 'is less than', has: 'contains' };
