import { useMemo, useState } from 'react';
import type { Person } from '../../../core/types.ts';
import { round } from '../../../core/engine.ts';
import { DAYS } from '../../../core/time.ts';
import { useApp } from '../lib/app.tsx';
import { Editor, Grid, kinds } from '../lib/records.tsx';
import { Badge, Btn, Page, Tabs } from '../lib/ui.tsx';
import { byTime, dutyState, niceTime, sessionName } from '../lib/format.ts';
import { LeaveForm, LeaveRow } from './Mine.tsx';

export default function People() {
  const { data, L } = useApp(), [open, setOpen] = useState<Person | null>(null), all = useMemo(() => kinds(data), [data]);
  return <Page title={L('people')} sub="Open someone to see their duties, classes and leave."><Grid kind={all.people} onOpen={setOpen} />{open && <Profile p={data.people.find((x) => x.id === open.id) ?? open} onClose={() => setOpen(null)} />}</Page>;
}
const Profile = ({ p, onClose }: { p: Person; onClose: () => void }) => {
  const { data, en, can, now } = useApp(), all = useMemo(() => kinds(data), [data]), [tab, setTab] = useState<'info' | 'duty' | 'class' | 'leave'>('info'), [ask_, setAsk] = useState(false);
  const duties = [...en.dutiesOf(p.id)].sort((a, b) => byTime(en.session.get(b.session_id)!, en.session.get(a.session_id)!)), classes = [...(en.classes.get(p.id) ?? [])].sort((a, b) => a.day - b.day || a.start_time.localeCompare(b.start_time)), leave = data.absences.filter((a) => a.person_id === p.id).sort((a, b) => b.from_date.localeCompare(a.from_date));
  const load = data.exams.filter((e) => e.end_date >= now.date && en.byExam.has(e.id)).map((e) => ({ e, n: en.load(p.id, e.id), t: en.targets(e.id).get(p.id) ?? 0 }));
  if (tab === 'info') return <Editor key={p.id} kind={all.people} row={p} onClose={onClose}><hr style={{ border: 0, borderTop: '1px solid var(--line)', width: '100%' }} /><div className="row">{load.map(({ e, n, t }) => <Badge key={e.id} tone="info">{e.name}: {round(n)} of {round(t)} points</Badge>)}</div><div className="row"><Btn small onClick={() => setTab('duty')}>Duties ({duties.length})</Btn><Btn small onClick={() => setTab('class')}>Classes ({classes.length})</Btn><Btn small onClick={() => setTab('leave')}>Leave ({leave.length})</Btn></div></Editor>;
  return (
    <Side title={p.name} onClose={onClose}><Tabs value={tab} set={setTab} options={[['info', 'Details'], ['duty', 'Duties'], ['class', 'Classes'], ['leave', 'Leave']]} />
      {tab === 'duty' && <ul className="list">{duties.map((x) => { const s = en.session.get(x.session_id)!, st = dutyState(x); return <li key={x.id} className="row"><div className="t"><b>{sessionName(s)}</b><small>{en.dutyName(x.duty_key)}, {en.place(x)}, {en.exam.get(x.exam_id)?.name}</small></div><Badge tone={st.tone}>{st.label}</Badge></li>; })}{!duties.length && <li className="muted">No duties.</li>}</ul>}
      {tab === 'class' && <ul className="list">{classes.map((c) => <li key={c.id}><b>{DAYS[c.day - 1]}, {niceTime(c.start_time)}</b> {en.subject.get(c.subject_id ?? '')?.name}, {en.grp.get(c.group_id ?? '')?.name}</li>)}{!classes.length && <li className="muted">No classes in the timetable.</li>}</ul>}
      {tab === 'leave' && <>{can('leave.decide') && <div><Btn icon="plus" onClick={() => setAsk(true)}>Add leave or outside duty</Btn></div>}<ul className="list">{leave.map((a) => <LeaveRow key={a.id} a={a} />)}{!leave.length && <li className="muted">Nothing recorded.</li>}</ul></>}
      {ask_ && <LeaveForm person={p.id} onClose={() => setAsk(false)} />}
    </Side>
  );
};
import { Modal } from '../lib/ui.tsx';
const Side = ({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) => <Modal title={title} onClose={onClose}>{children}</Modal>;
