import { memo, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { DndContext, DragOverlay, KeyboardSensor, MouseSensor, pointerWithin, TouchSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import type { Block, Check, Duty, Exam, Id, Session } from '../../../core/types.ts';
import { Engine, levelRank, round } from '../../../core/engine.ts';
import { useApp } from '../lib/app.tsx';
import { ask, Badge, Bar, Btn, Empty, Field, Icon, Modal, Page, Sel, Switch, useLocal } from '../lib/ui.tsx';
import { byTime, dutyState, EXAM, LEVEL, niceDate, niceTime, sessionName, span, STATUS, texts, when } from '../lib/format.ts';

const HINT: Record<string, string> = { ok: 'can', prefer: 'can', off: 'can', warn: 'maybe', approval: 'maybe', block: 'no' };

const Seat = memo(({ x, name, sub, color, tone, issue, sel, onClick, drag, marks }: { x: Duty; name: string | null; sub: string; color: string; tone: string; issue: string; sel: boolean; onClick: (x: Duty) => void; drag: boolean; marks: React.ReactNode }) => {
  const d = useDraggable({ id: 'seat:' + x.id, data: { pid: x.person_id, from: x.id }, disabled: !drag || !x.person_id }), o = useDroppable({ id: 'to:' + x.id, data: { to: x.id }, disabled: !drag });
  return (
    <button type="button" ref={(e) => { d.setNodeRef(e); o.setNodeRef(e); }} {...d.listeners} {...d.attributes} title={issue || undefined} style={{ ['--c' as any]: color }} onClick={() => onClick(x)}
      className={`seat ${x.person_id ? '' : 'empty_'} ${tone} ${o.isOver ? 'over' : ''} ${sel ? 'sel' : ''} ${issue ? 'issue' : ''}`}>
      <i /><span className="who_"><b>{name ?? 'Empty'}</b><small>{sub}</small></span><span className="marks">{marks}</span>
    </button>
  );
});
const Person = memo(({ id, name, check, load, target, sub, sel, onClick, drag }: { id: Id; name: string; check: Check | null; load: number; target: number; sub: string; sel: boolean; onClick: (id: Id) => void; drag: boolean }) => {
  const d = useDraggable({ id: 'person:' + id, data: { pid: id }, disabled: !drag }), l = check?.level ?? 'ok';
  return <li ref={d.setNodeRef} {...d.listeners} {...d.attributes} className={`person ${l === 'prefer' ? 'ok' : l} ${sel ? 'sel' : ''}`} onClick={() => onClick(id)}><i /><b>{name}</b><span className="load" title="Points in this exam and the fair share">{round(load)}/{round(target)}</span><small>{sub}</small></li>;
});

export default function Board() {
  const app = useApp(), { data, en, act, can, L, now } = app, [q, setQ] = useSearchParams();
  const exams = useMemo(() => data.exams.filter((e) => e.status !== 'archived').sort((a, b) => (a.end_date < now.date ? 1 : 0) - (b.end_date < now.date ? 1 : 0) || a.start_date.localeCompare(b.start_date)), [data.exams, now.date]);
  const exam = exams.find((e) => e.id === q.get('exam')) ?? exams[0];
  const sessions = useMemo(() => data.sessions.filter((s) => s.exam_id === exam?.id).sort(byTime), [data.sessions, exam?.id]);
  const target = q.get('duty') ? en.duty.get(q.get('duty')!) : null;
  const ses = sessions.find((s) => s.id === (q.get('session') ?? target?.session_id)) ?? sessions.find((s) => s.date >= now.date && s.status !== 'cancelled') ?? sessions[0];
  const [open, setOpen] = useState<Id | null>(q.get('duty')), [who, setWho] = useState<Id | null>(null), [drag, setDrag] = useState<{ pid: Id; from?: Id } | null>(null), [filling, setFilling] = useState(false);
  const sensors = useSensors(useSensor(MouseSensor, { activationConstraint: { distance: 6 } }), useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 8 } }), useSensor(KeyboardSensor));
  const go = (o: Record<string, string>) => { setWho(null); setQ({ exam: exam?.id ?? '', ...o }, { replace: true }); };
  const edit = can('duties.assign') && !!exam && !['closed', 'archived'].includes(exam.status);
  const openSeat = useCallback((x: Duty) => setOpen(x.id), []), pickWho = useCallback((id: Id) => setWho((w) => (w === id ? null : id)), []);

  /** Send a change that may need a reason, and offer to undo it. */
  const change = useCallback(async (action: string, p: any, undo: () => void, done: string) => {
    const r = await act(action, p, { fast: true, quiet: true, done, undo }).catch(async (e: any) => {
      if (e.code === 'reason') { const reason = await ask({ title: 'A rule asks for a reason', text: e.message, yes: 'Go ahead', input: { label: 'Reason, saved in the history', required: true } }); if (reason) await act(action, { ...p, reason }, { fast: true, done, undo }); } else app.say(e.message, { bad: true });
    });
    return r;
  }, [act, app]);
  const assign = useCallback((id: Id, pid: Id) => { const x = en.duty.get(id)!, old = x.person_id; return change('duty.assign', { duty_id: id, person_id: pid }, () => act(old ? 'duty.assign' : 'duty.clear', { duty_id: id, person_id: old }, { fast: true }), `${en.person.get(pid)?.name} is on ${en.place(x) === 'Control room' ? en.dutyName(x.duty_key).toLowerCase() + ' duty' : en.place(x)}`); }, [act, change, en]);
  const clear = useCallback((id: Id) => { const x = en.duty.get(id)!, old = x.person_id; if (old) return act('duty.clear', { duty_id: id }, { fast: true, done: `${en.person.get(old)?.name} was taken off`, undo: () => act('duty.assign', { duty_id: id, person_id: old }, { fast: true }) }); }, [act, en]);
  const drop = (e: DragEndEvent) => {
    const a = e.active.data.current as any, o = e.over?.data.current as any; setDrag(null);
    if (!o || !a) return;
    if (o.pool) { if (a.from) clear(a.from); return; }
    if (a.from) { if (a.from !== o.to) change('duty.move', { from: a.from, to: o.to }, () => act('duty.move', { from: o.to, to: a.from }, { fast: true }), en.duty.get(o.to)?.person_id ? 'The two people changed places' : 'Moved'); } else if (en.duty.get(o.to)?.person_id !== a.pid) assign(o.to, a.pid);
  };

  if (!exam) return <Page title="Duty board"><div className="panel"><Empty icon="kanban" title="No exams yet">Create an exam first. Its duties will appear here.</Empty></div></Page>;
  const seats = en.byExam.get(exam.id) ?? [], filled = seats.filter((x) => x.person_id).length;
  const publish = async () => {
    const empty = seats.length - filled, bad = en.problems(exam.id, 'block').length;
    if (await ask({ title: `Publish ${exam.name}?`, yes: 'Publish and tell everyone', danger: empty + bad > 0, text: <>{empty > 0 && <p>{empty} {empty === 1 ? 'place is' : 'places are'} still empty.</p>}{bad > 0 && <p>{bad} {bad === 1 ? 'duty breaks' : 'duties break'} a rule.</p>}<p>{new Set(seats.map((x) => x.person_id).filter(Boolean)).size} people will get a notification with their duties.</p></> }))
      act('exam.publish', { exam_id: exam.id, force: true }).then((r) => r && app.say(`Published. ${r.told} people were told.`));
  };
  return (
    <Page title="Duty board" sub={<><Badge tone={EXAM[exam.status].tone}>{EXAM[exam.status].label}</Badge> {filled} of {seats.length} places filled</>}
      tools={<>
        <select aria-label="Exam" style={{ width: 'auto', maxWidth: 260 }} value={exam.id} onChange={(e) => { setOpen(null); setQ({ exam: e.target.value }); }}>{exams.map((e) => <option key={e.id} value={e.id}>{e.name}, {niceDate(e.start_date)}</option>)}</select>
        {edit && !!seats.length && <Btn icon="wand" kind={filled < seats.length ? 'main' : 'plain'} onClick={() => setFilling(true)}>Auto-fill</Btn>}
        {can('publish') && ['draft', 'review'].includes(exam.status) && <Btn icon="send" kind={filled === seats.length && filled ? 'main' : 'plain'} disabled={!filled} onClick={publish}>Publish</Btn>}
        {!can('publish') && can('exams.edit') && exam.status === 'draft' && <Btn icon="send" onClick={() => act('exam.submit', { exam_id: exam.id }, { done: 'Sent for sign-off' })}>Send for sign-off</Btn>}
      </>}>
      {!sessions.length ? <div className="panel"><Empty icon="calendar-days" title="This exam has no sessions yet">Add dates and papers on the {L('exams')} page.</Empty></div> : <>
        <div className="strip">{sessions.map((s) => { const l = en.bySession.get(s.id) ?? [], n = l.filter((x) => x.person_id && x.status !== 'declined').length; return <button key={s.id} className={(s.id === ses?.id ? 'on ' : '') + (s.status === 'cancelled' ? 'off' : '')} onClick={() => { setOpen(null); go({ session: s.id }); }}><b>{niceDate(s.date)}</b><small>{s.label}, {niceTime(s.start_time)}</small><Bar value={n} max={l.length} tone={l.length && n === l.length ? 'ok' : undefined} /></button>; })}</div>
        <DndContext sensors={sensors} collisionDetection={pointerWithin} onDragStart={(e) => { setOpen(null); setDrag(e.active.data.current as any); }} onDragCancel={() => setDrag(null)} onDragEnd={drop}
          accessibility={{ screenReaderInstructions: { draggable: 'Press space to pick up, arrow keys to move, space to drop. Or press Enter on a place to choose from a list.' } }}>
          {ses && <SessionBoard key={ses.id} s={ses} exam={exam} edit={edit} drag={drag} who={who} pickWho={pickWho} openSeat={openSeat} open={open} assign={assign} />}
          <DragOverlay dropAnimation={null}>{drag && <div className="ghost">{en.person.get(drag.pid)?.name}</div>}</DragOverlay>
        </DndContext>
      </>}
      {open && en.duty.get(open) && <SeatPanel key={open} x={en.duty.get(open)!} edit={edit} onClose={() => { setOpen(null); if (q.get('duty')) go({ session: ses!.id }); }} assign={assign} clear={clear} />}
      {filling && <Fill exam={exam} session={ses} onClose={() => setFilling(false)} />}
    </Page>
  );
}

const SessionBoard = ({ s, exam, edit, drag, who, pickWho, openSeat, open, assign }: { s: Session; exam: Exam; edit: boolean; drag: { pid: Id; from?: Id } | null; who: Id | null; pickWho: (id: Id) => void; openSeat: (x: Duty) => void; open: Id | null; assign: (d: Id, p: Id) => void }) => {
  const { data, en, L, act, can } = useApp(), cfg = data.settings.board;
  const seats = useMemo(() => [...(en.bySession.get(s.id) ?? [])].sort((a, b) => a.idx - b.idx), [en, s.id]);
  const blocks = useMemo(() => data.blocks.filter((b) => b.session_id === s.id).sort((a, b) => a.label.localeCompare(b.label, 'en', { numeric: true })), [data.blocks, s.id]);
  const kinds = data.settings.duties as any[], kind = useMemo(() => new Map(kinds.map((k) => [k.key, k])), [kinds]);
  const active = drag?.pid ?? who;
  // How each place looks for the person being dragged or selected.
  const tone = useMemo(() => {
    if (!active) return null;
    const m = new Map<Id, string>(), skip = drag?.from ? new Set([drag.from]) : undefined;
    for (const x of seats) m.set(x.id, x.person_id === active ? '' : HINT[en.check(active, x, skip).level]);
    return m;
  }, [active, drag?.from, seats, en]);
  const issues = useMemo(() => new Map(seats.filter((x) => x.person_id).map((x) => { const c = en.check(x.person_id!, x); return [x.id, levelRank(c.level) >= 3 ? texts(c.issues.filter((i) => levelRank(i.strength) >= 3)) : '']; })), [seats, en]);
  const seat = (x: Duty) => {
    const p = x.person_id ? en.person.get(x.person_id) : null, st = dutyState(x), show: string[] = cfg.show ?? [], k = kind.get(x.duty_key), dep = p && en.dept.get(p.department_id ?? '');
    const bits = p ? [show.includes('department') && dep?.code, show.includes('designation') && en.desig.get(p.designation_id ?? '')?.name, show.includes('points') && `${round(en.load(p.id, exam.id))} pts`, show.includes('status') && exam.status === 'published' && st.label].filter(Boolean) : [k?.name ?? x.duty_key];
    const color = cfg.color_by === 'status' ? `var(--${st.tone === 'mute' ? 'muted' : st.tone})` : cfg.color_by === 'department' && dep ? `hsl(${(data.departments.indexOf(dep) * 360) / Math.max(1, data.departments.length)} 60% 45%)` : k?.color ?? 'var(--brand)';
    return <Seat key={x.id} x={x} name={p?.name ?? (x.person_id ? 'Removed person' : null)} sub={bits.join(', ')} color={color} tone={tone?.get(x.id) ?? ''} issue={issues.get(x.id) ?? ''} sel={open === x.id} onClick={who && edit && x.person_id !== who ? () => { assign(x.id, who); pickWho(who); } : openSeat} drag={edit}
      marks={<>{x.pinned && <Icon n="pin" size={13} />}{x.status === 'declined' && <Icon n="user-x" size={15} />}{x.status === 'confirmed' && !x.attendance && <Icon n="check" size={14} />}</>} />;
  };
  const loose = seats.filter((x) => !x.block_id || !blocks.some((b) => b.id === x.block_id)), hidden = exam.room_mode === 'draw' && !s.drawn_at;
  if (s.status === 'cancelled') return <div className="panel"><Empty icon="x" title="This session was cancelled" action={can('exams.edit') && <Btn onClick={() => act('session.cancel', { session_id: s.id, restore: true }, { done: 'Session is back on' })}>Bring it back</Btn>} /></div>;
  if (!seats.length) return <div className="panel"><Empty icon="kanban" title={`No ${L('blocks').toLowerCase()} worked out yet`} action={can('exams.edit') && <Btn kind="main" onClick={() => act('exam.build', { exam_id: exam.id }).then((r) => r)}>Work out {L('blocks').toLowerCase()} and places</Btn>}>The system divides students into rooms and counts how many people each session needs, using your rules.</Empty></div>;
  return (
    <div className={'board ' + (cfg.people_side === 'right' ? 'right' : '')}>
      <Pool s={s} edit={edit} active={active} pickWho={pickWho} open={open} />
      <div className="stack">
        {who && <div className="callout row between"><span>Choose a place for <b>{en.person.get(who)?.name}</b>. Green is fine, amber needs care, faded is not possible.</span><Btn small onClick={() => pickWho(who)}>Stop</Btn></div>}
        {[...issues.values()].some(Boolean) && <div className="callout bad">{[...issues.values()].filter(Boolean).length} of these people should not be here. They are marked with an exclamation mark.</div>}
        <SessionBar s={s} exam={exam} />
        {hidden && <p className="muted">People are assigned to the session now. Which {L('block').toLowerCase()} each one gets is drawn at random before the exam.</p>}
        {!hidden && !!blocks.length && <div className="blocks">{blocks.map((b) => <BlockCard key={b.id} b={b}>{(en.byBlock.get(b.id) ?? []).sort((a, c) => a.idx - c.idx).map(seat)}</BlockCard>)}</div>}
        {kinds.concat([...new Set(loose.map((x) => x.duty_key))].filter((k) => !kind.has(k)).map((k) => ({ key: k, plural: k }))).map((k) => { const l = loose.filter((x) => x.duty_key === k.key); return !!l.length && <section key={k.key} className="group"><h3>{k.plural} <small>{l.filter((x) => x.person_id).length} of {l.length}</small></h3><div className="dutyrow">{l.map(seat)}</div></section>; })}
      </div>
    </div>
  );
};

const BlockCard = ({ b, children }: { b: Block; children: React.ReactNode }) => {
  const { en, L } = useApp(), papers = b.paper_ids.map((i) => en.paper.get(i)).filter(Boolean);
  return <article className="block"><header><b>{b.label}</b><small>{b.students} students</small></header><p>{papers.map((p) => `${en.subject.get(p!.subject_id ?? '')?.name ?? L('subject')}${p!.group_id ? `, ${en.grp.get(p!.group_id)?.name}` : ''}`).join('; ')}{!!b.extra_minutes && ` (+${b.extra_minutes} min)`}</p><div className="seats">{children}</div></article>;
};

const SessionBar = ({ s, exam }: { s: Session; exam: Exam }) => {
  const { act, can, data, say, en, L } = useApp(), [more, setMore] = useState<'add' | 'move' | 'why' | null>(null), [v, setV] = useState({ date: s.date, start_time: s.start_time, end_time: s.end_time }), [k, setK] = useState('standby');
  const closed = ['closed', 'archived'].includes(exam.status);
  const drawn = async () => { if (!s.drawn_at || await ask({ title: 'Draw again?', text: `The ${L('blocks').toLowerCase()} already given out will change, and people will be told again.`, yes: 'Draw again', danger: true })) { const r = await act('session.draw', { session_id: s.id }); if (r) say(`${r.drawn} ${L('blocks').toLowerCase()} were drawn. Everyone has been told.`); } };
  return (
    <div className="row between"><div><h2>{niceDate(s.date)}, {s.label}</h2><small>{span(s)}{s.drawn_at && `. Drawn ${when(s.drawn_at)} by ${s.drawn_by}`}</small></div>
      <div className="row">
        <Btn small icon="help" onClick={() => setMore('why')}>Who is available</Btn>
        {!closed && exam.room_mode === 'draw' && exam.status === 'published' && can('draw') && <Btn small icon="shuffle" kind={s.drawn_at ? 'plain' : 'main'} onClick={drawn}>{s.drawn_at ? 'Draw again' : `Draw ${L('blocks').toLowerCase()}`}</Btn>}
        {!closed && can('duties.assign') && <Btn small icon="plus" onClick={() => setMore('add')}>Add place</Btn>}
        {!closed && can('exams.edit') && <Btn small icon="calendar-days" onClick={() => setMore('move')}>Postpone or cancel</Btn>}
        {!closed && can('duties.assign') && <Btn small icon="eraser" onClick={async () => { if (await ask({ title: 'Clear this session?', text: 'Pinned people stay. Everyone else is taken off.', yes: 'Clear', danger: true })) act('exam.clear', { exam_id: exam.id, session_id: s.id }, { done: 'Session cleared' }); }}>Clear</Btn>}
      </div>
      {more === 'why' && <Why s={s} onClose={() => setMore(null)} />}
      {more === 'add' && <Modal title="Add a place" size="small" onClose={() => setMore(null)} foot={<Btn kind="main" onClick={() => { act('seat.add', { session_id: s.id, duty_key: k }, { done: 'Place added' }); setMore(null); }}>Add</Btn>}><Field label="Kind of duty"><Sel value={k} set={setK} options={data.settings.duties.map((x: any) => [x.key, x.name])} /></Field></Modal>}
      {more === 'move' && <Modal title="Postpone or cancel" onClose={() => setMore(null)} foot={<><Btn kind="danger" onClick={async () => { setMore(null); if (await ask({ title: 'Cancel this session?', text: exam.status === 'published' ? 'Everyone on duty will be told it is off. You can bring it back later.' : 'You can bring it back later.', yes: 'Cancel session', danger: true })) act('session.cancel', { session_id: s.id }, { done: 'Session cancelled' }); }}>Cancel session</Btn><Btn kind="main" onClick={async () => { setMore(null); const r = await act('session.move', { session_id: s.id, ...v, release: true }); if (r) say(`Moved. ${r.kept} people stay on duty, ${r.clash.length} could not and were taken off.`); }}>Move session</Btn></>}>
        <p>Everyone is checked against the new time. People who are free stay on duty and are asked to confirm again. Those who are not free are taken off, so you can fill their places.</p>
        <div className="cols"><Field label="New date"><input type="date" value={v.date} onChange={(e) => setV({ ...v, date: e.target.value })} /></Field><Field label="Starts"><input type="time" value={v.start_time} onChange={(e) => setV({ ...v, start_time: e.target.value })} /></Field><Field label="Ends"><input type="time" value={v.end_time} onChange={(e) => setV({ ...v, end_time: e.target.value })} /></Field></div></Modal>}
    </div>
  );
};

export const Why = ({ s, onClose }: { s: Session; onClose: () => void }) => {
  const { en, data } = useApp(), [k, setK] = useState('supervisor'), w = useMemo(() => en.whyNot(s.id, k), [en, s.id, k]);
  const people = useMemo(() => { const probe: any = { id: 'probe', exam_id: s.exam_id, session_id: s.id, block_id: null, duty_key: k, flags: {}, history: [] }; return data.people.map((p) => ({ p, c: en.check(p.id, probe) })).filter(({ c }) => levelRank(c.level) >= 3 && !c.issues.some((i) => ['inactive', 'who_can', 'exempt_designation'].includes(i.key) && i.strength === 'block')).sort((a, b) => a.p.name.localeCompare(b.p.name)); }, [en, data.people, s, k]);
  const need = (en.bySession.get(s.id) ?? []).filter((x) => !x.person_id && x.duty_key === k).length;
  return (
    <Modal title={`Who is available, ${sessionName(s)}`} onClose={onClose} size="mid">
      <Field label="For this duty"><Sel value={k} set={setK} options={data.settings.duties.map((x: any) => [x.key, x.name])} /></Field>
      <div className="figures"><div><b>{w.free}</b><span>free</span></div><div><b>{w.warn}</b><span>possible with a warning</span></div><div><b>{w.total - w.free - w.warn}</b><span>not available</span></div><div><b>{need}</b><span>places still empty</span></div></div>
      {need > w.free + w.warn && <p className="callout warn">There are not enough people. The list below shows which rule holds back the most. Relaxing that one helps first.</p>}
      <ul className="why">{w.reasons.map((r) => <li key={r.key}><span>{r.label}<br /><small>{r.only} would be free without this rule</small></span><Bar value={r.n} max={w.total} tone="bad" /><b className="r">{r.n}</b></li>)}</ul>
      <h3>Not available</h3><ul className="list">{people.map(({ p, c }) => <li key={p.id} className="row"><div className="t"><b>{p.name}</b><small>{texts(c.issues.filter((i) => levelRank(i.strength) >= 3))}</small></div><small>{en.dept.get(p.department_id ?? '')?.code}</small></li>)}{!people.length && <li className="muted">Everyone who can do this duty is available.</li>}</ul>
    </Modal>
  );
};

const Pool = memo(({ s, edit, active, pickWho, open }: { s: Session; edit: boolean; active: Id | null; pickWho: (id: Id) => void; open: Id | null }) => {
  const { data, en, L } = useApp(), [text, setText] = useState(''), find = useDeferredValue(text), [dep, setDep] = useLocal('board-dep', ''), [show, setShow] = useLocal<'all' | 'free' | 'away'>('board-show', 'free');
  const o = useDroppable({ id: 'pool', data: { pool: true }, disabled: !edit }), targets = useMemo(() => en.targets(s.exam_id), [en, s.exam_id]);
  // With a place open, judge people for that exact place. Otherwise for a supervisor in this session.
  const seat = open ? en.duty.get(open) : null;
  const rows = useMemo(() => {
    const probe: any = seat && seat.session_id === s.id ? seat : { id: 'probe', exam_id: s.exam_id, session_id: s.id, block_id: null, duty_key: 'supervisor', flags: {}, history: [] };
    const on = new Map((en.bySession.get(s.id) ?? []).filter((x) => x.person_id).map((x) => [x.person_id!, x]));
    return data.people.filter((p) => p.active).map((p) => { const c = en.check(p.id, probe), load = en.load(p.id, s.exam_id), target = targets.get(p.id) ?? 0; return { p, c, load, target, here: on.get(p.id) }; }).sort((a, b) => levelRank(a.c.level === 'prefer' ? 'ok' : a.c.level) - levelRank(b.c.level === 'prefer' ? 'ok' : b.c.level) || (a.load - a.target) - (b.load - b.target) || a.p.name.localeCompare(b.p.name));
  }, [data.people, en, s, seat, targets]);
  const free = rows.filter((r) => levelRank(r.c.level) < 3).length, w = find.toLowerCase();
  const list = rows.filter((r) => (!dep || r.p.department_id === dep) && (!w || (r.p.name + r.p.code).toLowerCase().includes(w)) && (w || show === 'all' || (show === 'free') === levelRank(r.c.level) < 3));
  return (
    <aside ref={o.setNodeRef} className={'pool' + (o.isOver ? ' drop-on' : '')} aria-label={L('people')}>
      <header><input type="search" placeholder={`Find in ${L('people').toLowerCase()}`} value={text} onChange={(e) => setText(e.target.value)} />
        <div className="row" style={{ flexWrap: 'nowrap' }}><Sel aria-label="Show" value={show} set={(v) => setShow(v as any)} options={[['free', `Available (${free})`], ['away', `Not available (${rows.length - free})`], ['all', 'Everyone']]} /><Sel aria-label={L('department')} value={dep} set={setDep} empty="All" options={data.departments.map((d) => [d.id, d.code])} /></div></header>
      <ul>{list.map((r) => <Person key={r.p.id} id={r.p.id} name={r.p.name} check={r.c} load={r.load} target={r.target} sel={active === r.p.id} onClick={pickWho} drag={edit} sub={`${en.dept.get(r.p.department_id ?? '')?.code ?? ''}. ${r.here ? `On ${en.dutyName(r.here.duty_key).toLowerCase()} duty here` : r.c.issues.length ? r.c.issues[0].text : 'Free'}`} />)}{!list.length && <li className="muted" style={{ padding: 12 }}>Nobody matches.</li>}</ul>
    </aside>
  );
});

const SeatPanel = ({ x, edit, onClose, assign, clear }: { x: Duty; edit: boolean; onClose: () => void; assign: (d: Id, p: Id) => any; clear: (d: Id) => any }) => {
  const { en, data, act, can, L, now } = useApp(), [all, setAll] = useState(false), [find, setFind] = useState('');
  const s = en.session.get(x.session_id)!, e = en.exam.get(x.exam_id)!, p = x.person_id ? en.person.get(x.person_id) : null, k = p && en.check(p.id, x), st = dutyState(x), live = e.status === 'published';
  const list = useMemo(() => en.suggest(x, { max: all || find ? 'block' : 'warn' }).filter((r) => !find || r.person.name.toLowerCase().includes(find.toLowerCase())).slice(0, 40), [en, x, all, find]);
  const offers = data.offers.filter((o) => o.duty_id === x.id), classes = p ? en.clashingClasses(p.id, x) : [];
  const take = async (pid: Id, sb: boolean) => { if (live && (sb || x.person_id)) { await act('duty.replace', { duty_id: x.id, person_id: pid }, { quiet: true, done: `${en.person.get(pid)?.name} is now on this duty` }).catch(async (er: any) => { if (er.code === 'reason') { const reason = await ask({ title: 'A rule asks for a reason', text: er.message, yes: 'Go ahead', input: { label: 'Reason', required: true } }); if (reason) await act('duty.replace', { duty_id: x.id, person_id: pid, reason }); } else await ask({ title: 'Not possible', text: er.message, yes: 'OK' }); }); } else await assign(x.id, pid); };
  return (
    <Modal side title={`${en.dutyName(x.duty_key)}, ${en.place(x)}`} onClose={onClose}>
      <p className="muted">{sessionName(s)}, {span(s)}. Report by {niceTime(`${String(Math.floor(en.reportTime(x) / 60)).padStart(2, '0')}:${String(en.reportTime(x) % 60).padStart(2, '0')}`)}.</p>
      {p && <div className="panel stack tight"><div className="row between"><h3>{p.name}</h3><Badge tone={st.tone}>{st.label}</Badge></div>
        {x.status === 'declined' && <p className="callout bad">Cannot come: {x.decline_reason}</p>}
        {x.why && <p className="muted">Why this person: {x.why}</p>}{x.override_reason && <p>Allowed because: {x.override_reason}</p>}
        {k && !!k.issues.length && <ul className="stack tight">{k.issues.map((i) => <li key={i.key + i.text}><Badge tone={LEVEL[i.strength].tone}>{i.strength === 'prefer' ? 'Preference' : LEVEL[i.strength].label}</Badge> {i.text}</li>)}</ul>}
        {p.phone && <a href={`tel:${p.phone}`}>{p.phone}</a>}
        {edit && <div className="row"><Btn small icon={x.pinned ? 'unpin' : 'pin'} onClick={() => act('duty.pin', { duty_id: x.id, pinned: !x.pinned }, { fast: true })}>{x.pinned ? 'Unpin' : 'Pin'}</Btn><Btn small icon="user-x" onClick={() => clear(x.id)}>Take off</Btn></div>}
        {!!classes.length && edit && <div className="stack tight"><b>Classes to cover</b>{classes.map((c) => <CoverRow key={c.id} x={x} period={c} date={s.date} />)}</div>}
      </div>}
      {edit && <><div className="row between"><h3>{p ? 'Replace with' : 'Best choices'}</h3><Switch on={all} set={setAll} label="Show everyone" /></div>
        <input type="search" placeholder="Find a name" value={find} onChange={(ev) => setFind(ev.target.value)} />
        <ul>{list.map((r) => { const blocked = r.check.level === 'block'; return <li key={r.person.id} className="sug"><b>{r.person.name} <Badge tone={r.standby ? 'info' : LEVEL[r.check.level].tone}>{r.standby ? 'On standby' : LEVEL[r.check.level].label}</Badge></b><small>{en.dept.get(r.person.department_id ?? '')?.code}, {round(r.load)} of {round(r.target)} points{r.check.issues.length ? '. ' + texts(r.check.issues.slice(0, 2)) : ''}</small>
          <span className="row" style={{ gridColumn: 2, gridRow: '1 / span 2' }}>{live && !blocked && <Btn small kind="quiet" title="Ask them first. The place is theirs when they accept." onClick={() => act('duty.replace', { duty_id: x.id, person_id: r.person.id, mode: 'offer' }, { done: `Asked ${r.person.name}` })}>Ask</Btn>}<Btn small kind={r === list[0] ? 'main' : 'plain'} disabled={blocked} onClick={() => take(r.person.id, !!r.standby)}>{r.standby ? 'Move in' : 'Choose'}</Btn></span></li>; })}{!list.length && <li className="muted">Nobody is free. Turn on “Show everyone” to see why.</li>}</ul>
        <Btn small kind="danger" icon="trash" onClick={async () => { if (await ask({ title: 'Remove this place?', text: 'The session will need one person fewer.', yes: 'Remove', danger: true })) { onClose(); act('seat.remove', { duty_id: x.id }, { done: 'Place removed' }); } }}>Remove this place</Btn></>}
      {!!offers.length && <><h3>Asked</h3><ul className="list">{offers.map((o) => <li key={o.id} className="row between"><span>{en.person.get(o.person_id)?.name}</span><Badge tone={o.status === 'accepted' ? 'ok' : o.status === 'offered' ? 'hi' : 'mute'}>{o.status === 'offered' ? (o.expires_at < now.iso ? 'No answer' : 'Waiting') : o.status === 'accepted' ? 'Accepted' : o.status === 'declined' ? 'Said no' : 'No answer'}</Badge></li>)}</ul></>}
      {can('history') && !!x.history?.length && <details><summary>History</summary><ul className="list">{[...x.history].reverse().map((h, i) => <li key={i}>{h.what}{h.to ? `: ${en.person.get(h.to)?.name ?? ''}` : ''}{h.reason ? ` (${h.reason})` : ''}<br /><small>{when(h.at)}, {h.by}</small></li>)}</ul></details>}
    </Modal>
  );
};
const CoverRow = ({ x, period, date }: { x: Duty; period: any; date: string }) => {
  const { en, data, act } = useApp(), day = (en.byPerson.get('') ?? []) && data.people.filter((q) => q.active && q.staff_type === 'teaching' && q.id !== period.person_id);
  const busy = (id: Id) => (en.classes.get(id) ?? []).some((c) => c.day === period.day && c.start_time < period.end_time && period.start_time < c.end_time) || en.dutiesOf(id).some((d) => { const o = en.session.get(d.session_id)!; return o.date === date && o.start_time < period.end_time && period.start_time < o.end_time; });
  const free = day.filter((q) => !busy(q.id)).sort((a, b) => Number(b.department_id === en.person.get(period.person_id)?.department_id) - Number(a.department_id === en.person.get(period.person_id)?.department_id));
  return <div className="row"><span className="grow">{niceTime(period.start_time)}, {en.grp.get(period.group_id)?.name}</span><Sel style={{ width: 180 }} value="" empty="Who takes the class?" set={(v) => v && act('cover.set', { duty_id: x.id, period_id: period.id, date, person_id: v }, { done: 'Class covered. They have been told.' })} options={free.map((q) => [q.id, `${q.name} (${en.dept.get(q.department_id ?? '')?.code ?? ''})`])} /></div>;
};

const Fill = ({ exam, session, onClose }: { exam: Exam; session?: Session; onClose: () => void }) => {
  const { data, en, act, say, L } = useApp(), [p, setP] = useState<number | null>(null), [o, setO] = useState({ restart: false, only: false, allowWarn: true }), [res, setRes] = useState<any>(null), w = useRef<Worker | null>(null);
  useEffect(() => () => w.current?.terminate(), []);
  const go = () => {
    setP(0); const wk = (w.current = new Worker(new URL('../lib/fill.worker.ts', import.meta.url), { type: 'module' }));
    wk.onerror = () => { setP(null); say('Auto-fill stopped unexpectedly. Try again.', { bad: true }); };
    wk.onmessage = (e) => { if (e.data.p !== undefined) setP(Math.min(1, e.data.p)); else { setRes(e.data.r); setP(null); wk.terminate(); } };
    wk.postMessage({ data: { ...data, notices: [], profiles: [] }, examId: exam.id, options: { restart: o.restart, allowWarn: o.allowWarn, sessionIds: o.only && session ? [session.id] : undefined, ms: 3000 } });
  };
  // Show the outcome before anything is saved.
  const after = useMemo(() => { if (!res) return null; const e2 = new Engine({ ...data, duties: data.duties.map((x) => ({ ...x })) }); const m = new Map(res.items.map((i: any) => [i.duty_id, i.person_id])); for (const [id, pid] of m) e2.put(e2.duty.get(id as string)!, pid as string); const t = e2.targets(exam.id), l = [...t].map(([id, v]) => ({ id, load: e2.load(id, exam.id), v })).filter((r) => r.v > 0 || r.load > 0); return { l, worst: Math.max(0, ...l.map((r) => Math.abs(r.load - r.v))), warn: res.items.filter((i: any) => !/^Free/.test(i.why)).length }; }, [res, data, exam.id]);
  const use = async () => { const r = await act('exam.fill', { exam_id: exam.id, items: res.items, replace: o.restart }); if (r) { say(`${r.done} places filled.${r.skipped.length ? ` ${r.skipped.length} were skipped: ${r.skipped[0].why}.` : ''}`); onClose(); } };
  const empty = (en.byExam.get(exam.id) ?? []).filter((x) => !x.person_id && (!o.only || x.session_id === session?.id)).length;
  return (
    <Modal title="Auto-fill" onClose={onClose} foot={res ? <><Btn onClick={go}>Try again</Btn><Btn kind="main" onClick={use}>Use this plan</Btn></> : <Btn kind="main" icon="wand" disabled={p !== null || (!empty && !o.restart)} onClick={go}>{p === null ? 'Find people' : 'Working'}</Btn>}>
      {!res && <><p>Finds people for {empty} empty {empty === 1 ? 'place' : 'places'}, following every rule and sharing the work fairly. You see the result before it is saved.</p>
        <Switch on={o.only} set={(v) => setO({ ...o, only: v })} label={`Only ${session ? sessionName(session) : 'this session'}`} /><Switch on={o.restart} set={(v) => setO({ ...o, restart: v })} label="Start over. Pinned and confirmed people stay." /><Switch on={o.allowWarn} set={(v) => setO({ ...o, allowWarn: v })} label="Allow choices that have a warning" />
        {p !== null && <Bar value={p} max={1} />}</>}
      {res && after && <><div className="figures"><div><b>{res.items.length}</b><span>places filled</span></div><div><b>{res.empty.length}</b><span>still empty</span></div><div><b>{after.warn}</b><span>with a warning</span></div><div><b>{round(after.worst)}</b><span>points, biggest gap from a fair share</span></div></div>
        {!!res.empty.length && <div className="callout warn">Nobody suitable was found for {res.empty.length} {res.empty.length === 1 ? 'place' : 'places'}: {[...new Set(res.empty.map((id: Id) => sessionName(en.session.get(en.duty.get(id)!.session_id)!)))].slice(0, 4).join('; ')}. Use “Who is available” there to see which rule is holding people back.</div>}
        <h3>Points per person</h3><div className="legend"><span><i style={{ background: 'var(--brand)' }} />Planned</span><span>Number on the right: planned of fair share</span></div>
        <ul className="why">{after.l.sort((a, b) => b.load - a.load).map((r) => <li key={r.id}><span>{en.person.get(r.id)?.name}</span><Bar value={r.load} max={Math.max(...after.l.map((q) => Math.max(q.load, q.v)))} /><small className="r nowrap">{round(r.load)}/{round(r.v)}</small></li>)}</ul></>}
    </Modal>
  );
};
