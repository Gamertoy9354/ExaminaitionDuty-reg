import { useCallback, useEffect, useState } from 'react';
import { useApp } from '../lib/app.tsx';
import type { HistoryRow } from '../lib/backend.ts';
import { ask, Badge, Btn, Empty, Page, Sel } from '../lib/ui.tsx';
import { when } from '../lib/format.ts';

const NAMES: Record<string, string> = { departments: 'Department', designations: 'Designation', people: 'Faculty', profiles: 'Login', logins: 'Login', settings: 'Setting', subjects: 'Subject', groups: 'Class', rooms: 'Room', timetable: 'Timetable', holidays: 'Holiday', absences: 'Leave', relations: 'Relative', exams: 'Exam', sessions: 'Session', papers: 'Paper', blocks: 'Block', duties: 'Duty', rules: 'Rule', swaps: 'Swap', covers: 'Class cover' };
/** Lists an admin edits directly. Anything else changes only through its own page, so it cannot be put back from here. */
const BACK = new Set(['departments', 'designations', 'people', 'subjects', 'groups', 'rooms', 'timetable', 'holidays', 'relations', 'rules', 'papers']);
export default function History() {
  const { be, data, en, save, setting, say } = useApp(), [t, setT] = useState(''), [rows, setRows] = useState<HistoryRow[] | null>(null), [more, setMore] = useState(true);
  const load = useCallback(async (before?: number | string) => { try { const r = await be.history({ table: t || undefined, before, limit: 50 }); setRows((o) => (before ? [...(o ?? []), ...r] : r)); setMore(r.length === 50); } catch (e: any) { say(e.message, { bad: true }); } }, [be, t, say]);
  useEffect(() => { setRows(null); load(); }, [load]);
  const nice = (k: string, v: any): string => (v === null || v === undefined || v === '' ? 'empty' : k.endsWith('person_id') || ['from_person', 'to_person'].includes(k) ? en.person.get(v)?.name ?? 'someone removed' : k === 'department_id' ? en.dept.get(v)?.name ?? '?' : k === 'designation_id' ? en.desig.get(v)?.name ?? '?' : typeof v === 'object' ? JSON.stringify(v).slice(0, 90) : String(v).slice(0, 90));
  const title = (r: HistoryRow) => { const x: any = { ...(r.before ?? {}), ...(r.after ?? {}) }, list = (data as any)[r.tbl], cur = Array.isArray(list) ? list.find((q: any) => q.id === r.row_id) : undefined; if (r.tbl === 'duties') { const d: any = cur ?? x, s = en.session.get(d.session_id); return `${en.dutyName(d.duty_key ?? '')}${s ? `, ${s.date} ${s.label}` : ''}`; } return x.name ?? cur?.name ?? x.title ?? cur?.title ?? x.label ?? cur?.label ?? x.key ?? cur?.key ?? x.code ?? x.email ?? ''; };
  const back = async (r: HistoryRow) => {
    if (!await ask({ title: 'Put this back?', text: r.action === 'delete' ? 'The deleted record is added again.' : 'The earlier values replace the current ones.', yes: 'Put back' })) return;
    if (r.tbl === 'settings') { await setting(r.before.key, r.before.value, 'Put back'); } else { const { college_id: _c, ...v } = r.before; await save(r.tbl, [{ ...v, id: r.row_id }], 'Put back'); }
    load();
  };
  return (
    <Page title="History" sub="Every change, who made it, and what it was before." tools={<Sel style={{ width: 'auto' }} aria-label="Show" value={t} set={setT} empty="Everything" options={Object.entries(NAMES).filter(([k]) => k !== 'profiles')} />}>
      <div className="panel">{!rows ? <span className="spin" /> : <ul className="list">{rows.map((r) => { const keys = r.action === 'update' ? Object.keys(r.after ?? {}).filter((k) => !['assigned_at', 'confirmed_at', 'key'].includes(k)) : [], can_ = r.before && (BACK.has(r.tbl) || (r.tbl === 'settings' && r.before.key)) && (r.action === 'delete' || r.action === 'update'); return <li key={r.id} className="row top"><div className="t"><b>{NAMES[r.tbl] ?? r.tbl}</b> {title(r)} <Badge tone={r.action === 'delete' ? 'bad' : r.action === 'insert' ? 'ok' : 'info'}>{r.action === 'insert' ? 'added' : r.action === 'delete' ? 'deleted' : r.action === 'update' ? 'changed' : r.action}</Badge>{keys.slice(0, 5).map((k) => <small key={k}>{k.replace(/_id$/, '').replace(/_/g, ' ')}: {nice(k, r.before?.[k])} → {nice(k, r.after?.[k])}</small>)}<small>{r.actor_name}, {when(r.at)}</small></div>{can_ && <Btn small icon="undo" onClick={() => back(r)}>Put back</Btn>}</li>; })}</ul>}{rows && !rows.length && <Empty icon="history" title="No changes yet" />}{rows && more && !!rows.length && <Btn onClick={() => load(rows.at(-1)!.id)}>Show older</Btn>}</div>
    </Page>
  );
}
