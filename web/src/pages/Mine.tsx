import { useEffect, useMemo, useState } from 'react';
import type { Absence, Duty, Id } from '../../../core/types.ts';
import { round } from '../../../core/engine.ts';
import { DAYS, hhmm, minutesUntil } from '../../../core/time.ts';
import { useApp } from '../lib/app.tsx';
import { ask, Badge, Bar, Btn, Chips, Empty, Field, Modal, Page, Sel, type Tone } from '../lib/ui.tsx';
import { ago, byTime, dutyState, niceDate, niceTime, sessionName, span } from '../lib/format.ts';

const useMine = () => {
  const { data, en, me, now } = useApp();
  return useMemo(() => {
    const all = en.dutiesOf(me.person_id ?? '').filter((x) => ['published', 'closed'].includes(en.exam.get(x.exam_id)!.status)).sort((a, b) => byTime(en.session.get(a.session_id)!, en.session.get(b.session_id)!));
    const next = all.filter((x) => minutesUntil(now, en.session.get(x.session_id)!.date, en.session.get(x.session_id)!.end_time) > 0);
    return { all, next, past: all.filter((x) => !next.includes(x)).reverse(), offers: data.offers.filter((o) => o.person_id === me.person_id && o.status === 'offered' && o.expires_at > now.iso), asks: data.swaps.filter((s) => s.to_person === me.person_id && s.status === 'requested') };
  }, [data, en, me, now]);
};
const DutyCard = ({ x, big }: { x: Duty; big?: boolean }) => {
  const { en, act, now, data, say } = useApp(), s = en.session.get(x.session_id)!, st = dutyState(x), k = data.settings.duties.find((d: any) => d.key === x.duty_key), rep = hhmm(en.reportTime(x)), left = minutesUntil(now, s.date, rep), over = minutesUntil(now, s.date, s.end_time) < 0;
  const method = en.rule('checkin', { exam: en.exam.get(x.exam_id), duty_key: x.duty_key, date: s.date }).value.method, inTime = left <= 90 && !over && !x.attendance && x.status !== 'declined' && method !== 'admin', swaps = en.rule('swaps', { exam: en.exam.get(x.exam_id), duty_key: x.duty_key, date: s.date }).strength !== 'off', [swap, setSwap] = useState(false);
  const contact = (data as any).contacts?.filter((c: any) => c.session_id === s.id) ?? [];
  const check = async () => { const code = method === 'code' ? await ask({ title: 'Check in', text: 'Type the number shown in the control room.', yes: 'Check in', input: { label: 'Code', required: true } }) : ''; if (code === null) return; const r = await act('duty.checkin', { duty_id: x.id, code }); if (r) say(r.late ? 'Checked in. You are marked late.' : 'Checked in. Thank you.'); };
  const decline = async () => { const reason = await ask({ title: 'You cannot come?', text: `${sessionName(s)}. The exam cell will be told straight away and will find someone else.`, yes: 'Tell the exam cell', danger: true, input: { label: 'Reason', required: true } }); if (reason) act('duty.decline', { duty_id: x.id, reason }, { done: 'The exam cell has been told' }); };
  return (
    <article className="panel duty" style={{ ['--c' as any]: k?.color }}>
      <div className="row between"><span className={big ? 'big' : ''}><b>{niceDate(s.date)}, {niceTime(s.start_time)}</b></span><Badge tone={st.tone}>{st.label}</Badge></div>
      <dl className="facts"><dt>Duty</dt><dd>{en.dutyName(x.duty_key)}</dd><dt>Place</dt><dd>{en.place(x)}</dd><dt>Report by</dt><dd>{niceTime(rep)}{left > 0 && left < 600 && `, in ${left >= 60 ? Math.floor(left / 60) + ' h ' : ''}${left % 60} min`}</dd><dt>Until</dt><dd>{niceTime(hhmm(en.window(x).b))}</dd><dt>Exam</dt><dd>{en.exam.get(x.exam_id)?.name}</dd>{contact.map((c: any) => <FragmentRow key={c.name} a="In charge" b={<>{c.name}{c.phone && <>, <a href={`tel:${c.phone}`}>{c.phone}</a></>}</>} />)}{x.decline_reason && <FragmentRow a="Your reason" b={x.decline_reason} />}</dl>
      {!over && !x.attendance && <div className="row">{inTime && <Btn kind="main" icon="user-check" onClick={check}>Check in</Btn>}{x.status === 'assigned' && <Btn kind={inTime ? 'plain' : 'main'} icon="check" onClick={() => act('duty.confirm', { duty_id: x.id }, { done: 'Confirmed' })}>Confirm</Btn>}{x.status === 'declined' && <Btn onClick={() => act('duty.confirm', { duty_id: x.id }, { done: 'Confirmed' })}>I can come after all</Btn>}{swaps && x.status !== 'declined' && <Btn icon="repeat" onClick={() => setSwap(true)}>Swap</Btn>}{x.status !== 'declined' && <Btn kind="quiet" onClick={decline}>I cannot come</Btn>}</div>}
      {swap && <SwapForm x={x} onClose={() => setSwap(false)} />}
    </article>
  );
};
const FragmentRow = ({ a, b }: { a: string; b: React.ReactNode }) => <><dt>{a}</dt><dd>{b}</dd></>;

const SwapForm = ({ x, onClose }: { x: Duty; onClose: () => void }) => {
  const { act } = useApp(), [list, setList] = useState<any[] | null>(null), [q, setQ] = useState(''), [reason, setReason] = useState(''), [err, setErr] = useState('');
  useEffect(() => { act('swap.options', { duty_id: x.id }, { quiet: true }).then((r) => setList(r === true ? [] : r), (e) => { setErr(e.message); setList([]); }); }, []); // eslint-disable-line
  const send = async (to: Id, other?: Id) => { if (await act('swap.request', { duty_id: x.id, to_person: to, other_duty_id: other, reason }, { done: 'Asked. You will hear when they answer.' })) onClose(); };
  return (
    <Modal title="Who can swap with you" onClose={onClose}>
      <p>Only people who are really free are listed. The swap counts once they agree and, if your college wants it, the exam cell approves.</p><Field label="Reason, optional"><input value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
      {!list ? <span className="spin" /> : err ? <p className="err">{err}</p> : <><input type="search" placeholder="Find a name" value={q} onChange={(e) => setQ(e.target.value)} /><ul className="list">{list.filter((o) => o.name.toLowerCase().includes(q.toLowerCase())).map((o) => <li key={o.person_id} className="stack tight"><b>{o.name} <small>{o.department}</small></b><div className="row">{o.trade.slice(0, 6).map((t: any) => <Btn small key={t.duty_id} icon="repeat" onClick={() => send(o.person_id, t.duty_id)}>Trade for {t.date}, {t.time}</Btn>)}{o.give && <Btn small kind="quiet" onClick={() => send(o.person_id)}>Ask them to take it</Btn>}</div></li>)}{!list.length && <li className="muted">Nobody is free to swap this duty.</li>}</ul></>}
    </Modal>
  );
};
const Offers = () => {
  const { offers } = useMine(), { en, act, now } = useApp();
  return <>{offers.map((o) => { const x = en.duty.get(o.duty_id), s = x && en.session.get(x.session_id); return <article key={o.id} className="panel duty" style={{ ['--c' as any]: 'var(--accent)' }}><div className="big">Can you take a duty?</div><p>{x && s ? `${en.dutyName(x.duty_key)}, ${sessionName(s)}, ${en.place(x)}.` : 'A colleague cannot come. See the notification for the details.'} Please answer within {Math.max(1, Math.round((Date.parse(o.expires_at) - Date.parse(now.iso)) / 60000))} minutes.</p><div className="row"><Btn kind="main" onClick={() => act('offer.answer', { offer_id: o.id, accept: true }, { done: 'Thank you. The duty is yours.' })}>Yes, I can</Btn><Btn onClick={() => act('offer.answer', { offer_id: o.id, accept: false }, { done: 'Thank you for answering' })}>No</Btn></div></article>; })}</>;
};
const Asks = () => {
  const { asks } = useMine(), { en, act, data } = useApp();
  return <>{asks.map((w) => { const n = data.notices.find((x) => x.kind === 'swap' && x.title.startsWith(en.person.get(w.from_person)?.name ?? '~')), mine = w.other_duty_id ? en.duty.get(w.other_duty_id) : null; return <article key={w.id} className="panel duty" style={{ ['--c' as any]: 'var(--accent)' }}><div className="big">{en.person.get(w.from_person)?.name} asks to swap</div><p>{n?.body} {mine ? `In return they take yours on ${sessionName(en.session.get(mine.session_id)!)}.` : 'They ask you to take it over.'} {w.reason && `Reason: ${w.reason}`}</p><div className="row"><Btn kind="main" onClick={() => act('swap.answer', { swap_id: w.id, accept: true }, { done: 'You agreed' })}>Agree</Btn><Btn onClick={() => act('swap.answer', { swap_id: w.id, accept: false }, { done: 'You said no' })}>No, sorry</Btn></div></article>; })}</>;
};
const Share = () => {
  const { all } = useMine(), { en } = useApp(), n = all.reduce((s, x) => s + en.pointsFor(x), 0), done = all.filter((x) => ['present', 'late'].includes(x.attendance ?? '')).length;
  return <div className="panel"><h3>Your share so far</h3><div className="figures"><div><b>{all.length}</b><span>duties</span></div><div><b>{round(n)}</b><span>points</span></div><div><b>{done}</b><span>attended</span></div></div>{!!all.length && <><br /><Bar value={done} max={all.length} tone="ok" /></>}</div>;
};
const NEXT = (n: number) => <Empty icon="calendar-check" title="No duties waiting for you">{n ? 'Everything is done.' : 'You will get a notification when you are given one.'}</Empty>;
export const Home = () => {
  const { data, me, now } = useApp(), { next, all, offers, asks } = useMine(), first = me.name.split(' ')[0];
  const cards: Record<string, () => React.ReactNode> = {
    next: () => (next[0] ? <DutyCard x={next[0]} big /> : <div className="panel">{NEXT(all.length)}</div>), offers: () => !!offers.length && <Offers />, swaps: () => !!asks.length && <Asks />, share: () => <Share />,
    upcoming: () => next.length > 1 && <div className="panel"><h3>After that</h3><DutyList l={next.slice(1, 6)} /></div>, notice: () => data.settings.general.team_note && <div className="panel"><h3>From the exam cell</h3><p style={{ whiteSpace: 'pre-line' }}>{data.settings.general.team_note}</p></div>,
    notices: () => !!data.notices.length && <div className="panel"><h3>Latest notifications</h3><ul className="list">{data.notices.slice(0, 5).map((n) => <li key={n.id}><b>{n.title}</b><br />{n.body}<br /><small>{ago(n.created_at, now.iso)}</small></li>)}</ul></div>,
  };
  if (!me.person_id) return <Page title="My home"><div className="panel"><Empty icon="user" title="This login is not linked to a staff record">Ask the exam cell to link it on the Logins page.</Empty></div></Page>;
  return <Page title={`Hello, ${first}`}><div className="stack" style={{ maxWidth: 640 }}>{data.settings.app_home.filter((c: any) => c.on).map((c: any) => { const card = cards[c.key]?.(); return card ? <div key={c.key} className="stack">{card}</div> : null; })}</div></Page>;
};
const DutyList = ({ l }: { l: Duty[] }) => { const { en } = useApp(); return <ul className="list">{l.map((x) => { const s = en.session.get(x.session_id)!, st = dutyState(x); return <li key={x.id} className="row"><div className="t"><b>{sessionName(s)}</b><small>{span(s)}, {en.dutyName(x.duty_key)}, {en.place(x)}</small></div><Badge tone={st.tone}>{st.label}</Badge></li>; })}</ul>; };
/** A calendar file any phone or Google Calendar can open. */
const ics = (l: Duty[], en: any): string => ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Exam Duty//EN', ...l.flatMap((x) => { const s = en.session.get(x.session_id), z = (d: string, t: string) => d.replace(/-/g, '') + 'T' + t.replace(':', '') + '00'; return ['BEGIN:VEVENT', `UID:${x.id}@exam-duty`, `DTSTAMP:${new Date().toISOString().replace(/[-:]|\.\d+/g, '')}`, `DTSTART:${z(s.date, hhmm(en.reportTime(x)))}`, `DTEND:${z(s.date, hhmm(en.window(x).b))}`, `SUMMARY:${en.dutyName(x.duty_key)}, ${en.place(x)}`.replace(/,/g, '\\,'), `DESCRIPTION:${en.exam.get(x.exam_id)?.name}`, 'END:VEVENT']; }), 'END:VCALENDAR'].join('\r\n');
export const MyDuties = () => {
  const { next, past, offers, asks } = useMine(), { en } = useApp();
  return <Page title="My duties" tools={!!next.length && <Btn icon="calendar-days" onClick={async () => (await import('../lib/excel.ts')).download('exam-duties.ics', new Blob([ics(next, en)], { type: 'text/calendar' }))}>Add to calendar</Btn>}><div className="stack" style={{ maxWidth: 640 }}>{!!offers.length && <Offers />}{!!asks.length && <Asks />}{next.map((x) => <DutyCard key={x.id} x={x} />)}{!next.length && <div className="panel">{NEXT(past.length)}</div>}{!!past.length && <div className="panel"><h3>Done</h3><DutyList l={past} /></div>}</div></Page>;
};

const LV: Record<string, { tone: Tone; label: string }> = { requested: { tone: 'hi', label: 'Waiting' }, approved: { tone: 'ok', label: 'Approved' }, rejected: { tone: 'bad', label: 'Not approved' }, cancelled: { tone: 'mute', label: 'Cancelled' } };
export const LeaveRow = ({ a, name }: { a: Absence; name?: string }) => {
  const { data, act, me, can } = useApp(), k = data.settings.leave_kinds.find((x: any) => x.key === a.kind)?.name ?? a.kind;
  return <li className="row"><div className="t"><b>{name ? name + ', ' : ''}{niceDate(a.from_date)}{a.to_date !== a.from_date && ` to ${niceDate(a.to_date)}`}{a.from_time && `, ${niceTime(a.from_time)} to ${niceTime(a.to_time!)}`}</b><small>{k}{a.reason && `. ${a.reason}`}{a.decide_note && `. Note: ${a.decide_note}`}</small></div><Badge tone={LV[a.status].tone}>{LV[a.status].label}</Badge>{['requested', 'approved'].includes(a.status) && (a.person_id === me.person_id || can('leave.decide')) && <Btn small kind="quiet" onClick={async () => { if (await ask({ title: 'Cancel this entry?', yes: 'Yes, cancel it', danger: true })) act('leave.cancel', { leave_id: a.id }, { done: 'Cancelled' }); }}>Cancel</Btn>}</li>;
};
export const LeaveForm = ({ person, onClose }: { person?: Id; onClose: () => void }) => {
  const { data, act, now, say } = useApp(), list = data.settings.leave_kinds, [f, setF] = useState<any>({ kind: list[0]?.key, from_date: now.date, to_date: now.date, from_time: '', to_time: '', reason: '', ref: '' }), on = (k: string) => ({ value: f[k], onChange: (e: any) => setF({ ...f, [k]: e.target.value, ...(k === 'from_date' && f.to_date < e.target.value ? { to_date: e.target.value } : {}) }) }), kind = list.find((x: any) => x.key === f.kind);
  const go = async () => { const r = await act('leave.request', { ...f, person_id: person }); if (r) { say(r.status === 'approved' ? (r.clashes.length ? `Saved. ${r.clashes.length} published duties now need a replacement.` : 'Saved') : 'Sent for approval'); onClose(); } };
  return (
    <Modal title={person ? 'Add leave or outside duty' : 'Ask for leave'} onClose={onClose} foot={<><Btn onClick={onClose}>Close</Btn><Btn kind="main" onClick={go}>{person || kind?.category === 'preference' ? 'Save' : 'Send request'}</Btn></>}>
      <Field label="Kind"><Sel value={f.kind} set={(v) => setF({ ...f, kind: v })} options={list.map((x: any) => [x.key, x.name])} /></Field>
      <div className="cols"><Field label="From"><input type="date" {...on('from_date')} /></Field><Field label="To"><input type="date" min={f.from_date} {...on('to_date')} /></Field><Field label="From time" help="Leave empty for the whole day."><input type="time" {...on('from_time')} /></Field><Field label="To time"><input type="time" {...on('to_time')} /></Field></div>
      <Field label="Reason"><textarea {...on('reason')} /></Field>{kind?.category !== 'preference' && <Field label="Order or certificate number, optional"><input {...on('ref')} /></Field>}
    </Modal>
  );
};
export const MyLeave = () => {
  const { data, me, act, en } = useApp(), [open, setOpen] = useState(false), l = data.absences.filter((a) => a.person_id === me.person_id).sort((a, b) => b.from_date.localeCompare(a.from_date)), p = en.person.get(me.person_id ?? ''), [v, setV] = useState({ avoid_days: p?.prefs?.avoid_days ?? [], avoid_sessions: p?.prefs?.avoid_sessions ?? [] }), names = [...new Set([...data.settings.general.sessions.map((s: any) => s.label), ...data.sessions.map((s) => s.label)])].filter(Boolean) as string[];
  return <Page title="My leave" tools={<Btn kind="main" icon="plus" onClick={() => setOpen(true)}>Ask for leave</Btn>}><div className="split"><div className="panel"><ul className="list">{l.map((a) => <LeaveRow key={a.id} a={a} />)}</ul>{!l.length && <Empty icon="plane" title="No leave yet">Ask here and the right people are told.</Empty>}</div>
    <div className="panel stack"><h3>Days you would rather avoid</h3><p className="muted">A wish, not a promise. Auto-fill respects it when it can.</p><Chips value={v.avoid_days} set={(x) => setV({ ...v, avoid_days: x })} options={DAYS.slice(0, 6).map((d, i) => [i + 1, d.slice(0, 3)])} /><Chips value={v.avoid_sessions} set={(x) => setV({ ...v, avoid_sessions: x })} options={names.map((n) => [n, n])} /><Btn onClick={() => act('prefs.save', v, { done: 'Saved' })}>Save wishes</Btn></div></div>{open && <LeaveForm onClose={() => setOpen(false)} />}</Page>;
};
export const MySwaps = () => {
  const { data, me, en, act } = useApp(), { asks } = useMine(), l = data.swaps.filter((s) => s.from_person === me.person_id || s.to_person === me.person_id).sort((a, b) => (b.created_at ?? '').localeCompare(a.created_at ?? ''));
  const ST: Record<string, [Tone, string]> = { requested: ['hi', 'Waiting for an answer'], accepted: ['info', 'Waiting for the exam cell'], approved: ['ok', 'Done'], rejected: ['bad', 'Not possible'], cancelled: ['mute', 'Cancelled'] };
  return <Page title="My swaps" sub="To swap, open a duty and choose Swap."><div className="stack" style={{ maxWidth: 720 }}>{!!asks.length && <Asks />}<div className="panel"><ul className="list">{l.map((w) => <li key={w.id} className="row"><div className="t"><b>{w.from_person === me.person_id ? `You asked ${en.person.get(w.to_person)?.name}` : `${en.person.get(w.from_person)?.name} asked you`}</b><small>{[w.duty_id, w.other_duty_id].map((i) => i && en.duty.get(i)).filter(Boolean).map((x: any) => sessionName(en.session.get(x.session_id)!)).join(' and ')}{w.reason && `. ${w.reason}`}{w.decide_note && `. Note: ${w.decide_note}`}</small></div><Badge tone={ST[w.status][0]}>{ST[w.status][1]}</Badge>{w.from_person === me.person_id && ['requested', 'accepted'].includes(w.status) && <Btn small kind="quiet" onClick={() => act('swap.cancel', { swap_id: w.id }, { done: 'Cancelled' })}>Cancel</Btn>}</li>)}</ul>{!l.length && <Empty icon="repeat" title="No swaps yet" />}</div></div></Page>;
};
