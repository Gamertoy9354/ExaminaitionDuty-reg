import { useState } from 'react';
import { useApp } from '../lib/app.tsx';
import { refOptions } from '../lib/records.tsx';
import { ask, Btn, Field, MultiPick, Page, Seg, Sel } from '../lib/ui.tsx';

export default function Messages() {
  const { data, act, say, L } = useApp(), [to, setTo] = useState<'all' | 'dep' | 'some'>('all'), [dep, setDep] = useState(data.departments[0]?.id ?? ''), [ids, setIds] = useState<string[]>([]), [t, setT] = useState(''), [b, setB] = useState('');
  const n = to === 'some' ? ids.length : data.people.filter((p) => p.active && (to === 'all' || p.department_id === dep)).length;
  const go = async () => { if (!await ask({ title: `Send to ${n} ${n === 1 ? 'person' : 'people'}?`, text: <><b>{t}</b><p>{b}</p></>, yes: 'Send' })) return; const r = await act('message.send', { title: t, body: b, person_ids: to === 'some' ? ids : undefined, department_id: to === 'dep' ? dep : undefined }); if (r) { say(`Sent to ${r.sent} people`); setT(''); setB(''); } };
  return <Page title="Messages" sub="Goes to the app and to phones with notifications switched on."><div className="panel stack" style={{ maxWidth: 640 }}><div className="field"><span className="lab">To</span><Seg value={to} set={setTo} options={[['all', 'Everyone'], ['dep', `One ${L('department').toLowerCase()}`], ['some', 'Chosen people']]} /></div>{to === 'dep' && <Sel aria-label="Department" value={dep} set={setDep} options={data.departments.map((d) => [d.id, d.name])} />}{to === 'some' && <MultiPick value={ids} set={setIds} options={refOptions(data, 'people')} />}<Field label="Title"><input maxLength={120} value={t} onChange={(e) => setT(e.target.value)} /></Field><Field label="Message"><textarea maxLength={1000} rows={5} value={b} onChange={(e) => setB(e.target.value)} /></Field><div><Btn kind="main" icon="send" disabled={!t.trim() || !n} onClick={go}>Send to {n}</Btn></div></div></Page>;
}
