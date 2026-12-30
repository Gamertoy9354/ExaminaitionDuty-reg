import { useMemo, useState } from 'react';
import type { Condition, RuleRow, Strength } from '../../../core/types.ts';
import { CATALOG, DEF, FACTS, OPS, STAFF_FIELDS, type Field as F, type RuleDef } from '../../../core/catalog.ts';
import { Engine } from '../../../core/engine.ts';
import { DAYS } from '../../../core/time.ts';
import { newId, useApp } from '../lib/app.tsx';
import { refOptions } from '../lib/records.tsx';
import { ask, Badge, Btn, Chips, Empty, Field, Icon, Modal, Num, Page, Pick, Sel, Seg, SortList, Switch, Tabs, Text } from '../lib/ui.tsx';
import { niceDate, sessionName } from '../lib/format.ts';

const S: Record<Strength, [string, string]> = { block: ['Never', 'Nobody can do this, not even an admin.'], approval: ['Ask for a reason', 'Allowed only when an admin gives a reason.'], warn: ['Warn', 'Allowed, with a warning.'], prefer: ['Avoid', 'Auto-fill avoids it when it can.'], off: ['Off', 'Not checked at all.'] };
const OWN = 'Your own rules';

export default function Rules() {
  const { data, save, remove } = useApp(), [draft, setDraft] = useState<Record<string, RuleRow>>({}), [q, setQ] = useState(''), [own, setOwn] = useState<RuleRow | null>(null), [test, setTest] = useState(false);
  // Duty types the college added get their own "how many" rule.
  const defs = useMemo<RuleDef[]>(() => [...CATALOG, ...data.settings.duties.filter((d: any) => !DEF['staff_' + d.key]).map((d: any): RuleDef => ({ key: 'staff_' + d.key, group: 'How many people', title: d.plural || d.name, help: 'A duty type you added.', strength: 'off', value: { basis: 'session', n: 1, every: 1, above: null, then: null }, strengths: ['warn', 'off'], fields: STAFF_FIELDS }))], [data.settings.duties]);
  const groups = [...new Set(defs.map((d) => d.group))], [tab, setTab] = useState(groups[0]);
  const rows = useMemo(() => [...data.rules.map((r) => draft[r.id] ?? r), ...Object.values(draft).filter((r) => !data.rules.some((x) => x.id === r.id))], [data.rules, draft]);
  const put = (r: RuleRow) => setDraft({ ...draft, [r.id]: r }), n = Object.keys(draft).length;
  const base = (d: RuleDef): RuleRow => rows.find((r) => r.key === d.key && !r.custom && !Object.values(r.scope ?? {}).some(Boolean) && !r.from_date && !r.to_date && !exc.has(r.id)) ?? { id: 'new:' + d.key, key: d.key, title: null, strength: d.strength, value: structuredClone(d.value), weight: d.weight ?? 5, scope: {}, from_date: null, to_date: null, enabled: true, note: null, sort: defs.indexOf(d), custom: null };
  const [exc, setExc] = useState<Set<string>>(new Set());
  const w = q.toLowerCase(), list = defs.filter((d) => (w ? (d.title + d.help + d.group).toLowerCase().includes(w) : d.group === tab)), mine = rows.filter((r) => r.custom);
  const fix = (r: RuleRow) => (r.id.startsWith('new:') ? { ...r, id: newId() } : r);
  const go = async () => { if (await save('rules', Object.values(draft).map(fix), 'Rules saved. They apply from now on.')) { setDraft({}); setExc(new Set()); } };
  return (
    <Page title="Rules" sub="Every rule the system follows. Change how strict it is, its numbers, or add an exception. Nothing here needs code." tools={<input type="search" style={{ width: 230 }} placeholder="Find a rule" value={q} onChange={(e) => setQ(e.target.value)} />}>
      {!w && <Tabs value={tab} set={setTab} options={[...groups.map((g) => [g, g] as [string, string]), [OWN, OWN]]} />}
      {!w && tab === OWN ? <div className="panel"><div className="row between"><p className="muted">Combine conditions to make a rule nobody thought of yet. For example, “people with the tag new, on the third floor: warn”.</p><Btn kind="main" icon="plus" onClick={() => setOwn({ id: newId(), key: 'custom', title: '', strength: 'warn', value: {}, weight: 5, scope: {}, from_date: null, to_date: null, enabled: true, note: null, sort: 100 + mine.length, custom: { match: 'all', when: [{ f: 'department', op: 'is', v: '' }], effect: { type: 'flag' } } })}>New rule</Btn></div>
        <ul className="list">{mine.map((r) => <li key={r.id} className="row"><div className="t"><b>{r.title}</b> <Badge tone={r.enabled && r.strength !== 'off' ? 'info' : 'mute'}>{r.enabled ? S[r.strength][0] : 'Off'}</Badge><Say r={r} /></div><Switch on={r.enabled} set={(v) => put({ ...r, enabled: v })} label="On" /><Btn small onClick={() => setOwn(r)}>Change</Btn><Btn small kind="quiet" icon="trash" aria-label="Delete" onClick={async () => { if (await ask({ title: `Delete “${r.title}”?`, yes: 'Delete', danger: true })) { const { [r.id]: _, ...rest } = draft; setDraft(rest); if (data.rules.some((x) => x.id === r.id)) remove('rules', [r.id], 'Rule deleted'); } }} /></li>)}</ul>{!mine.length && <Empty icon="sliders-horizontal" title="No rules of your own yet" />}</div>
        : <div className="panel">{list.map((d) => { const b = base(d), ex = rows.filter((r) => r.key === d.key && !r.custom && r.id !== b.id); return <div key={d.key}><One d={d} r={b} put={put} changed={!!draft[b.id]} />{ex.map((r) => <One key={r.id} d={d} r={r} put={put} changed={!!draft[r.id]} exception onRemove={async () => { const { [r.id]: _, ...rest } = draft; setDraft(rest); if (data.rules.some((x) => x.id === r.id)) await remove('rules', [r.id], 'Exception removed'); }} />)}
          <div style={{ padding: '4px 0 8px' }}><Btn small kind="quiet" icon="plus" onClick={() => { const r: RuleRow = { ...structuredClone(b), id: newId(), scope: {}, note: null }; setExc(new Set([...exc, r.id])); setDraft({ ...draft, [r.id]: r }); }}>Add an exception</Btn></div></div>; })}{!list.length && <Empty icon="search" title="No rule matches" />}</div>}
      {!!n && <div className="savebar"><span className="grow">{n} {n === 1 ? 'change is' : 'changes are'} not saved</span><Btn kind="quiet" onClick={() => { setDraft({}); setExc(new Set()); }}>Discard</Btn><Btn onClick={() => setTest(true)}>See what it would change</Btn><Btn kind="main" onClick={go}>Save rules</Btn></div>}
      {own && <Own r={own} onClose={() => setOwn(null)} done={(r) => { put(r); setOwn(null); }} />}
      {test && <Impact rows={rows} onClose={() => setTest(false)} />}
    </Page>
  );
}

const One = ({ d, r, put, changed, exception, onRemove }: { d: RuleDef; r: RuleRow; put: (r: RuleRow) => void; changed: boolean; exception?: boolean; onRemove?: () => void }) => {
  const { data } = useApp(), st = d.strengths ?? [], off = r.strength === 'off' || !r.enabled, same = r.strength === d.strength && JSON.stringify({ ...d.value, ...r.value }) === JSON.stringify(d.value);
  const set = (k: string, v: any) => put({ ...r, value: { ...d.value, ...r.value, [k]: v } });
  const val = { ...d.value, ...r.value };
  return (
    <div className={'rule' + (exception ? ' exc' : '')}>
      <div>{exception ? <b>Exception</b> : <h3>{d.title}</h3>}{changed && <> <Badge tone="hi">Not saved</Badge></>}{!exception && <p className="muted">{d.help}</p>}</div>
      <div className="row">{st.length > 2 ? <div className="seg strength" role="radiogroup" aria-label={d.title}>{st.map((k) => <button type="button" key={k} role="radio" aria-checked={r.strength === k} title={S[k][1]} data-k={k} className={r.strength === k ? 'on' : ''} onClick={() => put({ ...r, strength: k, enabled: true })}>{S[k][0]}</button>)}</div> : st.length === 2 && !st.includes('off') ? null : st.length === 2 ? <Switch on={!off} set={(v) => put({ ...r, enabled: true, strength: v ? st.find((x) => x !== 'off')! : 'off' })} label={off ? 'Off' : 'On'} /> : null}
        {exception && <Btn small kind="quiet" icon="trash" aria-label="Remove exception" onClick={onRemove} />}{!exception && !same && <Btn small kind="quiet" icon="undo" title="Back to the original" aria-label={`Set ${d.title} back to the original`} onClick={() => put({ ...r, strength: d.strength, value: structuredClone(d.value), weight: d.weight ?? 5, enabled: true })} />}</div>
      {exception && <div className="fields">
        <Field label="Exam type"><Sel value={r.scope.exam_kind} set={(v) => put({ ...r, scope: { ...r.scope, exam_kind: v || undefined } })} empty="Any" options={data.settings.exam_kinds.map((k: any) => [k.key, k.name])} /></Field>
        <Field label={data.settings.labels.department}><Sel value={r.scope.department_id} set={(v) => put({ ...r, scope: { ...r.scope, department_id: v || undefined } })} empty="Any" options={data.departments.map((x) => [x.id, x.name])} /></Field>
        <Field label={data.settings.labels.designation}><Sel value={r.scope.designation_id} set={(v) => put({ ...r, scope: { ...r.scope, designation_id: v || undefined } })} empty="Any" options={data.designations.map((x) => [x.id, x.name])} /></Field>
        <Field label="Duty type"><Sel value={r.scope.duty_key} set={(v) => put({ ...r, scope: { ...r.scope, duty_key: v || undefined } })} empty="Any" options={data.settings.duties.map((x: any) => [x.key, x.name])} /></Field>
        <div className="field" style={{ minWidth: 190 }}><span className="lab">Person</span><Pick value={r.scope.person_id} set={(v) => put({ ...r, scope: { ...r.scope, person_id: v ?? undefined } })} options={refOptions(data, 'people')} placeholder="Anyone" clear /></div>
        <Field label="From"><input type="date" value={r.from_date ?? ''} onChange={(e) => put({ ...r, from_date: e.target.value || null })} /></Field><Field label="Until"><input type="date" value={r.to_date ?? ''} onChange={(e) => put({ ...r, to_date: e.target.value || null })} /></Field>
      </div>}
      {!off && (!!d.fields.length || r.strength === 'prefer') && <div className="fields">{d.fields.filter((f) => !(f.k === 'every' && val.basis !== 'blocks')).map((f) => <Input key={f.k} f={f} v={val[f.k]} set={(v) => set(f.k, v)} />)}
        {r.strength === 'prefer' && <Field label={`Importance, ${r.weight} of 10`}><input type="range" min={1} max={10} value={r.weight} onChange={(e) => put({ ...r, weight: +e.target.value })} /></Field>}</div>}
    </div>
  );
};
const Input = ({ f, v, set }: { f: F; v: any; set: (v: any) => void }) => {
  const { data } = useApp(), duties: any[] = data.settings.duties;
  switch (f.type) {
    case 'number': return <Field label={f.label}><Num className="short" value={v} set={set} min={f.min} max={f.max} step={f.step ?? 1} /></Field>;
    case 'yesno': return <Switch on={!!v} set={set} label={f.label} />;
    case 'time': return <Field label={f.label}><input type="time" value={v ?? ''} onChange={(e) => set(e.target.value)} /></Field>;
    case 'text': return <Field label={f.label}><Text value={v} set={set} /></Field>;
    case 'choice': return <Field label={f.label}><Sel value={v} set={set} options={f.options} /></Field>;
    case 'designations': return <div className="field"><span className="lab">{f.label}</span><Chips value={v ?? []} set={set} options={data.designations.map((x) => [x.id, x.name])} /></div>;
    case 'roles': { const roles = data.settings.roles, rest = Object.keys(roles).filter((k) => !v?.includes(k)); return <div className="field" style={{ minWidth: 260 }}><span className="lab">{f.label}</span><SortList items={v ?? []} set={set} id={(x: string) => x}>{(x: string) => <><span className="grow">{roles[x]?.name ?? x}</span><Btn small kind="quiet" icon="x" aria-label="Remove" onClick={() => set(v.filter((y: string) => y !== x))} /></>}</SortList><Sel value="" empty="Add a step" set={(k) => k && set([...(v ?? []), k])} options={rest.map((k) => [k, roles[k].name])} /></div>; }
    case 'perDuty': return <div className="field"><span className="lab">{f.label}</span><div className="perduty">{duties.map((d) => f.of === 'number' ? <label key={d.key}>{d.name}<Num className="short" value={v?.[d.key]} min={0} step={f.step ?? 1} set={(x) => set({ ...v, [d.key]: x ?? 0 })} /></label> : <div key={d.key}><small>{d.name}</small><Chips value={v?.[d.key] ?? []} set={(x) => set({ ...v, [d.key]: x })} options={data.settings.general.staff_types.map((t: string) => [t, t])} /></div>)}</div></div>;
  }
};

/* ---------- write your own ---------- */
const useFacts = () => { const { data } = useApp(); return [...FACTS, ...(data.settings.fields.people ?? []).map((f: any) => ({ f: 'extra.' + f.key, label: f.label, type: f.type === 'number' ? 'number' : 'text' }))] as { f: string; label: string; type: string }[]; };
const useChoices = () => { const { data } = useApp(); return (t: string): [string, string][] | null => ({ department: data.departments.map((x) => [x.id, x.name]), designation: data.designations.map((x) => [x.id, x.name]), staffType: data.settings.general.staff_types.map((x: string) => [x, x]), gender: [['F', 'Woman'], ['M', 'Man'], ['X', 'Other']], weekday: DAYS.map((x, i) => [String(i + 1), x]), duty: data.settings.duties.map((x: any) => [x.key, x.name]), examKind: data.settings.exam_kinds.map((x: any) => [x.key, x.name]), person: data.people.map((x) => [x.id, x.name]), tag: [...new Set(data.people.flatMap((p) => p.tags ?? []))].map((x) => [x, x]) } as Record<string, [string, string][]>)[t] ?? null; };
const PER = { session: 'session', day: 'day', week: 'week', exam: 'exam' }, BY = { person: 'for each person', department: 'for each department', everyone: 'in the whole college' };
const Say = ({ r }: { r: RuleRow }) => { const facts = useFacts(), ch = useChoices(), c = r.custom!; return <small>{c.effect.type === 'limit' ? `At most ${c.effect.n} per ${PER[c.effect.per ?? 'exam']} ${BY[c.effect.by ?? 'person']} when ` : 'When '}{c.when.map((w) => { const f = facts.find((x) => x.f === w.f); return `${f?.label ?? w.f} ${OPS[w.op]} ${ch(f?.type ?? '')?.find((o) => o[0] === String(w.v))?.[1] ?? w.v}`; }).join(c.match === 'all' ? ' and ' : ' or ')}{r.from_date && `, from ${niceDate(r.from_date)}`}{r.to_date && ` until ${niceDate(r.to_date)}`}.</small>; };
const Own = ({ r: r0, onClose, done }: { r: RuleRow; onClose: () => void; done: (r: RuleRow) => void }) => {
  const facts = useFacts(), ch = useChoices(), { data } = useApp(), [r, setR] = useState(r0), c = r.custom!, set = (v: any) => setR({ ...r, custom: { ...c, ...v } }), ef = c.effect;
  const w = (i: number, v: Partial<Condition>) => set({ when: c.when.map((x, n) => (n === i ? { ...x, ...v } : x)) });
  const ok = r.title?.trim() && c.when.length && c.when.every((x) => x.v !== '' && x.v !== null && x.v !== undefined) && (ef.type === 'flag' || ef.n !== null && ef.n !== undefined);
  return (
    <Modal title="Your own rule" size="wide" onClose={onClose} foot={<><Btn onClick={onClose}>Cancel</Btn><Btn kind="main" disabled={!ok} onClick={() => done(r)}>Add to changes</Btn></>}>
      <Field label="Name, shown next to anyone it affects"><Text value={r.title} set={(title) => setR({ ...r, title })} placeholder="New staff not on the third floor" /></Field>
      <div className="row"><b>When</b><Seg value={c.match} set={(match) => set({ match })} options={[['all', 'all of these are true'], ['any', 'any of these is true']]} /></div>
      {c.when.map((x, i) => { const f = facts.find((y) => y.f === x.f) ?? facts[0], opts = ch(f.type), num = ['number', 'time', 'semester'].includes(f.type), ops = num ? ['is', 'not', 'gt', 'lt'] : f.type === 'text' ? ['is', 'not', 'has'] : ['is', 'not']; return <div key={i} className="row"><Sel style={{ width: 230 }} aria-label="What" value={x.f} set={(v) => w(i, { f: v, op: 'is', v: '' })} options={facts.map((y) => [y.f, y.label])} /><Sel style={{ width: 150 }} aria-label="Compare" value={x.op} set={(op) => w(i, { op })} options={ops.map((o) => [o, OPS[o]])} />
        <div className="grow" style={{ minWidth: 180 }}>{f.type === 'person' ? <Pick value={x.v} set={(v) => w(i, { v })} options={refOptions(data, 'people')} /> : opts && f.type !== 'tag' ? <Sel aria-label="Value" value={x.v} set={(v) => w(i, { v })} empty="Choose" options={opts} /> : f.type === 'time' ? <input type="time" aria-label="Value" value={x.v} onChange={(e) => w(i, { v: e.target.value })} /> : num ? <Num aria-label="Value" value={x.v} set={(v) => w(i, { v })} /> : <Text aria-label="Value" value={x.v} set={(v) => w(i, { v })} list={f.type === 'tag' ? 'tags' : undefined} />}</div><Btn small kind="quiet" icon="x" aria-label="Remove condition" onClick={() => set({ when: c.when.filter((_, n) => n !== i) })} /></div>; })}
      <datalist id="tags">{(ch('tag') ?? []).map(([t]) => <option key={t} value={t} />)}</datalist>
      <div><Btn small icon="plus" onClick={() => set({ when: [...c.when, { f: 'duty', op: 'is', v: '' }] })}>Add condition</Btn></div>
      <div className="row"><b>Then</b><Seg value={ef.type} set={(type) => set({ effect: type === 'flag' ? { type } : { type, n: 1, per: 'exam', by: 'person' } })} options={[['flag', 'apply it every time'], ['limit', 'allow only a number of them']]} /></div>
      {ef.type === 'limit' && <div className="row">At most<Num className="short" aria-label="Number" value={ef.n} min={0} set={(n) => set({ effect: { ...ef, n } })} />per<Sel style={{ width: 120 }} aria-label="Per" value={ef.per} set={(per) => set({ effect: { ...ef, per } })} options={Object.entries(PER)} /><Sel style={{ width: 210 }} aria-label="Counted" value={ef.by} set={(by) => set({ effect: { ...ef, by } })} options={Object.entries(BY)} /></div>}
      <div className="field"><span className="lab">How strict</span><div className="seg strength">{(['block', 'approval', 'warn', 'prefer'] as Strength[]).map((k) => <button type="button" key={k} data-k={k} aria-pressed={r.strength === k} className={r.strength === k ? 'on' : ''} onClick={() => setR({ ...r, strength: k })}>{S[k][0]}</button>)}</div><span className="help">{S[r.strength][1]}</span></div>
      <div className="cols"><Field label="From, optional"><input type="date" value={r.from_date ?? ''} onChange={(e) => setR({ ...r, from_date: e.target.value || null })} /></Field><Field label="Until, optional"><input type="date" value={r.to_date ?? ''} onChange={(e) => setR({ ...r, to_date: e.target.value || null })} /></Field></div>
    </Modal>
  );
};

/** Run the old and the new rules over an exam and show the difference before anything is saved. */
const Impact = ({ rows, onClose }: { rows: RuleRow[]; onClose: () => void }) => {
  const { data, en } = useApp(), list = data.exams.filter((e) => en.byExam.has(e.id)).sort((a, b) => b.start_date.localeCompare(a.start_date)), [id, setId] = useState(list.find((e) => e.status === 'published')?.id ?? list[0]?.id ?? '');
  const res = useMemo(() => {
    if (!id) return null;
    const next = new Engine({ ...data, rules: rows }), was = new Map(en.problems(id, 'warn').map((p) => [p.duty.id, p])), now = new Map(next.problems(id, 'warn').map((p) => [p.duty.id, p]));
    const sessions = data.sessions.filter((s) => s.exam_id === id && s.status !== 'cancelled'), free = (e: Engine) => { const l = sessions.map((s) => { const w = e.whyNot(s.id); return w.free + w.warn; }); return l.length ? Math.round(l.reduce((a, b) => a + b, 0) / l.length) : 0; };
    const key = (p: any) => p.check.issues.filter((i: any) => ['block', 'approval', 'warn'].includes(i.strength)).map((i: any) => i.strength + i.text).join();
    return { fresh: [...now.values()].filter((p) => !was.has(p.duty.id) || key(was.get(p.duty.id)) !== key(p)), gone: [...was.keys()].filter((k) => !now.has(k)).length, a: free(en), b: free(next) };
  }, [id, rows, data, en]);
  return <Modal title="What the changes would do" onClose={onClose}>{!res ? <Empty icon="info" title="No exam has duties yet">There is nothing to compare with.</Empty> : <><Field label="Look at"><Sel value={id} set={setId} options={list.map((e) => [e.id, e.name])} /></Field><div className="figures"><div><b>{res.a} <Icon n="right" size={20} /> {res.b}</b><span>people available, average session</span></div><div><b>{res.fresh.length}</b><span>duties with a new warning</span></div><div><b>{res.gone}</b><span>warnings that go away</span></div></div><ul className="list">{res.fresh.slice(0, 25).map(({ duty, check }) => <li key={duty.id}><b>{en.person.get(duty.person_id!)?.name}</b>, {sessionName(en.session.get(duty.session_id)!)}<br /><small>{check.issues.filter((i) => i.strength !== 'prefer').map((i) => i.text).join('. ')}</small></li>)}</ul><p className="muted">People already on duty stay where they are. Rules that decide how many people are needed take effect when you work out the blocks again.</p></>}</Modal>;
};
