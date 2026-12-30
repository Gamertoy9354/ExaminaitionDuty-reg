import { useMemo, useState } from 'react';
import type { Data, Id } from '../../../core/types.ts';
import { DAYS } from '../../../core/time.ts';
import { newId, useApp } from './app.tsx';
import { ask, Btn, Chips, Empty, Field, Modal, MultiPick, Num, Pick, Sel, Switch, Tabs, Text } from './ui.tsx';
import { niceDate } from './format.ts';

export type Col = { k: string; label: string; type: 'text' | 'long' | 'number' | 'date' | 'time' | 'yesno' | 'choice' | 'ref' | 'refs' | 'tags' | 'days' | 'staff'; ref?: string; options?: [string, string][]; need?: boolean; show?: boolean; help?: string; start?: any; extra?: boolean; alias?: string[] };
export type Kind = { table: string; one: string; many: string; cols: Col[]; key: string[]; note?: string };

/** Every editable list, described once. Forms, tables, import and export are all drawn from this. */
export const kinds = (d: Data): Record<string, Kind> => {
  const l = d.settings.labels, dep: Col = { k: 'department_id', label: l.department, type: 'ref', ref: 'departments', show: true, alias: ['department', 'dept', 'branch'] };
  const add = (t: string, k: Kind): Kind => ({ ...k, cols: [...k.cols, ...(d.settings.fields[t] ?? []).map((f: any): Col => ({ k: f.key, label: f.label, type: f.type, options: (f.options ?? []).map((o: string) => [o, o]), need: f.need, show: f.show, extra: true }))] });
  const code: Col = { k: 'code', label: 'Code', type: 'text', need: true, show: true, alias: ['id', 'no', 'number', 'short name'] }, name: Col = { k: 'name', label: 'Name', type: 'text', need: true, show: true, alias: ['full name', 'title'] };
  const sem: Col = { k: 'semester', label: 'Semester', type: 'number', show: true, alias: ['sem'] };
  return {
    people: add('people', { table: 'people', one: l.person, many: l.people, key: ['code'], cols: [
      { ...code, alias: ['employee code', 'emp code', 'staff code', 'initials', 'id', 'short name'] }, { ...name, alias: ['faculty name', 'full name', 'faculty', 'employee name'] }, dep, { k: 'designation_id', label: l.designation, type: 'ref', ref: 'designations', show: true, alias: ['post', 'position'] },
      { k: 'staff_type', label: 'Staff type', type: 'staff', start: 'teaching', alias: ['type'] }, { k: 'email', label: 'Email', type: 'text', alias: ['mail', 'email id', 'e-mail'] }, { k: 'phone', label: 'Phone', type: 'text', alias: ['mobile', 'contact', 'mobile no'] },
      { k: 'gender', label: 'Gender', type: 'choice', options: [['F', 'Woman'], ['M', 'Man'], ['X', 'Other']], alias: ['sex'] }, { k: 'joined_on', label: 'Joined on', type: 'date', alias: ['joining date', 'date of joining', 'doj'] }, { k: 'left_on', label: 'Last day', type: 'date' },
      { k: 'subject_ids', label: `${l.subjects} taught`, type: 'refs', ref: 'subjects', help: 'Used to keep people away from their own subject.', alias: ['subjects'] }, { k: 'weekly_off', label: 'Weekly days off', type: 'days', start: [7] }, { k: 'work_start', label: 'Works from', type: 'time' }, { k: 'work_end', label: 'Works until', type: 'time' },
      { k: 'tags', label: 'Tags', type: 'tags', help: 'Any words you like, separated by commas. Your own rules can use them.' }, { k: 'opening_balance', label: 'Opening balance, points', type: 'number', start: 0, help: 'Extra duty done before this system. Above zero means they get less now.' }, { k: 'active', label: 'Active', type: 'yesno', start: true },
    ] }),
    rooms: add('rooms', { table: 'rooms', one: l.room, many: l.rooms, key: ['code'], note: 'Rooms are used in this order when blocks are worked out.', cols: [{ ...code, alias: ['room', 'room no', 'block', 'block no'] }, { k: 'building', label: 'Building', type: 'text', show: true }, { k: 'floor', label: 'Floor', type: 'text', show: true }, { k: 'capacity', label: 'Seats', type: 'number', need: true, show: true, start: 30, alias: ['capacity', 'students', 'strength'] }, { k: 'sort', label: 'Order', type: 'number', start: 0, show: true }, { k: 'active', label: 'Can be used', type: 'yesno', start: true, show: true }] }),
    subjects: add('subjects', { table: 'subjects', one: l.subject, many: l.subjects, key: ['code'], cols: [{ ...code, alias: ['subject code', 'sub code'] }, { ...name, alias: ['subject name', 'subject'] }, dep, sem] }),
    groups: add('groups', { table: 'groups', one: l.group, many: l.groups, key: ['name'], cols: [{ ...name, alias: ['class', 'division', 'group'] }, dep, sem, { k: 'strength', label: 'Students', type: 'number', need: true, show: true, start: 60, alias: ['strength', 'count', 'no of students'] }] }),
    departments: add('departments', { table: 'departments', one: l.department, many: l.departments, key: ['code'], cols: [code, name] }),
    designations: add('designations', { table: 'designations', one: l.designation, many: l.designation + 's', key: ['name'], note: 'Share sets how much duty each designation gets. 1 is a full share, 0.5 is half, 0 is none.', cols: [name, { k: 'share', label: 'Duty share', type: 'number', need: true, show: true, start: 1 }, { k: 'rank', label: 'Seniority rank', type: 'number', need: true, show: true, start: 1, help: 'A higher number is more senior.' }] }),
    holidays: { table: 'holidays', one: 'Holiday', many: 'Holidays', key: ['name', 'from_date'], cols: [{ ...name, alias: ['holiday', 'reason'] }, { k: 'from_date', label: 'From', type: 'date', need: true, show: true, alias: ['date', 'start'] }, { k: 'to_date', label: 'To', type: 'date', show: true, alias: ['end'] }, { k: 'kind', label: 'Kind', type: 'choice', options: [['holiday', 'Holiday'], ['vacation', 'Vacation']], start: 'holiday', show: true }] },
    relations: { table: 'relations', one: 'Declared relative', many: 'Declared relatives', key: ['person_id', 'group_id'], note: 'If someone has a relative sitting an exam, note the class here and they will not supervise it.', cols: [{ k: 'person_id', label: l.person, type: 'ref', ref: 'people', need: true, show: true, alias: ['name', 'faculty'] }, { k: 'group_id', label: l.group, type: 'ref', ref: 'groups', need: true, show: true }, { k: 'note', label: 'Note', type: 'text', show: true }] },
    timetable: { table: 'timetable', one: 'Class period', many: 'Timetable', key: ['person_id', 'day', 'start_time'], cols: [{ k: 'person_id', label: l.person, type: 'ref', ref: 'people', need: true, show: true, alias: ['faculty', 'teacher', 'faculty code', 'name', 'code'] }, { k: 'day', label: 'Day', type: 'choice', options: DAYS.map((x, i) => [String(i + 1), x]), need: true, show: true }, { k: 'start_time', label: 'Starts', type: 'time', need: true, show: true, alias: ['from', 'start', 'start time'] }, { k: 'end_time', label: 'Ends', type: 'time', need: true, show: true, alias: ['to', 'end', 'end time'] }, { k: 'subject_id', label: l.subject, type: 'ref', ref: 'subjects', show: true }, { k: 'group_id', label: l.group, type: 'ref', ref: 'groups', show: true, alias: ['class', 'division'] }, { k: 'room', label: l.room, type: 'text', show: true }, { k: 'valid_from', label: 'Used from', type: 'date' }, { k: 'valid_to', label: 'Used until', type: 'date' }] },
  };
};
export const refName = (d: Data, table: string, id: Id | null | undefined): string => { const x = id && (d as any)[table]?.find((r: any) => r.id === id); return x ? x.name : ''; };
export const refOptions = (d: Data, table: string) => ((d as any)[table] as any[]).map((x) => ({ id: x.id, label: x.name, sub: x.code ?? '' })).sort((a, b) => a.label.localeCompare(b.label));
export const get = (r: any, c: Col): any => (c.extra ? r.extra?.[c.k] : r[c.k]);
const put = (r: any, c: Col, v: any): any => (c.extra ? { ...r, extra: { ...r.extra, [c.k]: v } } : { ...r, [c.k]: v });
export const show = (d: Data, r: any, c: Col): string => {
  const v = get(r, c);
  if (v === null || v === undefined || v === '') return '';
  switch (c.type) { case 'ref': return refName(d, c.ref!, v); case 'refs': return (v as Id[]).map((i) => refName(d, c.ref!, i)).filter(Boolean).join(', '); case 'tags': return v.join(', '); case 'days': return v.map((n: number) => DAYS[n - 1]?.slice(0, 3)).join(', '); case 'yesno': return v ? 'Yes' : 'No'; case 'choice': return c.options!.find((o) => o[0] === String(v))?.[1] ?? String(v); case 'date': return niceDate(v); default: return String(v); }
};
export const blank = (k: Kind): any => k.cols.reduce((r, c) => put(r, c, c.start ?? (['refs', 'tags'].includes(c.type) ? [] : c.type === 'yesno' ? false : null)), { id: newId(), ...(k.cols.some((c) => c.extra) || !['holidays', 'relations', 'timetable'].includes(k.table) ? { extra: {} } : {}) });

export const Input = ({ c, value, set }: { c: Col; value: any; set: (v: any) => void }) => {
  const { data } = useApp();
  switch (c.type) {
    case 'number': return <Num value={value} set={set} step="any" />;
    case 'date': return <input type="date" value={value ?? ''} onChange={(e) => set(e.target.value || null)} />;
    case 'time': return <input type="time" value={value ?? ''} onChange={(e) => set(e.target.value || null)} />;
    case 'yesno': return <Switch on={!!value} set={set} label={value ? 'Yes' : 'No'} />;
    case 'choice': return <Sel value={value === null || value === undefined ? '' : String(value)} set={(v) => set(c.k === 'day' ? +v : v || null)} options={c.options!} empty="Choose" />;
    case 'staff': return <Sel value={value} set={set} options={data.settings.general.staff_types.map((x: string) => [x, x])} />;
    case 'ref': return <Pick value={value} set={set} options={refOptions(data, c.ref!)} placeholder="Choose" clear={!c.need} />;
    case 'refs': return <MultiPick value={value ?? []} set={set} options={refOptions(data, c.ref!)} />;
    case 'days': return <Chips value={value ?? []} set={(v) => set([...v].sort())} options={DAYS.map((x, i) => [i + 1, x.slice(0, 3)])} />;
    case 'tags': return <Text value={(value ?? []).join(', ')} set={(v) => set(v.split(',').map((x) => x.trimStart()).filter((x, i, a) => x || i === a.length - 1))} />;
    case 'long': return <textarea value={value ?? ''} onChange={(e) => set(e.target.value)} />;
    default: return <Text value={value} set={set} type={c.k === 'email' ? 'email' : 'text'} />;
  }
};
const clean = (k: Kind, r: any): any => {
  let o = { ...r };
  for (const c of k.cols) { let v = get(o, c); if (typeof v === 'string') v = v.trim(); if (c.type === 'tags') v = (v ?? []).map((x: string) => x.trim()).filter(Boolean); o = put(o, c, v === '' ? null : v ?? (c.start !== undefined && c.type !== 'yesno' ? c.start : v ?? null)); }
  if (k.table === 'holidays') o.to_date ||= o.from_date;
  return o;
};
export const problem = (d: Data, k: Kind, r: any): string | null => {
  for (const c of k.cols) { const v = get(r, c); if (c.need && (v === null || v === undefined || v === '')) return `${c.label} is missing`; }
  if (k.table === 'timetable' && r.end_time <= r.start_time) return 'It ends before it starts';
  if (k.table === 'holidays' && r.to_date && r.to_date < r.from_date) return 'It ends before it starts';
  if (k.table === 'people' && (d.people as any[]).some((x) => x.id !== r.id && x.code.toLowerCase() === String(r.code).toLowerCase())) return `The code ${r.code} is already used`;
  return null;
};
export const Editor = ({ kind, row, onClose, children }: { kind: Kind; row: any; onClose: () => void; children?: React.ReactNode }) => {
  const { data, save, remove, can } = useApp(), [r, setR] = useState(row), [err, setErr] = useState<string | null>(null), [busy, setBusy] = useState(false), ro = !can('records.edit');
  const old = (data as any)[kind.table].some((x: any) => x.id === row.id);
  const go = async () => { const v = clean(kind, r), p = problem(data, kind, v); setErr(p); if (p) return; setBusy(true); if (await save(kind.table, [v], 'Saved')) onClose(); setBusy(false); };
  return (
    <Modal title={old ? row.name || kind.one : `New ${kind.one.toLowerCase()}`} onClose={onClose} foot={!ro && <>
      {old && <Btn kind="danger" icon="trash" onClick={async () => { if (await ask({ title: `Delete ${row.name || 'this ' + kind.one.toLowerCase()}?`, text: kind.table === 'people' ? 'Their timetable, leave and requests are deleted too, and their duties become empty. To keep the past, switch off “Active” instead.' : 'You can restore it from the History page.', yes: 'Delete', danger: true })) { if (await remove(kind.table, [row.id], 'Deleted')) onClose(); } }}>Delete</Btn>}<span className="grow" />
      {err && <span className="err">{err}</span>}<Btn onClick={onClose}>Cancel</Btn><Btn kind="main" busy={busy} onClick={go}>Save</Btn></>}>
      <fieldset disabled={ro} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }} className="cols">{kind.cols.map((c) => <div key={c.k} className={['refs', 'days', 'long', 'tags'].includes(c.type) ? 'field wide' : 'field'}><span className="lab">{c.label}{c.need && ' *'}</span><Input c={c} value={get(r, c)} set={(v) => setR((q: any) => put(q, c, v))} />{c.help && <span className="help">{c.help}</span>}</div>)}</fieldset>
      {children}
    </Modal>
  );
};

export const Grid = ({ kind, tools, onOpen }: { kind: Kind; tools?: React.ReactNode; onOpen?: (r: any) => void }) => {
  const { data, can, remove, save } = useApp(), rows: any[] = (data as any)[kind.table], [q, setQ] = useState(''), [dep, setDep] = useState(''), [edit, setEdit] = useState<any>(null), [imp, setImp] = useState(false), [sort, setSort] = useState<[string, number]>([kind.cols[0].k, 1]), [sel, setSel] = useState<Set<Id>>(new Set()), [bulk, setBulk] = useState(false);
  const cols = kind.cols.filter((c) => c.show), hasDep = kind.cols.some((c) => c.k === 'department_id'), w = can('records.edit');
  const list = useMemo(() => { const f = q.toLowerCase().split(/\s+/).filter(Boolean), c = kind.cols.find((x) => x.k === sort[0])!; return rows.filter((r) => (!dep || r.department_id === dep) && f.every((x) => kind.cols.map((k) => show(data, r, k)).join(' ').toLowerCase().includes(x))).sort((a, b) => sort[1] * (c?.type === 'number' ? (get(a, c) ?? 0) - (get(b, c) ?? 0) : show(data, a, c).localeCompare(show(data, b, c), 'en', { numeric: true }))); }, [rows, q, dep, sort, data, kind]);
  const out = async () => (await import('./excel.ts')).writeSheet(kind.many, kind.cols.map((c) => c.label), list.map((r) => kind.cols.map((c) => (c.type === 'number' ? get(r, c) : c.type === 'date' ? get(r, c) : show(data, r, c)))));
  return (
    <div className="stack">
      <div className="row"><input type="search" style={{ width: 230 }} placeholder={`Find in ${kind.many.toLowerCase()}`} value={q} onChange={(e) => setQ(e.target.value)} />{hasDep && <Sel style={{ width: 'auto' }} aria-label="Department" value={dep} set={setDep} empty={`All ${data.settings.labels.departments.toLowerCase()}`} options={data.departments.map((x) => [x.id, x.name])} />}<span className="muted">{list.length} of {rows.length}</span><span className="grow" />
        {!!sel.size && w && <><Btn icon="edit" onClick={() => setBulk(true)}>Change {sel.size}</Btn><Btn kind="danger" icon="trash" onClick={async () => { if (await ask({ title: `Delete ${sel.size} ${kind.many.toLowerCase()}?`, text: 'Everything linked only to them is deleted too. Single records can be restored from the History page.', yes: 'Delete', danger: true }) && await remove(kind.table, [...sel], 'Deleted')) setSel(new Set()); }}>Delete</Btn></>}
        {tools}{w && <Btn icon="upload" onClick={() => setImp(true)}>Import from Excel</Btn>}<Btn icon="download" onClick={out}>Excel</Btn>{w && <Btn kind="main" icon="plus" onClick={() => setEdit(blank(kind))}>Add {kind.one.toLowerCase()}</Btn>}</div>
      {kind.note && <p className="muted">{kind.note}</p>}
      <div className="panel flush"><div className="scroll" style={{ maxHeight: '68vh' }}><table>
        <thead><tr>{w && <th style={{ width: 34 }}><input type="checkbox" aria-label="Select all" checked={!!list.length && list.every((r) => sel.has(r.id))} onChange={(e) => setSel(e.target.checked ? new Set(list.map((r) => r.id)) : new Set())} /></th>}{cols.map((c) => <th key={c.k} className={c.type === 'number' ? 'r' : ''}><button onClick={() => setSort([c.k, sort[0] === c.k ? -sort[1] : 1])}>{c.label}{sort[0] === c.k ? (sort[1] > 0 ? ' ↑' : ' ↓') : ''}</button></th>)}</tr></thead>
        <tbody>{list.slice(0, 600).map((r) => <tr key={r.id} className="click" onClick={() => (onOpen ?? setEdit)(r)}>{w && <td onClick={(e) => e.stopPropagation()}><input type="checkbox" aria-label="Select" checked={sel.has(r.id)} onChange={(e) => { const s = new Set(sel); if (e.target.checked) s.add(r.id); else s.delete(r.id); setSel(s); }} /></td>}{cols.map((c, i) => <td key={c.k} className={c.type === 'number' ? 'r' : ''}>{i === 0 || c.k === 'name' ? <b>{show(data, r, c)}</b> : show(data, r, c)}</td>)}</tr>)}</tbody></table>
        {!list.length && <Empty icon="library" title={rows.length ? 'Nothing matches' : `No ${kind.many.toLowerCase()} yet`}>{!rows.length && 'Add them one by one, or import an Excel file with all of them.'}</Empty>}</div></div>
      {edit && <Editor kind={kind} row={edit} onClose={() => setEdit(null)} />}{imp && <Import kind={kind} onClose={() => setImp(false)} />}
      {bulk && <Bulk kind={kind} n={sel.size} onClose={() => setBulk(false)} go={async (c, v) => { if (await save(kind.table, rows.filter((r) => sel.has(r.id)).map((r) => put(r, c, v)), `${sel.size} changed`)) { setBulk(false); setSel(new Set()); } }} />}
    </div>
  );
};
const Bulk = ({ kind, n, onClose, go }: { kind: Kind; n: number; onClose: () => void; go: (c: Col, v: any) => void }) => {
  const cols = kind.cols.filter((c) => !['code', 'name'].includes(c.k)), [k, setK] = useState(cols[0].k), c = cols.find((x) => x.k === k)!, [v, setV] = useState<any>(c.start ?? null);
  return <Modal title={`Change ${n} at once`} size="small" onClose={onClose} foot={<Btn kind="main" onClick={() => go(c, v)}>Save</Btn>}><Field label="What to change"><Sel value={k} set={(x) => { setK(x); setV(cols.find((q) => q.k === x)!.start ?? null); }} options={cols.map((x) => [x.k, x.label])} /></Field><div className="field"><span className="lab">New value</span><Input c={c} value={v} set={setV} /></div></Modal>;
};

/* ---------- import ---------- */
const norm = (s: any): string => String(s ?? '').toLowerCase().replace(/[^a-z0-9\u0A80-\u0AFF]+/g, ' ').trim();
const asDate = (v: any): string | null => {
  if (v instanceof Date) return new Date(v.getTime() + 43200000).toISOString().slice(0, 10);
  const s = String(v ?? '').trim(); let m;
  const real = (x: string) => { const t = new Date(x + 'T00:00:00Z'); return !isNaN(+t) && t.toISOString().slice(0, 10) === x ? x : null; }; // 31 February is not a date
  if ((m = s.match(/^(\d{4})-(\d\d?)-(\d\d?)/))) return real(`${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`);
  if ((m = s.match(/^(\d\d?)[/.-](\d\d?)[/.-](\d{4}|\d\d)$/))) return real(`${m[3].length === 2 ? '20' + m[3] : m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`);
  return null;
};
export const asTime = (v: any): string | null => {
  if (v instanceof Date) return `${String(v.getUTCHours()).padStart(2, '0')}:${String(v.getUTCMinutes()).padStart(2, '0')}`;
  if (typeof v === 'number' && v < 1) { const t = Math.round(v * 1440); return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`; }
  const m = String(v ?? '').trim().match(/^(\d\d?)(?:[:.](\d\d))?(?::\d\d)?\s*(am|pm|a\.m\.|p\.m\.)?$/i);
  if (!m) return null;
  let h = +m[1]; if (/^p/i.test(m[3] ?? '') && h < 12) h += 12; if (/^a/i.test(m[3] ?? '') && h === 12) h = 0;
  return h > 23 ? null : `${String(h).padStart(2, '0')}:${m[2] ?? '00'}`;
};
export const convert = (d: Data, c: Col, v: any): { v?: any; bad?: string } => {
  if (v === null || v === undefined || String(v).trim() === '') return { v: undefined };
  const s = String(v).trim(), find = (t: string, x: string) => { const n = norm(x), l = (d as any)[t] as any[]; return l.find((r) => norm(r.code) === n && n) ?? l.find((r) => norm(r.name) === n) ?? (t === 'people' ? l.find((r) => norm(r.name).includes(n) && n.length > 4) : null); };
  switch (c.type) {
    case 'number': { const n = +s.replace(/,/g, ''); return Number.isFinite(n) ? { v: n } : { bad: `“${s}” is not a number` }; }
    case 'date': { const x = asDate(v); return x ? { v: x } : { bad: `“${s}” is not a date` }; }
    case 'time': { const x = asTime(v); return x ? { v: x } : { bad: `“${s}” is not a time` }; }
    case 'yesno': return { v: /^(y|yes|true|1|active)$/i.test(s) };
    case 'choice': { const o = c.options!.find((x) => norm(x[1]) === norm(s) || norm(x[0]) === norm(s) || (c.k === 'gender' && ((x[0] === 'F' && /^(f|female|w)/i.test(s)) || (x[0] === 'M' && /^m/i.test(s)))) || (c.k === 'day' && norm(x[1]).slice(0, 3) === norm(s).slice(0, 3))); return o ? { v: c.k === 'day' ? +o[0] : o[0] } : { bad: `“${s}” is not one of the choices` }; }
    case 'ref': { const r = find(c.ref!, s); return r ? { v: r.id } : { bad: `${c.label} “${s}” is not in the list yet` }; }
    case 'refs': { const l = s.split(/[,;/]/).map((x) => x.trim()).filter(Boolean), g = l.map((x) => find(c.ref!, x)); const miss = l.filter((_, i) => !g[i]); return miss.length ? { bad: `“${miss.join(', ')}” not in the list yet` } : { v: g.map((x: any) => x.id) }; }
    case 'tags': return { v: s.split(',').map((x) => x.trim()).filter(Boolean) };
    case 'days': { const l = s.split(/[,;/ ]+/).map((x) => DAYS.findIndex((y) => y.slice(0, 3).toLowerCase() === x.slice(0, 3).toLowerCase()) + 1).filter(Boolean); return { v: l }; }
    default: return { v: s };
  }
};
export const Import = ({ kind, onClose }: { kind: Kind; onClose: () => void }) => {
  const { data, save } = useApp(), [rows, setRows] = useState<any[][] | null>(null), [map, setMap] = useState<Record<string, number>>({}), [err, setErr] = useState(''), [make, setMake] = useState(true), [tab, setTab] = useState<'good' | 'bad'>('good'), [busy, setBusy] = useState(false);
  const load = async (f?: File) => {
    if (!f) return; setErr('');
    try {
      const all = (await (await import('./excel.ts')).readSheet(f)).filter((r) => r.some((x) => x !== null && String(x).trim() !== ''));
      if (all.length < 2) throw new Error('The file needs a heading row and at least one row under it.');
      if (all.length > 5001) throw new Error('Please import at most 5,000 rows at a time.');
      const head = all[0].map(norm), m: Record<string, number> = {}, used = new Set<number>();
      for (const c of kind.cols) { const names = [c.label, c.k, ...(c.alias ?? [])].map(norm); let i = head.findIndex((h, n) => !used.has(n) && h && names.includes(h)); if (i < 0) i = head.findIndex((h, n) => !used.has(n) && h.length > 3 && names.some((x) => x.length > 3 && (h.includes(x) || x.includes(h)))); if (i >= 0) { m[c.k] = i; used.add(i); } }
      setMap(m); setRows(all);
    } catch (e: any) { setErr(e.message ?? 'This file could not be read. Save it as .xlsx or .csv and try again.'); }
  };
  // Departments and designations that do not exist yet can be created along the way.
  const plan = useMemo(() => {
    if (!rows) return null;
    const d: any = { ...data, departments: [...data.departments], designations: [...data.designations] }, extra: Record<string, any[]> = { departments: [], designations: [] };
    if (make) for (const c of kind.cols) if (c.type === 'ref' && extra[c.ref!] && map[c.k] !== undefined) for (const r of rows.slice(1)) { const s = String(r[map[c.k]] ?? '').trim(); if (s && convert(d, c, s).bad) { const x = c.ref === 'departments' ? { id: newId(), code: s.length <= 6 ? s.toUpperCase() : s.split(/\s+/).filter((w) => !/^(of|and|&)$/i.test(w)).map((w) => w[0]).join('').toUpperCase(), name: s, extra: {} } : { id: newId(), name: s, share: 1, rank: 1, extra: {} }; if ('code' in x) { const b = x.code!; let n = 2; while (d.departments.some((q: any) => q.code.toLowerCase() === x.code!.toLowerCase())) x.code = b + n++; } d[c.ref!].push(x); extra[c.ref!].push(x); } }
    const have = (data as any)[kind.table] as any[], keyOf = (r: any) => kind.key.map((k) => norm(r[k])).join('|'), byKey = new Map(have.map((r) => [keyOf(r), r])), seen = new Set<string>(), good: { r: any; old: boolean }[] = [], bad: { n: number; why: string }[] = [];
    rows.slice(1).forEach((line, i) => {
      let r: any = {}; const why: string[] = [];
      for (const c of kind.cols) { if (map[c.k] === undefined) continue; const x = convert(d, c, line[map[c.k]]); if (x.bad) why.push(x.bad); else if (x.v !== undefined) r = put(r, c, x.v); }
      if (!r.code && kind.table === 'people' && r.name) r.code = r.name;
      const k = keyOf(r), old = byKey.get(k), full = clean(kind, old ? { ...old, ...r, extra: { ...old.extra, ...r.extra } } : { ...blank(kind), ...r, ...(r.extra || blank(kind).extra ? { extra: { ...blank(kind).extra, ...r.extra } } : {}) });
      const p = kind.cols.find((c) => c.need && [null, undefined, ''].includes(get(full, c))); if (p) why.push(`${p.label} is missing`);
      if (kind.table === 'timetable' && full.start_time && full.end_time <= full.start_time) why.push('It ends before it starts');
      if (seen.has(k)) why.push('Repeated in this file');
      if (why.length) bad.push({ n: i + 2, why: [...new Set(why)].join('. ') }); else { seen.add(k); good.push({ r: full, old: !!old }); }
    });
    return { good, bad, extra };
  }, [rows, map, make, data, kind]);
  const go = async () => { setBusy(true); for (const t of ['departments', 'designations']) if (plan!.extra[t].length && !(await save(t, plan!.extra[t]))) return setBusy(false); if (await save(kind.table, plan!.good.map((g) => g.r), `${plan!.good.length} ${kind.many.toLowerCase()} imported`)) onClose(); setBusy(false); };
  const template = async () => (await import('./excel.ts')).writeSheet(`${kind.many} template`, kind.cols.map((c) => c.label), []);
  return (
    <Modal title={`Import ${kind.many.toLowerCase()}`} size="wide" onClose={onClose} foot={plan && <><Btn onClick={() => setRows(null)}>Choose another file</Btn><Btn kind="main" busy={busy} disabled={!plan.good.length} onClick={go}>Import {plan.good.length} rows</Btn></>}>
      {!rows ? <><p>Use an Excel (.xlsx) or CSV file with headings in the first row. The column names do not have to match, you can pair them in the next step. Rows that already exist are updated, not repeated.</p><input type="file" accept=".xlsx,.csv" onChange={(e) => load(e.target.files?.[0])} />{err && <p className="err">{err}</p>}<div><Btn small icon="download" onClick={template}>Download an empty template</Btn></div></> : <>
        <h3>Which column holds what</h3>
        <div className="cols">{kind.cols.map((c) => <Field key={c.k} label={c.label + (c.need ? ' *' : '')}><Sel value={map[c.k] ?? ''} set={(v) => { const m = { ...map }; if (v === '') delete m[c.k]; else m[c.k] = +v; setMap(m); }} empty="Not in the file" options={rows[0].map((h, i) => [String(i), String(h ?? `Column ${i + 1}`)])} /></Field>)}</div>
        {kind.cols.some((c) => ['departments', 'designations'].includes(c.ref ?? '')) && <Switch on={make} set={setMake} label="Create departments and designations that do not exist yet" />}
        {!!(plan!.extra.departments.length + plan!.extra.designations.length) && <p className="callout">New: {[...plan!.extra.departments, ...plan!.extra.designations].map((x) => x.name).join(', ')}</p>}
        <Tabs value={tab} set={setTab} options={[['good', `Ready (${plan!.good.length}, ${plan!.good.filter((g) => g.old).length} updates)`], ['bad', `Skipped (${plan!.bad.length})`]]} />
        {tab === 'good' ? <div className="scroll" style={{ maxHeight: 300, minHeight: 160 }}><table><thead><tr>{kind.cols.filter((c) => c.show).map((c) => <th key={c.k}>{c.label}</th>)}</tr></thead><tbody>{plan!.good.slice(0, 50).map(({ r }) => <tr key={r.id}>{kind.cols.filter((c) => c.show).map((c) => <td key={c.k}>{show({ ...data, departments: [...data.departments, ...plan!.extra.departments], designations: [...data.designations, ...plan!.extra.designations] }, r, c)}</td>)}</tr>)}</tbody></table></div>
          : <ul className="list">{plan!.bad.slice(0, 200).map((b) => <li key={b.n}><b>Row {b.n}</b> {b.why}</li>)}{!plan!.bad.length && <li className="muted">Nothing was skipped.</li>}</ul>}
      </>}
    </Modal>
  );
};
