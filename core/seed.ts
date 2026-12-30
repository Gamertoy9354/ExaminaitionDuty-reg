import type { Data, Id } from './types.ts';
import { emptyData } from './types.ts';
import { baseRules } from './catalog.ts';
import { DEFAULTS } from './defaults.ts';
import { rng } from './solver.ts';
import { addDays, dow, weekStart } from './time.ts';

/**
 * Made-up sample data in the shape of an engineering college. Every name is invented.
 * Used by the demo, the tests and the "Load sample data" button.
 */
const FIRST_F = ['Nisha', 'Meera', 'Kavita', 'Pooja', 'Sonal', 'Reena', 'Hetal', 'Bhavna', 'Komal', 'Urvi', 'Dipti', 'Jinal', 'Krupa', 'Mansi', 'Payal', 'Riddhi', 'Shruti', 'Tejal', 'Vaishali', 'Zeel'];
const FIRST_M = ['Harsh', 'Rakesh', 'Amit', 'Dhruv', 'Imran', 'Vivek', 'Chirag', 'Darshan', 'Gaurav', 'Jignesh', 'Ketan', 'Mitesh', 'Nirav', 'Parth', 'Rahul', 'Sagar', 'Tushar', 'Yash', 'Bhavesh', 'Ankit'];
const LAST = ['Parmar', 'Joshi', 'Rana', 'Trivedi', 'Mistry', 'Gamit', 'Vyas', 'Solanki', 'Chauhan', 'Patel', 'Shaikh', 'Bhatt', 'Desai', 'Naik', 'Chaudhari', 'Vasava', 'Tandel', 'Modi', 'Pandya', 'Dave'];
const DEPTS: [string, string, string[]][] = [
  ['CE', 'Computer Engineering', ['Data Structures', 'Database Systems', 'Operating Systems', 'Computer Networks', 'Software Engineering', 'Machine Learning']],
  ['IT', 'Information Technology', ['Web Technology', 'Object Oriented Programming', 'Information Security', 'Cloud Computing', 'Data Mining', 'Mobile Computing']],
  ['ME', 'Mechanical Engineering', ['Thermodynamics', 'Fluid Mechanics', 'Machine Design', 'Manufacturing Processes', 'Heat Transfer', 'Dynamics of Machinery']],
  ['EE', 'Electrical Engineering', ['Circuit Theory', 'Electrical Machines', 'Power Systems', 'Control Systems', 'Power Electronics', 'Switchgear']],
  ['CL', 'Civil Engineering', ['Surveying', 'Structural Analysis', 'Soil Mechanics', 'Concrete Technology', 'Hydrology', 'Highway Engineering']],
  ['AS', 'Applied Sciences', ['Mathematics', 'Physics', 'Chemistry', 'Communication Skills', 'Environmental Science', 'Engineering Graphics']],
];
const SLOTS: [string, string][] = [['09:30', '10:30'], ['10:30', '11:30'], ['12:00', '13:00'], ['13:00', '14:00'], ['14:15', '15:15'], ['15:15', '16:15']];

export const seedData = (today: string, uid: () => Id, size = 60, start?: string): Data => {
  const d = emptyData(), r = rng(42), pick = <T>(a: T[]): T => a[Math.floor(r() * a.length)];
  d.college = { id: uid(), name: 'R. N. G. Patel Institute of Technology', code: 'RNGPIT' };
  d.settings = structuredClone(DEFAULTS);
  const desig = [['Professor', 0.5, 4], ['Associate Professor', 0.75, 3], ['Assistant Professor', 1, 2], ['Lecturer', 1, 1], ['Laboratory Assistant', 1, 0], ['Principal', 0, 5]]
    .map(([name, share, rank]) => ({ id: uid(), name: name as string, share: share as number, rank: rank as number }));
  d.designations = desig;
  d.rules = baseRules(uid);
  d.rules.find((x) => x.key === 'exempt_designation')!.value = { ids: [desig[5].id] };

  const used = new Set<string>();
  DEPTS.forEach(([code, name, subs], di) => {
    const dep = { id: uid(), code, name };
    d.departments.push(dep);
    const sem = [3, 3, 5, 5, 7, 7];
    subs.forEach((s, i) => d.subjects.push({ id: uid(), code: `${code}${sem[i]}0${i + 1}`, name: s, department_id: dep.id, semester: code === 'AS' ? 1 : sem[i] }));
    if (code !== 'AS') for (const sm of [3, 5, 7]) d.groups.push({ id: uid(), name: `${code} Sem ${sm}`, department_id: dep.id, semester: sm, strength: [110, 64, 52, 48, 40][di] - (sm - 3) * 2 });
    const mySubs = d.subjects.filter((x) => x.department_id === dep.id);
    const n = Math.round(size / DEPTS.length);
    for (let i = 0; i < n; i++) {
      const woman = r() < 0.42;
      let nm = '';
      do nm = `${pick(woman ? FIRST_F : FIRST_M)} ${pick(LAST)}`; while (used.has(nm));
      used.add(nm);
      const rank = i === 0 ? 0 : i <= 2 ? 1 : i === n - 1 ? 3 : 2;
      const from = Math.floor(r() * mySubs.length);
      d.people.push({
        id: uid(), code: `${code}${String(i + 1).padStart(2, '0')}`, name: nm, email: `${nm.toLowerCase().replace(' ', '.')}@example.edu`, phone: null, department_id: dep.id, designation_id: desig[rank].id,
        staff_type: 'teaching', gender: woman ? 'F' : 'M', joined_on: i === n - 1 ? addDays(today, -60) : `20${10 + Math.floor(r() * 14)}-07-01`, left_on: null, active: true, tags: i === 0 ? ['HOD'] : [],
        subject_ids: [mySubs[from].id, mySubs[(from + 1) % mySubs.length].id], weekly_off: [7], work_start: null, work_end: null, opening_balance: 0, prefs: r() < 0.15 ? { avoid_days: [6] } : {}, extra: {},
      });
    }
  });
  for (let i = 0; i < 6; i++) {
    const nm = `${pick(FIRST_M)} ${pick(LAST)} (Lab)`;
    d.people.push({ id: uid(), code: `LAB${i + 1}`, name: nm, email: null, phone: null, department_id: d.departments[i].id, designation_id: desig[4].id, staff_type: 'non-teaching', gender: 'M', joined_on: '2015-07-01', left_on: null, active: true, tags: [], subject_ids: [], weekly_off: [7], work_start: null, work_end: null, opening_balance: 0, prefs: {}, extra: {} });
  }

  [['A', 'Main', 'Ground', 8, 30], ['B', 'Main', 'First', 8, 32], ['C', 'Annexe', 'Ground', 6, 40]].forEach(([w, b, f, n, cap], bi) => {
    for (let i = 1; i <= +n; i++) d.rooms.push({ id: uid(), code: `${w}-${100 * (f === 'First' ? 2 : 1) + i}`, building: b as string, floor: f as string, capacity: +cap, sort: bi * 100 + i, active: true });
  });

  // A weekly timetable: every teacher has a believable load and is never in two classes at once.
  const groupBusy = new Set<string>();
  for (const p of d.people.filter((x) => x.staff_type === 'teaching')) {
    const own = d.groups.filter((g) => g.department_id === p.department_id), groups = own.length ? own : d.groups, busy = new Set<string>();
    const want = p.designation_id === desig[0].id ? 5 : p.designation_id === desig[1].id ? 8 : 11;
    for (let k = 0, t = 0; k < want && t < 200; t++) {
      const day = 1 + Math.floor(r() * 5), s = Math.floor(r() * SLOTS.length), g = pick(groups), key = `${day}-${s}`;
      if (busy.has(key) || groupBusy.has(g.id + key)) continue;
      busy.add(key); groupBusy.add(g.id + key); k++;
      d.timetable.push({ id: uid(), person_id: p.id, day, start_time: SLOTS[s][0], end_time: SLOTS[s][1], subject_id: pick(p.subject_ids), group_id: g.id, room: null, valid_from: null, valid_to: null });
    }
  }

  // Two exams: a published mid-sem starting next Monday, and a GTU exam still in draft two weeks later.
  const mon = start ?? addDays(weekStart(today), 7), gen = d.settings.general.sessions;
  const mk = (name: string, kind: string, start: string, days: number, sems: number[], mode: 'named' | 'draw', policy: 'suspended' | 'semesters') => {
    const e = { id: uid(), name, kind, status: 'draft' as const, start_date: start, end_date: addDays(start, days - 1), room_mode: mode, class_policy: policy, suspended_semesters: sems, published_at: null, result: null, notes: null, extra: {} };
    d.exams.push(e);
    let i = 0;
    for (let k = 0; k < days; k++) {
      const date = addDays(start, k);
      if (dow(date) === 7) continue;
      gen.forEach((g: any, gi: number) => {
        const s = { id: uid(), exam_id: e.id, date, start_time: g.start, end_time: g.end, label: g.label, status: 'scheduled' as const, drawn_at: null, drawn_by: null, checkin_code: null };
        d.sessions.push(s);
        const sem = sems[(gi + k) % sems.length];
        for (const grp of d.groups.filter((x) => x.semester === sem)) {
          const subs = d.subjects.filter((x) => x.department_id === grp.department_id && x.semester === sem);
          d.papers.push({ id: uid(), session_id: s.id, subject_id: subs[Math.floor(i / 2) % subs.length].id, group_id: grp.id, students: grp.strength });
        }
        i++;
      });
    }
    return e;
  };
  mk('Mid-semester exam', 'mid', mon, 4, [3, 5], 'named', 'semesters');
  mk('GTU theory exam', 'gtu', addDays(mon, 14), 5, [3, 5, 7], 'draw', 'suspended');

  const T = d.people.filter((x) => x.staff_type === 'teaching');
  const away = (i: number, category: any, kind: string, from: number, to: number, status: any, reason: string, ref: string | null = null) =>
    d.absences.push({ id: uid(), person_id: T[i].id, category, kind, from_date: addDays(mon, from), to_date: addDays(mon, to), from_time: null, to_time: null, reason, ref, status, step: 0, decided_by: status === 'approved' ? 'Exam cell' : null, decided_at: null, decide_note: null });
  away(4, 'leave', 'casual', 0, 1, 'approved', 'Family function');
  away(13, 'leave', 'sick', 0, 6, 'approved', 'Recovering from surgery');
  away(22, 'external', 'observer', 1, 2, 'approved', 'Observer at another centre', 'Zone order 118');
  away(31, 'leave', 'casual', 2, 2, 'requested', 'Personal work');
  away(45, 'external', 'paper', 3, 3, 'requested', 'Called for paper assessment', 'Zone order 122');
  d.relations.push({ id: uid(), person_id: T[7].id, group_id: d.groups[1].id, note: 'Declared by the faculty member' });
  return d;
};
