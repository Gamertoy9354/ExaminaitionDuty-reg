import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { Navigate, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { PAGES } from '../../core/defaults.ts';
import { useApp } from './lib/app.tsx';
import { demoAs, resetDemo, setDemoAs } from './lib/backend.ts';
import { Btn, Guard, Icon, Pick } from './lib/ui.tsx';
import { ago } from './lib/format.ts';

const V: Record<string, any> = {
  dashboard: lazy(() => import('./pages/Dashboard.tsx')), exams: lazy(() => import('./pages/Exams.tsx')), board: lazy(() => import('./pages/Board.tsx')), live: lazy(() => import('./pages/Live.tsx')),
  requests: lazy(() => import('./pages/Requests.tsx')), people: lazy(() => import('./pages/People.tsx')), timetable: lazy(() => import('./pages/Timetable.tsx')), records: lazy(() => import('./pages/Records.tsx')),
  rules: lazy(() => import('./pages/Rules.tsx')), reports: lazy(() => import('./pages/Reports.tsx')), messages: lazy(() => import('./pages/Messages.tsx')), customise: lazy(() => import('./pages/Customise.tsx')),
  accounts: lazy(() => import('./pages/Accounts.tsx')), history: lazy(() => import('./pages/History.tsx')),
  home: lazy(() => import('./pages/Mine.tsx').then((m) => ({ default: m.Home }))), myduties: lazy(() => import('./pages/Mine.tsx').then((m) => ({ default: m.MyDuties }))), myleave: lazy(() => import('./pages/Mine.tsx').then((m) => ({ default: m.MyLeave }))), myswaps: lazy(() => import('./pages/Mine.tsx').then((m) => ({ default: m.MySwaps }))),
};
const Custom = lazy(() => import('./pages/Dashboard.tsx').then((m) => ({ default: m.CustomPage })));
const FONTS: Record<string, () => Promise<any>> = {
  'Anek Latin': () => import('@fontsource-variable/anek-latin/wdth.css'), Hind: () => Promise.all([import('@fontsource/hind/400.css'), import('@fontsource/hind/600.css')]), Mukta: () => Promise.all([import('@fontsource/mukta/400.css'), import('@fontsource/mukta/600.css')]),
  'Atkinson Hyperlegible': () => Promise.all([import('@fontsource/atkinson-hyperlegible/400.css'), import('@fontsource/atkinson-hyperlegible/700.css')]), System: async () => {},
};
export const FONT_NAMES = Object.keys(FONTS);

/** Black or white, whichever reads better on a colour. */
export const onColor = (hex: string): string => { const n = parseInt(hex.replace('#', ''), 16), f = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; const l = 0.2126 * f(n >> 16) + 0.7152 * f((n >> 8) & 255) + 0.0722 * f(n & 255); return l > 0.4 ? '#10142b' : '#ffffff'; };

const useTheme = () => {
  const { data } = useApp(), t = data.settings.theme;
  useEffect(() => {
    const r = document.documentElement, s = r.style, dark = matchMedia('(prefers-color-scheme: dark)');
    const go = () => { r.dataset.mode = t.mode === 'auto' ? (dark.matches ? 'dark' : 'light') : t.mode; };
    go(); dark.addEventListener('change', go);
    s.setProperty('--brand', t.brand); s.setProperty('--on-brand', onColor(t.brand)); s.setProperty('--accent', t.accent); s.setProperty('--hi', t.highlight); s.setProperty('--on-hi', onColor(t.highlight)); s.setProperty('--radius', `${t.radius}px`);
    r.dataset.density = t.density;
    FONTS[t.font]?.(); s.setProperty('--font', t.font === 'System' ? 'system-ui' : t.font === 'Anek Latin' ? "'Anek Latin Variable'" : `'${t.font}'`);
    return () => dark.removeEventListener('change', go);
  }, [t]);
  useEffect(() => { document.title = data.settings.general.app_name || 'Exam Duty'; }, [data.settings.general.app_name]);
};

export const usePages = () => {
  const { data, can, L, me } = useApp();
  return useMemo(() => {
    const def = new Map(PAGES.map((p) => [p[0], p])), own = new Map((data.settings.pages ?? []).map((p: any) => ['page:' + p.key, p]));
    const nav = [...data.settings.nav, ...[...own.keys()].filter((k) => !data.settings.nav.some((n: any) => n.key === k)).map((key) => ({ key }))];
    return nav.flatMap((n: any) => {
      const c: any = own.get(n.key);
      if (c) return n.hidden || (c.roles?.length && me.role !== 'controller' && !c.roles.includes(me.role)) ? [] : [{ key: n.key, path: '/page/' + c.key, name: n.name || c.name, icon: n.icon || c.icon || 'file' }];
      const p = def.get(n.key);
      if (!p || !can(p[3])) return [];
      const name = n.name || (n.key === 'people' ? L('people') : n.key === 'exams' ? L('exams') : p[1]);
      return [{ key: n.key, path: '/' + n.key, name, icon: n.icon || p[2], hidden: n.hidden }];
    });
  }, [data.settings, can, L, me]);
};

const Bell_ = () => {
  const { data, be, reload, now } = useApp(), [open, setOpen] = useState(false), nav = useNavigate();
  const fresh = data.notices.filter((n) => !n.read_at), nowAt = now.iso;
  useEffect(() => { if (!open) return; const f = (e: MouseEvent) => { if (!(e.target as HTMLElement).closest('.bell')) setOpen(false); }; document.addEventListener('click', f); return () => document.removeEventListener('click', f); }, [open]);
  return (
    <div className="bell">
      <Btn kind="quiet" icon="bell" aria-label={`Notifications, ${fresh.length} unread`} aria-expanded={open} onClick={() => setOpen(!open)} />{!!fresh.length && <b>{fresh.length > 99 ? '99+' : fresh.length}</b>}
      {open && <div className="drop"><header><b>Notifications</b>{!!fresh.length && <Btn small kind="quiet" onClick={async () => { await be.read(fresh.map((n) => n.id)); reload(); }}>Mark all read</Btn>}</header>
        <ul>{data.notices.slice(0, 40).map((n) => <li key={n.id} className={n.read_at ? '' : 'new'}><button onClick={async () => { setOpen(false); if (!n.read_at) { be.read([n.id]).then(reload); } nav(target(n)); }}><b>{n.title}</b><span>{n.body}</span><small>{ago(n.created_at, nowAt)}</small></button></li>)}{!data.notices.length && <li className="none">Nothing yet.</li>}</ul></div>}
    </div>
  );
};
const target = (n: any): string => (n.profile_id ? (n.data?.leave_id || n.data?.swap_id ? '/requests' : n.data?.exam_id && n.data?.duty_id ? `/board?exam=${n.data.exam_id}&duty=${n.data.duty_id}` : n.kind === 'noshow' ? '/live' : n.data?.exam_id ? `/board?exam=${n.data.exam_id}` : '/dashboard') : n.kind === 'swap' ? '/myswaps' : n.data?.leave_id ? '/myleave' : '/myduties');

const DemoBar = () => {
  const { data, me, en } = useApp(), all = useMemo(() => data.profiles, [data.profiles]);
  const names: Record<string, string> = Object.fromEntries(Object.entries(data.settings.roles).map(([k, v]: any) => [k, v.name]));
  return (
    <div className="demobar"><Icon n="eye" size={15} /><span>Demo. See it as</span>
      <Pick value={me.id} set={(id) => { if (id) { setDemoAs(id); location.href = '/'; } }} options={all.map((p) => ({ id: p.id, label: p.name, sub: `${names[p.role] ?? p.role}${p.person_id ? ', ' + (en.dept.get(en.person.get(p.person_id)?.department_id ?? '')?.code ?? '') : ''}` }))} />
      <Btn small kind="quiet" onClick={() => { resetDemo(); setDemoAs('controller'); location.href = '/'; }}>Start again</Btn></div>
  );
};

export const Shell = () => {
  useTheme();
  const app = useApp(), { data, me, be, leave, busy } = app, pages = usePages(), [open, setOpen] = useState(false), loc = useLocation();
  useEffect(() => { setOpen(false); document.querySelector('main.main')?.scrollTo(0, 0); }, [loc.pathname]);
  const g = data.settings.general, home = me.person_id && !app.can('duties.view') ? '/home' : pages.find((p: any) => !p.hidden)?.path ?? '/home', top = data.settings.theme.nav === 'top';
  const pending = app.can('requests|leave.decide') ? data.swaps.filter((s) => s.status === 'accepted').length + data.absences.filter((a) => a.status === 'requested').length : 0;
  return (
    <div className={'shell ' + (top ? 'top' : 'left')}>
      <a className="skip" href="#main">Skip to content</a>
      <header className="appbar">
        <Btn className="burger" kind="quiet" icon="menu" aria-label="Menu" aria-expanded={open} onClick={() => setOpen(!open)} />
        <div className="brand">{/^https:\/\/|^data:image\//.test(g.logo) ? <img src={g.logo} alt="" /> : <img src="/favicon.svg" alt="" />}<div><b>{g.app_name}</b><small>{data.college.name}</small></div></div>
        {busy && <span className="spin" aria-label="Working" />}<span className="grow" />
        <Bell_ />
        <div className="who"><div><b>{me.name}</b><small>{data.settings.roles[me.role]?.name ?? me.role}</small></div><Btn kind="quiet" icon="out" aria-label="Sign out" onClick={leave} /></div>
      </header>
      {open && <div className="veil" onClick={() => setOpen(false)} />}
      <nav className={'nav' + (open ? ' open' : '')} aria-label="Main">{pages.filter((p: any) => !p.hidden).map((p: any) => <NavLink key={p.key} to={p.path}><Icon n={p.icon} /><span>{p.name}</span>{p.key === 'requests' && !!pending && <b>{pending}</b>}</NavLink>)}</nav>
      <main className="main" id="main" tabIndex={-1}>
        {be.demo && <DemoBar />}{g.notice && <div className="notice"><Icon n="megaphone" size={16} />{g.notice}</div>}
        <Guard key={loc.pathname}><Suspense fallback={<div className="splash"><span className="spin big" /></div>}>
          <Routes>
            {pages.filter((p: any) => V[p.key]).map((p: any) => { const X = V[p.key]; return <Route key={p.key} path={p.path + '/*'} element={<X />} />; })}
            <Route path="/page/:key" element={<Custom />} /><Route path="*" element={<Navigate to={home} replace />} />
          </Routes>
        </Suspense></Guard>
      </main>
    </div>
  );
};
