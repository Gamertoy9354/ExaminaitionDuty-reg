import { Component, useEffect, useId, useMemo, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors } from '@dnd-kit/core';
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  Bell, BookOpen, Building2, CalendarCheck, CalendarDays, ChartColumn, Check, ChevronDown, ChevronLeft, ChevronRight, CircleAlert, CircleCheck, CircleHelp, ClipboardList, Clock, Coffee, Copy, Download, Eraser, Eye, EyeOff, FileSpreadsheet, FileText, Flag,
  GraduationCap, GripVertical, Hand, History, House, Inbox, Info, Kanban, KeyRound, LayoutDashboard, Library, Link, ListChecks, LogOut, Mail, MapPin, Megaphone, Menu, Moon, Palette, Pencil, Phone, Pin, PinOff, Plane, Plus, Printer, Radio, RefreshCw,
  Repeat, RotateCcw, Search, Send, Settings, Shield, Shuffle, SlidersHorizontal, Smartphone, Star, Sun, Trash2, Upload, User, UserCheck, UserPlus, Users, UserX, WandSparkles, X, type LucideIcon,
} from 'lucide-react';

export const ICONS: Record<string, LucideIcon> = {
  bell: Bell, 'book-open': BookOpen, building: Building2, 'calendar-check': CalendarCheck, 'calendar-days': CalendarDays, 'chart-column': ChartColumn, check: Check, down: ChevronDown, left: ChevronLeft, right: ChevronRight, alert: CircleAlert, ok: CircleCheck, help: CircleHelp,
  'clipboard-list': ClipboardList, clock: Clock, coffee: Coffee, copy: Copy, download: Download, eraser: Eraser, eye: Eye, 'eye-off': EyeOff, excel: FileSpreadsheet, file: FileText, flag: Flag, graduation: GraduationCap, grip: GripVertical, hand: Hand, history: History, house: House, inbox: Inbox, info: Info,
  kanban: Kanban, 'key-round': KeyRound, 'layout-dashboard': LayoutDashboard, library: Library, link: Link, checklist: ListChecks, out: LogOut, mail: Mail, map: MapPin, megaphone: Megaphone, menu: Menu, moon: Moon, palette: Palette, edit: Pencil, phone: Phone, pin: Pin, unpin: PinOff, plane: Plane, plus: Plus,
  print: Printer, radio: Radio, refresh: RefreshCw, repeat: Repeat, undo: RotateCcw, search: Search, send: Send, settings: Settings, shield: Shield, shuffle: Shuffle, 'sliders-horizontal': SlidersHorizontal, smartphone: Smartphone, star: Star, sun: Sun, trash: Trash2, upload: Upload, user: User,
  'user-check': UserCheck, 'user-plus': UserPlus, users: Users, 'user-x': UserX, wand: WandSparkles, x: X,
};
/** Icons an admin can choose for menu items and pages. */
export const MENU_ICONS = ['layout-dashboard', 'clipboard-list', 'kanban', 'radio', 'inbox', 'users', 'calendar-days', 'library', 'sliders-horizontal', 'chart-column', 'megaphone', 'palette', 'key-round', 'history', 'house', 'calendar-check', 'plane', 'repeat', 'bell', 'book-open', 'building', 'clock', 'file', 'flag', 'graduation', 'info', 'link', 'checklist', 'map', 'shield', 'star', 'smartphone', 'coffee', 'user-check'];
export const Icon = ({ n, size = 18 }: { n: string; size?: number }) => { const I = ICONS[n] ?? Info; return <I size={size} strokeWidth={1.9} aria-hidden />; };

export const Btn = ({ icon, kind = 'plain', small, busy, children, className = '', ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { icon?: string; kind?: 'main' | 'plain' | 'quiet' | 'danger'; small?: boolean; busy?: boolean }) => (
  <button type="button" {...p} disabled={p.disabled || busy} className={`btn ${kind}${small ? ' small' : ''}${children ? '' : ' only'} ${className}`}>
    {busy ? <span className="spin" /> : icon && <Icon n={icon} size={small ? 15 : 17} />}{children}
  </button>
);
export const Field = ({ label, help, children, wide }: { label: string; help?: ReactNode; children: ReactNode; wide?: boolean }) => (
  <label className={'field' + (wide ? ' wide' : '')}><span className="lab">{label}</span>{children}{help && <span className="help">{help}</span>}</label>
);
export const Text = ({ value, set, ...p }: { value: any; set: (v: string) => void } & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value'>) => <input {...p} value={value ?? ''} onChange={(e) => set(e.target.value)} />;
export const Num = ({ value, set, ...p }: { value: any; set: (v: number | null) => void } & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value'>) => <input {...p} type="number" inputMode="decimal" value={value ?? ''} onChange={(e) => set(e.target.value === '' ? null : +e.target.value)} />;
export const Sel = ({ value, set, options, empty, ...p }: { value: any; set: (v: string) => void; options: [string, string][]; empty?: string } & Omit<React.SelectHTMLAttributes<HTMLSelectElement>, 'value'>) => (
  <select {...p} value={value ?? ''} onChange={(e) => set(e.target.value)}>{empty !== undefined && <option value="">{empty}</option>}{options.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
);
export const Switch = ({ on, set, label, disabled }: { on: boolean; set: (v: boolean) => void; label: string; disabled?: boolean }) => (
  <button type="button" role="switch" aria-checked={on} disabled={disabled} className={'switch' + (on ? ' on' : '')} onClick={() => set(!on)}><i /><span>{label}</span></button>
);
export const Seg = <T extends string>({ value, set, options, label }: { value: T; set: (v: T) => void; options: [T, ReactNode][]; label?: string }) => (
  <div className="seg" role="radiogroup" aria-label={label}>{options.map(([k, l]) => <button type="button" key={k} role="radio" aria-checked={k === value} className={k === value ? 'on' : ''} data-k={k} onClick={() => set(k)}>{l}</button>)}</div>
);
export const Tabs = <T extends string>({ value, set, options }: { value: T; set: (v: T) => void; options: [T, string, number?][] }) => (
  <div className="tabs" role="tablist">{options.map(([k, l, n]) => <button type="button" key={k} role="tab" aria-selected={k === value} className={k === value ? 'on' : ''} onClick={() => set(k)}>{l}{!!n && <b>{n}</b>}</button>)}</div>
);
export type Tone = 'ok' | 'warn' | 'bad' | 'info' | 'mute' | 'hi';
export const Badge = ({ tone = 'mute', children, icon }: { tone?: Tone; children: ReactNode; icon?: string }) => <span className={'badge ' + tone}>{icon && <Icon n={icon} size={12} />}{children}</span>;
export const Empty = ({ icon = 'info', title, children, action }: { icon?: string; title: string; children?: ReactNode; action?: ReactNode }) => (
  <div className="empty"><Icon n={icon} size={26} /><b>{title}</b>{children && <p>{children}</p>}{action}</div>
);
export const Bar = ({ value, max, tone }: { value: number; max: number; tone?: Tone }) => <span className={'bar ' + (tone ?? '')}><i style={{ width: `${max ? Math.min(100, (value / max) * 100) : 0}%` }} /></span>;

export const Modal = ({ title, onClose, children, foot, size = 'mid', side }: { title: ReactNode; onClose: () => void; children: ReactNode; foot?: ReactNode; size?: 'small' | 'mid' | 'wide'; side?: boolean }) => {
  const ref = useRef<HTMLDialogElement>(null), id = useId();
  useEffect(() => { const d = ref.current!; if (!d.open) d.showModal(); return () => d.close(); }, []);
  return createPortal(
    <dialog ref={ref} aria-labelledby={id} className={`modal ${size}${side ? ' side' : ''}`} onCancel={(e) => { e.preventDefault(); onClose(); }} onMouseDown={(e) => { if (e.target === ref.current) onClose(); }}>
      <div className="sheet">
        <header><h2 id={id}>{title}</h2><Btn icon="x" kind="quiet" aria-label="Close" onClick={onClose} /></header>
        <div className="body">{children}</div>
        {foot && <footer>{foot}</footer>}
      </div>
    </dialog>, document.body);
};

/* One place that asks questions, so any code can do: if (await ask({...})) */
type Ask = { title: string; text?: ReactNode; yes?: string; danger?: boolean; input?: { label: string; required?: boolean; value?: string } };
let openAsk: ((a: Ask & { done: (v: any) => void }) => void) | null = null;
export const ask = (a: Ask): Promise<any> => new Promise((done) => openAsk!({ ...a, done }));
export const AskHost = () => {
  const [q, setQ] = useState<(Ask & { done: (v: any) => void }) | null>(null), [v, setV] = useState('');
  openAsk = (a) => { setV(a.input?.value ?? ''); setQ(a); };
  if (!q) return null;
  const end = (r: any) => { setQ(null); q.done(r); };
  const ok = !q.input?.required || v.trim();
  return (
    <Modal title={q.title} size="small" onClose={() => end(q.input ? null : false)} foot={<><Btn onClick={() => end(q.input ? null : false)}>Cancel</Btn><Btn kind={q.danger ? 'danger' : 'main'} disabled={!ok} onClick={() => end(q.input ? v.trim() : true)}>{q.yes ?? 'Yes'}</Btn></>}>
      {q.text && <div className="prose">{q.text}</div>}
      {q.input && <Field label={q.input.label}><input autoFocus value={v} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && ok) end(v.trim()); }} /></Field>}
    </Modal>
  );
};

export type Option = { id: string; label: string; sub?: string; tone?: Tone; off?: boolean };
/** Search box with a list under it. */
export const Pick = ({ value, set, options, placeholder = 'Search', autoFocus, clear }: { value: string | null | undefined; set: (id: string | null) => void; options: Option[]; placeholder?: string; autoFocus?: boolean; clear?: boolean }) => {
  const [q, setQ] = useState<string | null>(null), [i, setI] = useState(0), box = useRef<HTMLDivElement>(null);
  const cur = options.find((o) => o.id === value);
  const list = useMemo(() => { const w = (q ?? '').toLowerCase().split(/\s+/).filter(Boolean); return options.filter((o) => w.every((x) => (o.label + ' ' + (o.sub ?? '')).toLowerCase().includes(x))).slice(0, 60); }, [q, options]);
  const take = (o?: Option) => { if (o && !o.off) { set(o.id); setQ(null); (document.activeElement as HTMLElement)?.blur(); } };
  return (
    <div className="pick" ref={box} onBlur={(e) => { if (!box.current?.contains(e.relatedTarget)) setQ(null); }}>
      <input role="combobox" aria-expanded={q !== null} autoFocus={autoFocus} placeholder={cur ? cur.label : placeholder} value={q ?? cur?.label ?? ''} onFocus={() => { setQ(''); setI(0); }} onChange={(e) => { setQ(e.target.value); setI(0); }}
        onKeyDown={(e) => { if (e.key === 'ArrowDown') { e.preventDefault(); setI(Math.min(i + 1, list.length - 1)); } else if (e.key === 'ArrowUp') { e.preventDefault(); setI(Math.max(0, i - 1)); } else if (e.key === 'Enter') { e.preventDefault(); take(list[i]); } else if (e.key === 'Escape') { e.stopPropagation(); setQ(null); } }} />
      {clear && value && q === null && <button type="button" className="clr" aria-label="Clear" onClick={() => set(null)}>×</button>}
      {q !== null && <ul role="listbox">{list.map((o, n) => <li key={o.id} role="option" aria-selected={n === i} aria-disabled={o.off} className={(n === i ? 'on ' : '') + (o.off ? 'off ' : '') + (o.tone ?? '')} onMouseDown={(e) => { e.preventDefault(); take(o); }}><span>{o.label}</span>{o.sub && <small>{o.sub}</small>}</li>)}{!list.length && <li className="none">Nothing matches</li>}</ul>}
    </div>
  );
};
export const Chips = ({ value, set, options }: { value: (string | number)[]; set: (v: any[]) => void; options: [string | number, string][] }) => (
  <div className="chips">{options.map(([k, l]) => { const on = value?.includes(k); return <button type="button" key={k} aria-pressed={on} className={on ? 'on' : ''} onClick={() => set(on ? value.filter((x) => x !== k) : [...(value ?? []), k])}>{l}</button>; })}</div>
);
export const MultiPick = ({ value, set, options, placeholder }: { value: string[]; set: (v: string[]) => void; options: Option[]; placeholder?: string }) => (
  <div className="multi">{(value ?? []).map((id) => <span key={id} className="tag">{options.find((o) => o.id === id)?.label ?? 'Removed'}<button type="button" aria-label="Remove" onClick={() => set(value.filter((x) => x !== id))}>×</button></span>)}<Pick value={null} set={(id) => id && set([...(value ?? []), id])} options={options.filter((o) => !value?.includes(o.id))} placeholder={placeholder ?? 'Add'} /></div>
);

const SortRow = ({ id, children }: { id: string; children: ReactNode }) => {
  const s = useSortable({ id });
  return <li ref={s.setNodeRef} style={{ transform: CSS.Translate.toString(s.transform), transition: s.transition }} className={s.isDragging ? 'dragging' : ''}><button type="button" className="grip" aria-label="Drag to reorder" {...s.attributes} {...s.listeners}><Icon n="grip" /></button>{children}</li>;
};
/** Any list the admin can put in order by dragging, or with the keyboard. */
export const SortList = <T,>({ items, set, id, children }: { items: T[]; set: (v: T[]) => void; id: (x: T) => string; children: (x: T, i: number) => ReactNode }) => {
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const ids = items.map(id);
  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={({ active, over }) => { if (over && active.id !== over.id) set(arrayMove(items, ids.indexOf(String(active.id)), ids.indexOf(String(over.id)))); }}>
      <SortableContext items={ids} strategy={verticalListSortingStrategy}><ul className="sortlist">{items.map((x, i) => <SortRow key={id(x)} id={id(x)}>{children(x, i)}</SortRow>)}</ul></SortableContext>
    </DndContext>
  );
};
/** If one page has a fault, say so there and keep the menu working. */
export class Guard extends Component<{ children: ReactNode }, { err: string | null }> {
  state = { err: null as string | null };
  static getDerivedStateFromError(e: any) { return { err: String(e?.message ?? e) }; }
  render() { return this.state.err === null ? this.props.children : <div className="panel"><Empty icon="alert" title="This page could not be shown" action={<Btn kind="main" onClick={() => location.reload()}>Load it again</Btn>}>{/dynamically imported module|Importing a module/i.test(this.state.err) ? 'A newer version is available. Load the page again.' : `Your data is safe. If it happens again, note this message: ${this.state.err}`}</Empty></div>; }
}
export const Page = ({ title, sub, tools, children }: { title: ReactNode; sub?: ReactNode; tools?: ReactNode; children: ReactNode }) => (
  <><div className="pagehead"><div><h1>{title}</h1>{sub && <p>{sub}</p>}</div>{tools && <div className="tools">{tools}</div>}</div>{children}</>
);
export const useLocal = <T,>(key: string, start: T): [T, (v: T) => void] => {
  const [v, set] = useState<T>(() => { try { return JSON.parse(localStorage.getItem('exam-duty:' + key)!) ?? start; } catch { return start; } });
  return [v, (x) => { set(x); try { localStorage.setItem('exam-duty:' + key, JSON.stringify(x)); } catch { /* private window */ } }];
};
export const slug = (s: string): string => s.toLowerCase().trim().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 30) || 'item';
export const uniqueKey = (name: string, used: string[]): string => { const b = slug(name); let k = b, i = 2; while (used.includes(k)) k = `${b}_${i++}`; return k; };
