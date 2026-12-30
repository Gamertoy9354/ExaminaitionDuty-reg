/** Everything the admin can restyle or rename. Saved per college in the `settings` table; these are the starting values. */

export const PERMS: [string, string][] = [
  ['records.edit', 'Edit faculty, rooms, subjects and timetable'],
  ['people.view', 'See faculty details and timetables'],
  ['exams.view', 'See exams before they are published'],
  ['exams.edit', 'Create and change exams'],
  ['duties.view', 'See everyone’s duties'],
  ['duties.assign', 'Assign and move people'],
  ['override', 'Go ahead when a rule asks for approval'],
  ['publish', 'Publish duties'],
  ['signoff', 'Give final sign-off'],
  ['examday', 'Run exam day and mark attendance'],
  ['draw', 'Draw blocks at random'],
  ['leave.decide', 'Decide leave requests'],
  ['requests', 'Approve swaps'],
  ['rules', 'Change rules'],
  ['customise', 'Change layout, names and look'],
  ['accounts', 'Create and manage logins'],
  ['reports', 'See reports'],
  ['pay', 'See payments'],
  ['message', 'Send messages to everyone'],
  ['history', 'See the change history'],
];

export const PAGES: [string, string, string, string | null][] = [
  // key, name, icon, permission needed (null = everyone with a faculty record)
  ['dashboard', 'Dashboard', 'layout-dashboard', 'duties.view'],
  ['exams', 'Exams', 'clipboard-list', 'exams.view'],
  ['board', 'Duty board', 'kanban', 'duties.view'],
  ['live', 'Exam day', 'radio', 'examday'],
  ['requests', 'Requests', 'inbox', 'requests|leave.decide'],
  ['people', 'Faculty', 'users', 'people.view'],
  ['timetable', 'Timetable', 'calendar-days', 'people.view'],
  ['records', 'Rooms and lists', 'library', 'records.edit'],
  ['rules', 'Rules', 'sliders-horizontal', 'rules'],
  ['reports', 'Reports', 'chart-column', 'reports'],
  ['messages', 'Messages', 'megaphone', 'message'],
  ['customise', 'Customise', 'palette', 'customise'],
  ['accounts', 'Logins', 'key-round', 'accounts'],
  ['history', 'History', 'history', 'history'],
  ['home', 'My home', 'house', null],
  ['myduties', 'My duties', 'calendar-check', null],
  ['myleave', 'My leave', 'plane', null],
  ['myswaps', 'My swaps', 'repeat', null],
];

export const WIDGETS: [string, string][] = [
  ['today', 'Today’s sessions'], ['needs', 'Needs attention'], ['numbers', 'Key numbers'], ['upcoming', 'Upcoming exams'],
  ['load', 'Duty load by department'], ['confirm', 'Confirmations'], ['away', 'Who is away'], ['note', 'Note for the team'],
];

export const HOME_CARDS: [string, string][] = [
  ['next', 'Next duty'], ['offers', 'Replacement offers'], ['swaps', 'Swap requests for you'], ['upcoming', 'Upcoming duties'],
  ['share', 'Your share so far'], ['notice', 'Notice from the exam cell'], ['notices', 'Latest notifications'],
];

export const DEFAULTS: Record<string, any> = {
  general: {
    app_name: 'Exam Duty', timezone: 'Asia/Kolkata', logo: '', notice: '', team_note: '',
    staff_types: ['teaching', 'non-teaching'],
    sessions: [{ label: 'Morning', start: '10:30', end: '13:00' }, { label: 'Afternoon', start: '14:30', end: '17:00' }],
  },
  labels: {
    person: 'Faculty member', people: 'Faculty', department: 'Department', departments: 'Departments', designation: 'Designation',
    block: 'Block', blocks: 'Blocks', room: 'Room', rooms: 'Rooms', exam: 'Exam', exams: 'Exams', session: 'Session', sessions: 'Sessions',
    group: 'Class', groups: 'Classes', subject: 'Subject', subjects: 'Subjects', duty: 'Duty', duties: 'Duties',
  },
  theme: { brand: '#1f3fc4', accent: '#c8102e', highlight: '#ffe95c', font: 'Anek Latin', radius: 8, density: 'normal', nav: 'side', mode: 'auto' },
  nav: PAGES.map(([key]) => ({ key, name: '', icon: '', hidden: false })),
  dashboard: [
    { key: 'numbers', size: 'full', on: true }, { key: 'needs', size: 'half', on: true }, { key: 'today', size: 'half', on: true },
    { key: 'upcoming', size: 'half', on: true }, { key: 'confirm', size: 'half', on: true }, { key: 'load', size: 'half', on: true },
    { key: 'away', size: 'half', on: true }, { key: 'note', size: 'full', on: false },
  ],
  /** Extra pages the college builds from blocks. */
  pages: [],
  board: { color_by: 'duty', show: ['department', 'points', 'status', 'why'], people_side: 'left' },
  /** Printed duty order. {words} are filled in for each person. */
  letter: { heading: 'Examination duty order', body: 'You are appointed for the duties below in {exam}, from {from} to {to}. Please report to the control room at the time shown.', foot: 'If you cannot attend, tell the exam cell at once so that a replacement can be arranged.', sign: 'Exam controller' },
  /** Public Firebase values the Android app needs to receive notifications. The private key is never stored here. */
  firebase: {},
  app_home: HOME_CARDS.map(([key]) => ({ key, on: true })),
  duties: [
    { key: 'supervisor', name: 'Supervisor', plural: 'Supervisors', color: '#1f3fc4', place: 'block' },
    { key: 'reliever', name: 'Reliever', plural: 'Relievers', color: '#0a7d6c', place: 'session' },
    { key: 'standby', name: 'Standby', plural: 'Standby', color: '#8a5a00', place: 'session' },
    { key: 'senior', name: 'Senior supervisor', plural: 'Senior supervisors', color: '#7a1fa2', place: 'session' },
    { key: 'squad', name: 'Squad', plural: 'Squad', color: '#c8102e', place: 'session' },
    { key: 'support', name: 'Support staff', plural: 'Support staff', color: '#4c5478', place: 'session' },
  ],
  exam_kinds: [
    { key: 'mid', name: 'Mid-semester', room_mode: 'named', class_policy: 'semesters' },
    { key: 'gtu', name: 'GTU theory', room_mode: 'draw', class_policy: 'suspended' },
    { key: 'practical', name: 'Practical or viva', room_mode: 'named', class_policy: 'running' },
    { key: 'other', name: 'Other', room_mode: 'named', class_policy: 'running' },
  ],
  leave_kinds: [
    { key: 'casual', name: 'Casual leave', category: 'leave' }, { key: 'sick', name: 'Sick leave', category: 'leave' },
    { key: 'earned', name: 'Earned leave', category: 'leave' }, { key: 'duty', name: 'Duty leave', category: 'leave' },
    { key: 'observer', name: 'University observer or squad', category: 'external' }, { key: 'paper', name: 'Paper assessment', category: 'external' },
    { key: 'exempt', name: 'Exemption from exam duty', category: 'exemption' }, { key: 'avoid', name: 'Would rather avoid', category: 'preference' },
  ],
  fields: { people: [], rooms: [], subjects: [], groups: [], exams: [], departments: [], designations: [] },
  roles: {
    controller: { name: 'Exam controller', can: ['*'] },
    coordinator: { name: 'Department coordinator', scope: 'department', can: ['people.view', 'exams.view', 'duties.view', 'duties.assign', 'examday', 'requests', 'reports'] },
    hod: { name: 'Head of department', scope: 'department', can: ['people.view', 'exams.view', 'duties.view', 'leave.decide', 'reports'] },
    principal: { name: 'Principal', can: ['people.view', 'exams.view', 'duties.view', 'reports', 'signoff', 'publish'] },
    senior: { name: 'Senior supervisor', can: ['duties.view', 'examday', 'draw'] },
    observer: { name: 'Observer', can: ['draw'] },
    accounts: { name: 'Accounts', can: ['duties.view', 'reports', 'pay'] },
    faculty: { name: 'Faculty', can: [] },
  },
  notifications: {
    published: { on: true, push: true, title: 'New duty: {date}', body: '{duty}, {time}. {place}. Report by {report}.' },
    roster: { on: true, push: true, title: 'You have {count} duties in {exam}', body: '{list}. Open the app to confirm.' },
    changed: { on: true, push: true, title: 'Duty changed: {date}', body: '{duty}, {time}. {place}. Report by {report}.' },
    removed: { on: true, push: true, title: 'Duty removed: {date}', body: 'You no longer have {duty} on {date} at {time}.' },
    confirm: { on: true, push: true, title: 'Please confirm your duty', body: '{duty} on {date} at {time} is waiting for you.' },
    reminder: { on: true, push: true, title: 'Duty tomorrow, {time}', body: '{duty}. {place}. Report by {report}.' },
    today: { on: true, push: true, title: 'Report by {report} today', body: '{duty}, {time}. {place}.' },
    drawn: { on: true, push: true, title: 'Your block is {place}', body: '{duty}, {date} at {time}.' },
    late: { on: true, push: true, title: 'You have not checked in', body: '{duty} reporting time was {report}.' },
    declined: { on: true, push: true, title: '{person} cannot attend', body: '{duty}, {date} at {time}. {place}. Reason: {reason}' },
    noshow: { on: true, push: true, title: '{person} has not arrived', body: '{duty}, {time}. {place}. Choose a replacement.' },
    offer: { on: true, push: true, title: 'Can you take a duty?', body: '{duty}, {date} at {time}. {place}. Answer within {minutes} minutes.' },
    offer_answer: { on: true, push: true, title: '{person} said {answer}', body: '{duty}, {date} at {time}. {place}.' },
    swap: { on: true, push: true, title: '{person} asks to swap', body: 'Their duty: {duty}, {date} at {time}.' },
    swap_result: { on: true, push: true, title: 'Swap {answer}', body: '{duty}, {date} at {time}.' },
    leave: { on: true, push: true, title: 'Leave request from {person}', body: '{from} to {to}. {reason}' },
    leave_result: { on: true, push: true, title: 'Your request was {answer}', body: '{from} to {to}. {reason}' },
    cover: { on: true, push: true, title: 'Please cover a class', body: '{subject} on {date} at {time}, for {person}.' },
    message: { on: true, push: true, title: '{title}', body: '{body}' },
  },
};

/** Saved settings win, but keys added in a later version of the app still get a starting value. */
export const withDefaults = (saved: Record<string, any>): Record<string, any> => {
  const out: Record<string, any> = {};
  for (const [k, def] of Object.entries(DEFAULTS)) {
    const s = saved?.[k];
    out[k] = s === undefined || s === null ? structuredClone(def)
      : Array.isArray(def) ? s
      // The role list is taken as saved, or a role the college deleted would come back.
      : k === 'roles' ? { controller: def.controller, ...s }
      : { ...structuredClone(def), ...s };
  }
  // Lists of pages and cards: keep the saved order, add anything new at the end.
  for (const [k, all] of [['nav', PAGES.map((p) => p[0])], ['app_home', HOME_CARDS.map((p) => p[0])], ['dashboard', WIDGETS.map((p) => p[0])]] as [string, string[]][]) {
    const have = new Set(out[k].map((x: any) => x.key));
    for (const key of all) if (!have.has(key)) out[k].push(DEFAULTS[k].find((x: any) => x.key === key) ?? { key, on: false, size: 'half' });
  }
  return out;
};

/** Does a role hold a permission? `a|b` means either one. The controller can never be locked out. */
export const allows = (settings: Record<string, any>, role: string, perm: string | null): boolean => {
  if (perm === null || role === 'controller') return true;
  const can: string[] = settings.roles?.[role]?.can ?? [];
  return can.includes('*') || perm.split('|').some((p) => can.includes(p));
};
