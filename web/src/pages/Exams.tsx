import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import type { Exam, Paper, Session } from '../../../core/types.ts';
import { addDays, DAYS, dow, mins } from '../../../core/time.ts';
import { newId, useApp } from '../lib/app.tsx';
import { convert, get, Input, type Col } from '../lib/records.tsx';
import { ask, Badge, Btn, Chips, Empty, Field, Icon, Modal, Num, Page, Pick, Sel, Switch, Tabs } from '../lib/ui.tsx';
import { byTime, EXAM, niceDate, sessionName, span } from '../lib/format.ts';

export default function Exams() {
  const { data, can, L, en, now } = useApp(), [q, setQ] = useSearchParams(), [make, setMake] = useState(false), cur = data.exams.find((e) => e.id === q.get('exam'));
  if (cur) return <Setup key={cur.id} e={cur} back={() => setQ({})} />;
  const l = [...data.exams].sort((a, b) => b.start_date.localeCompare(a.start_date));
  return (
    <Page title={L('exams')} tools={can('exams.edit') && <Btn kind="main" icon="plus" onClick={() => setMake(true)}>New exam</Btn>}>
      <div className="panel flush"><div className="scroll"><table><thead><tr><th>Exam</th><th>Dates</th><th className="r">Sessions</th><th className="r">Places filled</th><th>Status</th></tr></thead><tbody>
        {l.map((e) => { const x = en.byExam.get(e.id) ?? []; return <tr key={e.id} className="click" onClick={() => setQ({ exam: e.id })}><td><b>{e.name}</b><br /><small>{data.settings.exam_kinds.find((k: any) => k.key === e.kind)?.name}</small></td><td>{niceDate(e.start_date)} to {niceDate(e.end_date)}{e.start_date <= now.date && e.end_date >= now.date && <> <Badge tone="hi">Running</Badge></>}</td><td className="r">{data.sessions.filter((s) => s.exam_id === e.id).length}</td><td className="r">{x.filter((d) => d.person_id).length} of {x.length}</td><td><Badge tone={EXAM[e.status].tone}>{EXAM[e.status].label}</Badge></td></tr>; })}
      </tbody></table></div>{!l.length && <Empty icon="clipboard-list" title="No exams yet">Create one, add its papers, and the system works out rooms and duties.</Empty>}</div>
      {make && <NewExam onClose={() => setMake(false)} done={(id) => { setMake(false); setQ({ exam: id }); }} />}
    </Page>
  );
}

const Details = ({ f, set }: { f: any; set: (v: any) => void }) => {
  const { data } = useApp(), sems = [...new Set(data.groups.map((g) => g.semester).filter((x) => x !== null))].sort((a, b) => a! - b!) as number[], extra = data.settings.fields.exams ?? [];
  return <>
    <div className="cols"><Field label="Name"><input value={f.name} onChange={(e) => set({ ...f, name: e.target.value })} placeholder="Winter GTU theory exam" /></Field>
      <Field label="Type"><Sel value={f.kind} set={(k) => { const d = data.settings.exam_kinds.find((x: any) => x.key === k); set({ ...f, kind: k, room_mode: d?.room_mode ?? f.room_mode, class_policy: d?.class_policy ?? f.class_policy }); }} options={data.settings.exam_kinds.map((k: any) => [k.key, k.name])} /></Field>
      <Field label="First day"><input type="date" value={f.start_date} onChange={(e) => set({ ...f, start_date: e.target.value, end_date: f.end_date < e.target.value ? e.target.value : f.end_date })} /></Field><Field label="Last day"><input type="date" min={f.start_date} value={f.end_date} onChange={(e) => set({ ...f, end_date: e.target.value })} /></Field></div>
    <Field label="How do supervisors get their block?"><Sel value={f.room_mode} set={(v) => set({ ...f, room_mode: v })} options={[['named', 'Known in advance'], ['draw', 'Drawn at random just before each session']]} /></Field>
    <Field label="Are regular classes running?"><Sel value={f.class_policy} set={(v) => set({ ...f, class_policy: v })} options={[['running', 'Yes, all classes go on'], ['semesters', 'Only some semesters stop'], ['suspended', 'No, all classes stop']]} /></Field>
    {f.class_policy === 'semesters' && <div className="field"><span className="lab">Semesters that stop</span><Chips value={f.suspended_semesters} set={(v) => set({ ...f, suspended_semesters: v })} options={sems.map((s) => [s, String(s)])} /></div>}
    {extra.map((c: any) => { const col: Col = { k: c.key, label: c.label, type: c.type, options: (c.options ?? []).map((o: string) => [o, o]), extra: true }; return <div key={c.key} className="field"><span className="lab">{c.label}</span><Input c={col} value={get(f, col)} set={(v) => set({ ...f, extra: { ...f.extra, [c.key]: v } })} /></div>; })}
  </>;
};
const NewExam = ({ onClose, done }: { onClose: () => void; done: (id: string) => void }) => {
  const { data, save, now } = useApp(), k = data.settings.exam_kinds[0] ?? {}, [f, setF] = useState<any>({ name: '', kind: k.key ?? 'other', start_date: addDays(now.date, 14), end_date: addDays(now.date, 18), room_mode: k.room_mode ?? 'named', class_policy: k.class_policy ?? 'running', suspended_semesters: [], extra: {} });
  const [times, setTimes] = useState<any[]>(structuredClone(data.settings.general.sessions)), [skip, setSkip] = useState<number[]>([7]), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const hol = (d: string) => data.holidays.find((h) => d >= h.from_date && d <= h.to_date);
  const go = async () => {
    if (!f.name.trim()) return setErr('Give the exam a name.');
    if (!f.start_date || !f.end_date || f.end_date < f.start_date) return setErr('Check the dates.');
    if (times.some((t) => !t.start || !t.end || mins(t.end) <= mins(t.start))) return setErr('Check the session times.');
    const id = newId(), ses: any[] = [];
    for (let d = f.start_date, n = 0; d <= f.end_date && n < 120; d = addDays(d, 1), n++) if (!skip.includes(dow(d)) && !hol(d)) for (const t of times) ses.push({ id: newId(), exam_id: id, date: d, start_time: t.start, end_time: t.end, label: t.label });
    if (!ses.length) return setErr('No exam day is left. Check the dates and the days without exams.');
    setBusy(true); if (await save('exams', [{ id, ...f, name: f.name.trim() }]) && await save('sessions', ses, `Exam created with ${ses.length} sessions`)) done(id); setBusy(false);
  };
  return (
    <Modal title="New exam" onClose={onClose} foot={<>{err && <span className="err grow">{err}</span>}<Btn onClick={onClose}>Cancel</Btn><Btn kind="main" busy={busy} onClick={go}>Create exam</Btn></>}>
      <Details f={f} set={setF} /><h3>Sessions on each day</h3>
      {times.map((t, i) => <div key={i} className="row"><input className="grow" style={{ width: 130 }} aria-label="Name" value={t.label} onChange={(e) => setTimes(times.map((x, n) => (n === i ? { ...x, label: e.target.value } : x)))} /><input type="time" style={{ width: 120 }} aria-label="Starts" value={t.start} onChange={(e) => setTimes(times.map((x, n) => (n === i ? { ...x, start: e.target.value } : x)))} />to<input type="time" style={{ width: 120 }} aria-label="Ends" value={t.end} onChange={(e) => setTimes(times.map((x, n) => (n === i ? { ...x, end: e.target.value } : x)))} /><Btn small icon="trash" kind="quiet" aria-label="Remove" onClick={() => setTimes(times.filter((_, n) => n !== i))} /></div>)}
      <div><Btn small icon="plus" onClick={() => setTimes([...times, { label: `Session ${times.length + 1}`, start: '17:30', end: '19:00' }])}>Add session time</Btn></div>
      <div className="field"><span className="lab">No exams on</span><Chips value={skip} set={setSkip} options={DAYS.map((d, i) => [i + 1, d.slice(0, 3)])} /><span className="help">Dates in the holiday list are skipped as well.</span></div>
    </Modal>
  );
};

const Setup = ({ e, back }: { e: Exam; back: () => void }) => {
  const { data, can, L, act, say, save, en, now } = useApp(), [tab, setTab] = useState<'papers' | 'blocks' | 'details'>('papers'), [f, setF] = useState<any>(e), [short, setShort] = useState<any[]>([]), w = can('exams.edit') && !['closed', 'archived'].includes(e.status);
  const ses = useMemo(() => data.sessions.filter((s) => s.exam_id === e.id).sort(byTime), [data.sessions, e.id]), seats = en.byExam.get(e.id) ?? [], papers = data.papers.filter((p) => ses.some((s) => s.id === p.session_id));
  const build = async (only?: string[]) => {
    const kept = seats.filter((x) => x.person_id && (!only || only.includes(x.session_id))).length;
    if (kept && !await ask({ title: 'Work out blocks again?', text: 'People keep their place when their room and duty still exist. Anyone whose place disappears is taken off' + (e.status === 'published' ? ' and told.' : '.'), yes: 'Work out again' })) return;
    const r = await act('exam.build', { exam_id: e.id, session_ids: only }); if (r) { setShort(r.short); say(`${r.blocks} blocks and ${r.places} places in ${r.sessions} sessions.${r.dropped ? ` ${r.dropped} people were taken off.` : ''}`); }
  };
  return (
    <Page title={<><Btn kind="quiet" icon="left" aria-label="All exams" onClick={back} /> {e.name}</>} sub={<><Badge tone={EXAM[e.status].tone}>{EXAM[e.status].label}</Badge> {niceDate(e.start_date)} to {niceDate(e.end_date)}</>}
      tools={<>{w && <Btn kind={seats.length ? 'plain' : 'main'} icon="checklist" disabled={!papers.length} onClick={() => build()}>{seats.length ? 'Work out blocks again' : `Work out ${L('blocks').toLowerCase()} and places`}</Btn>}{!!seats.length && <Link className="btn main" to={`/board?exam=${e.id}`}><Icon n="kanban" size={17} />Open duty board</Link>}</>}>
      {!!short.length && <div className="callout bad" style={{ marginBottom: 14 }}>Not enough rooms: {short.map((s) => `${niceDate(s.date)} ${s.label} has ${s.students} students without a seat`).join('; ')}. Add rooms, raise the block size, or allow mixed papers in Rules.</div>}
      <Tabs value={tab} set={setTab} options={[['papers', 'Papers'], ['blocks', L('blocks')], ['details', 'Details']]} />
      {tab === 'papers' && <Papers e={e} ses={ses} w={w} />}
      {tab === 'blocks' && <Blocks e={e} ses={ses} w={w} build={build} />}
      {tab === 'details' && <div className="panel stack" style={{ maxWidth: 680 }}><fieldset disabled={!w} className="stack" style={{ border: 0, padding: 0, margin: 0 }}><Details f={f} set={setF} /><Field label="Notes"><textarea value={f.notes ?? ''} onChange={(x) => setF({ ...f, notes: x.target.value })} /></Field></fieldset>
        {w && <div><Btn kind="main" onClick={() => save('exams', [{ id: e.id, name: f.name, kind: f.kind, start_date: f.start_date, end_date: f.end_date, room_mode: f.room_mode, class_policy: f.class_policy, suspended_semesters: f.suspended_semesters, notes: f.notes ?? null, extra: f.extra ?? {} }], 'Saved')}>Save details</Btn></div>}
        <hr style={{ border: 0, borderTop: '1px solid var(--line)', width: '100%' }} />
        <div className="row">{can('publish') && ['published', 'review'].includes(e.status) && <Btn onClick={async () => { if (await ask({ title: 'Take this exam back to draft?', text: 'Faculty will no longer see their duties until you publish again. They are not told about this.', yes: 'Back to draft' })) act('exam.unpublish', { exam_id: e.id }, { done: 'Back to draft' }); }}>Back to draft</Btn>}
          {can('publish') && e.status === 'published' && <Btn disabled={e.end_date > now.date} title={e.end_date > now.date ? 'Possible after the last day' : undefined} onClick={async () => { if (await ask({ title: 'Close this exam?', text: 'Points are fixed and the balance is carried to the next exam. Nothing can be changed until you open it again.', yes: 'Close exam' })) act('exam.close', { exam_id: e.id }, { done: 'Exam closed. The balance is carried forward.' }); }}>Close and carry the balance</Btn>}
          {can('publish') && e.status === 'closed' && <Btn onClick={() => act('exam.reopen', { exam_id: e.id }, { done: 'Exam is open again' })}>Open again</Btn>}
          {can('exams.edit') && e.status !== 'published' && <Btn kind="danger" icon="trash" onClick={async () => { if (await ask({ title: `Delete ${e.name}?`, text: 'All its sessions, papers and duties are deleted. This cannot be undone.', yes: 'Delete exam', danger: true })) { if (await act('exam.delete', { exam_id: e.id }, { done: 'Exam deleted' })) back(); } }}>Delete exam</Btn>}</div></div>}
    </Page>
  );
};

const Papers = ({ e, ses, w }: { e: Exam; ses: Session[]; w: boolean }) => {
  const { data, save, remove } = useApp(), [imp, setImp] = useState(false), [sem, setSem] = useState(false), [add, setAdd] = useState<any>(null);
  return <div className="stack">
    {w && <div className="row"><Btn icon="graduation" onClick={() => setSem(true)}>Add papers for a semester</Btn><Btn icon="upload" onClick={() => setImp(true)}>Import exam timetable</Btn><Btn icon="plus" onClick={() => setAdd({ date: ses.at(-1)?.date ?? e.start_date, start_time: '10:30', end_time: '13:00', label: 'Morning' })}>Add a session</Btn></div>}
    {ses.map((s) => { const l = data.papers.filter((p) => p.session_id === s.id), total = l.reduce((n, p) => n + p.students, 0); return (
      <div key={s.id} className="panel"><div className="row between"><div><h3>{sessionName(s)} {s.status === 'cancelled' && <Badge tone="bad">Cancelled</Badge>}</h3><small>{span(s)}, {total} students</small></div>{w && <div className="row"><Btn small icon="plus" onClick={() => save('papers', [{ id: newId(), session_id: s.id, subject_id: null, group_id: null, students: 0 }])}>Add paper</Btn>{e.status === 'draft' && <Btn small kind="quiet" icon="trash" aria-label="Delete session" onClick={async () => { if (await ask({ title: 'Delete this session?', text: 'Its papers, blocks and duties go too.', yes: 'Delete', danger: true })) remove('sessions', [s.id], 'Session deleted'); }} />}</div>}</div>
        {!!l.length && <div className="scroll" style={{ overflow: 'visible' }}><table className="papers"><tbody>{l.map((p) => <PaperRow key={p.id} p={p} w={w} />)}</tbody></table></div>}{!l.length && <p className="muted">No papers yet.</p>}</div>); })}
    {!ses.length && <div className="panel"><Empty icon="calendar-days" title="No sessions yet">Add a session or import the exam timetable.</Empty></div>}
    {sem && <SemesterPapers e={e} ses={ses} onClose={() => setSem(false)} />}{imp && <ImportPapers e={e} ses={ses} onClose={() => setImp(false)} />}
    {add && <Modal title="Add a session" size="small" onClose={() => setAdd(null)} foot={<Btn kind="main" disabled={!add.date || mins(add.end_time || '0:0') <= mins(add.start_time || '0:0')} onClick={async () => { if (await save('sessions', [{ id: newId(), exam_id: e.id, ...add }], 'Session added')) { if (add.date > e.end_date || add.date < e.start_date) await save('exams', [{ id: e.id, start_date: add.date < e.start_date ? add.date : e.start_date, end_date: add.date > e.end_date ? add.date : e.end_date }]); setAdd(null); } }}>Add</Btn>}><div className="cols"><Field label="Date"><input type="date" value={add.date} onChange={(x) => setAdd({ ...add, date: x.target.value })} /></Field><Field label="Name"><input value={add.label} onChange={(x) => setAdd({ ...add, label: x.target.value })} /></Field><Field label="Starts"><input type="time" value={add.start_time} onChange={(x) => setAdd({ ...add, start_time: x.target.value })} /></Field><Field label="Ends"><input type="time" value={add.end_time} onChange={(x) => setAdd({ ...add, end_time: x.target.value })} /></Field></div></Modal>}
  </div>;
};
const PaperRow = ({ p, w }: { p: Paper; w: boolean }) => {
  const { data, save, remove, en } = useApp(), [n, setN] = useState<number | null>(p.students);
  if (!w) return <tr><td>{en.subject.get(p.subject_id ?? '')?.name}</td><td>{en.grp.get(p.group_id ?? '')?.name}</td><td className="r">{p.students} students</td></tr>;
  return <tr><td style={{ width: '46%' }}><Pick value={p.subject_id} set={(v) => save('papers', [{ id: p.id, subject_id: v }])} options={data.subjects.map((s) => ({ id: s.id, label: s.name, sub: s.code }))} placeholder="Subject" clear /></td><td><Pick value={p.group_id} set={(v) => { const g = en.grp.get(v ?? ''); save('papers', [{ id: p.id, group_id: v, ...(g && !p.students ? { students: g.strength } : {}) }]); if (g && !p.students) setN(g.strength); }} options={data.groups.map((g) => ({ id: g.id, label: g.name, sub: `${g.strength}` }))} placeholder="Class" clear /></td><td style={{ width: 110 }}><Num value={n} set={setN} min={0} aria-label="Students" onBlur={() => n !== p.students && save('papers', [{ id: p.id, students: Math.max(0, Math.round(n ?? 0)) }])} /></td><td style={{ width: 40 }}><Btn small kind="quiet" icon="x" aria-label="Remove paper" onClick={() => remove('papers', [p.id])} /></td></tr>;
};
/** Spread the subjects of a semester over the sessions, one per class at a time. */
const SemesterPapers = ({ e, ses, onClose }: { e: Exam; ses: Session[]; onClose: () => void }) => {
  const { data, save } = useApp(), sems = [...new Set(data.groups.map((g) => g.semester).filter((x) => x !== null))].sort((a, b) => a! - b!) as number[], labels = [...new Set(ses.map((s) => s.label))], [sem, setSem] = useState(sems[0] ?? 1), [lab, setLab] = useState(labels[0] ?? ''), [gap, setGap] = useState(false);
  const slots = ses.filter((s) => s.label === lab && s.status !== 'cancelled').filter((_, i) => !gap || i % 2 === 0), groups = data.groups.filter((g) => g.semester === sem);
  const rows = groups.flatMap((g) => data.subjects.filter((s) => s.semester === sem && (!s.department_id || s.department_id === g.department_id)).slice(0, slots.length).map((s, i) => ({ id: newId(), session_id: slots[i].id, subject_id: s.id, group_id: g.id, students: g.strength })).filter((r) => !data.papers.some((p) => p.session_id === r.session_id && p.group_id === r.group_id)));
  return <Modal title="Add papers for a semester" onClose={onClose} foot={<Btn kind="main" disabled={!rows.length} onClick={async () => { if (await save('papers', rows, `${rows.length} papers added`)) onClose(); }}>Add {rows.length} papers</Btn>}><p>Each class gets one subject a day, in the order of your subject list. You can change any of them afterwards.</p><div className="cols"><Field label="Semester"><Sel value={String(sem)} set={(v) => setSem(+v)} options={sems.map((s) => [String(s), String(s)])} /></Field><Field label="Session"><Sel value={lab} set={setLab} options={labels.map((x) => [x, x])} /></Field></div><Switch on={gap} set={setGap} label="Leave a free day between papers" /><p className="muted">{groups.length} classes, {slots.length} days available in {e.name}.</p></Modal>;
};
const ImportPapers = ({ e, ses, onClose }: { e: Exam; ses: Session[]; onClose: () => void }) => {
  const { data, save } = useApp(), [res, setRes] = useState<any>(null), [err, setErr] = useState(''), [busy, setBusy] = useState(false), cols: Col[] = [{ k: 'date', label: 'Date', type: 'date' }, { k: 'start', label: 'Start time', type: 'time' }, { k: 'end', label: 'End time', type: 'time' }, { k: 'subject_id', label: 'Subject', type: 'ref', ref: 'subjects' }, { k: 'group_id', label: 'Class', type: 'ref', ref: 'groups' }, { k: 'students', label: 'Students', type: 'number' }];
  const load = async (f?: File) => { if (!f) return; try {
    const rows = await (await import('../lib/excel.ts')).readSheet(f), head = rows[0].map((h: any) => String(h ?? '').toLowerCase()), at = [/date/, /start|from|time/, /end|to\b/, /subject|paper/, /class|group|branch|div/, /student|count|strength|no\.? of/].map((r) => head.findIndex((h: string) => r.test(h)));
    if (at[0] < 0 || at[1] < 0) throw new Error('The file needs columns for Date, Start time, End time, Subject, Class and Students.');
    const all = [...ses], fresh: any[] = [], papers: any[] = [], bad: string[] = [];
    rows.slice(1).forEach((r, i) => {
      const v: any = {}, why: string[] = []; cols.forEach((c, n) => { if (at[n] < 0) return; const x = convert(data, c, r[at[n]]); if (x.bad) why.push(x.bad); else v[c.k] = x.v; });
      if (!v.date || !v.start) why.push('Date or time is missing'); if (why.length) return bad.push(`Row ${i + 2}: ${why.join(', ')}`);
      let s: any = all.find((q) => q.date === v.date && q.start_time === v.start);
      if (!s) { const h = +v.start.slice(0, 2); s = { id: newId(), exam_id: e.id, date: v.date, start_time: v.start, end_time: v.end ?? `${String(Math.min(23, h + 2)).padStart(2, '0')}:${v.start.slice(3)}`, label: h < 12 ? 'Morning' : h < 16 ? 'Afternoon' : 'Evening' }; if (s.end_time <= s.start_time) return bad.push(`Row ${i + 2}: it ends before it starts`); all.push(s); fresh.push(s); }
      papers.push({ id: newId(), session_id: s.id, subject_id: v.subject_id ?? null, group_id: v.group_id ?? null, students: Math.max(0, Math.round(v.students ?? data.groups.find((g) => g.id === v.group_id)?.strength ?? 0)) });
    });
    setRes({ fresh, papers, bad });
  } catch (x: any) { setErr(x.message); } };
  const go = async () => { setBusy(true); if (res.fresh.length) { const d = res.fresh.map((s: any) => s.date).sort(); if (!await save('sessions', res.fresh)) return setBusy(false); if (d[0] < e.start_date || d.at(-1) > e.end_date) await save('exams', [{ id: e.id, start_date: d[0] < e.start_date ? d[0] : e.start_date, end_date: d.at(-1) > e.end_date ? d.at(-1) : e.end_date }]); } if (await save('papers', res.papers, `${res.papers.length} papers imported`)) onClose(); setBusy(false); };
  return <Modal title="Import exam timetable" onClose={onClose} foot={res && <Btn kind="main" busy={busy} disabled={!res.papers.length} onClick={go}>Import {res.papers.length} papers</Btn>}>
    <p>One row for each paper, with columns for Date, Start time, End time, Subject (name or code), Class and Students. Subjects and classes must already be in your lists.</p><input type="file" accept=".xlsx,.csv" onChange={(x) => load(x.target.files?.[0])} />{err && <p className="err">{err}</p>}
    <div><Btn small icon="download" onClick={async () => (await import('../lib/excel.ts')).writeSheet('Exam timetable template', cols.map((c) => c.label), [])}>Download an empty template</Btn></div>
    {res && <><p>{res.papers.length} papers, {res.fresh.length} new sessions.</p>{!!res.bad.length && <div className="callout warn">{res.bad.slice(0, 12).map((b: string) => <div key={b}>{b}</div>)}{res.bad.length > 12 && <div>and {res.bad.length - 12} more</div>}</div>}</>}</Modal>;
};
const Blocks = ({ e, ses, w, build }: { e: Exam; ses: Session[]; w: boolean; build: (only?: string[]) => void }) => {
  const { data, en, L, save, remove, act } = useApp(), with_ = ses.filter((s) => data.blocks.some((b) => b.session_id === s.id)), [id, setId] = useState(with_[0]?.id ?? ''), s = ses.find((x) => x.id === id) ?? with_[0], l = data.blocks.filter((b) => b.session_id === s?.id).sort((a, b) => a.label.localeCompare(b.label, 'en', { numeric: true }));
  if (!s) return <div className="panel"><Empty icon="building" title={`No ${L('blocks').toLowerCase()} yet`}>Add papers, then choose “Work out {L('blocks').toLowerCase()} and places”.</Empty></div>;
  const after = () => act('exam.build', { exam_id: e.id, session_ids: [s.id], keep_blocks: true });
  const free = data.rooms.filter((r) => r.active && !l.some((b) => b.room_id === r.id));
  return <div className="stack"><div className="row"><Sel style={{ width: 'auto' }} value={s.id} set={setId} options={ses.map((x) => [x.id, sessionName(x)])} />{w && <Btn small icon="refresh" onClick={() => build([s.id])}>Work out this session again</Btn>}</div>
    <div className="panel flush"><div className="scroll"><table><thead><tr><th>{L('block')}</th><th>{L('room')}</th><th>Papers</th><th className="r">Students</th><th className="r">Extra minutes</th>{w && <th />}</tr></thead><tbody>{l.map((b) => <tr key={b.id}><td><b>{b.label}</b></td><td>{w ? <Sel style={{ width: 130 }} value={b.room_id ?? ''} set={(v) => save('blocks', [{ id: b.id, room_id: v, label: en.room.get(v)?.code ?? b.label }], 'Room changed')} options={[...(b.room_id ? [[b.room_id, en.room.get(b.room_id)?.code ?? b.label] as [string, string]] : []), ...free.map((r) => [r.id, `${r.code} (${r.capacity})`] as [string, string])]} /> : en.room.get(b.room_id ?? '')?.code}</td><td>{b.paper_ids.map((i) => en.subject.get(en.paper.get(i)?.subject_id ?? '')?.name).filter(Boolean).join(', ')}</td><td className="r">{w ? <input type="number" className="short" defaultValue={b.students} min={0} onBlur={(x) => +x.target.value !== b.students && save('blocks', [{ id: b.id, students: Math.max(0, +x.target.value) }])} /> : b.students}</td><td className="r">{w ? <input type="number" className="short" defaultValue={b.extra_minutes} min={0} onBlur={(x) => +x.target.value !== b.extra_minutes && save('blocks', [{ id: b.id, extra_minutes: Math.max(0, +x.target.value) }])} /> : b.extra_minutes}</td>{w && <td><Btn small kind="quiet" icon="trash" aria-label="Remove" onClick={async () => { if (await ask({ title: `Remove ${b.label}?`, text: 'Its supervisor is taken off. The number of relievers is worked out again.', yes: 'Remove', danger: true }) && await remove('blocks', [b.id])) after(); }} /></td>}</tr>)}</tbody></table></div></div>
    {w && !!free.length && <div className="row"><span>Add a {L('block').toLowerCase()} in</span><Sel style={{ width: 170 }} value="" empty="Choose a room" set={async (v) => { const r = en.room.get(v); if (r && await save('blocks', [{ id: newId(), session_id: s.id, room_id: r.id, label: r.code, students: 0, paper_ids: [], extra_minutes: 0 }])) after(); }} options={free.map((r) => [r.id, r.code])} /><span className="muted">For example a separate room for students who get a scribe and extra time.</span></div>}</div>;
};
