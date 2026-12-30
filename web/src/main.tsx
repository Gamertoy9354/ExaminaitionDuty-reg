import { StrictMode, useCallback, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import type { Data } from '../../core/types.ts';
import { demo, live, sb, type Backend, type Me } from './lib/backend.ts';
import { AppProvider } from './lib/app.tsx';
import { AskHost, Btn, Guard } from './lib/ui.tsx';
import { Shell } from './Shell.tsx';
import { NewPassword, SignIn } from './SignIn.tsx';
import './styles.css';

const Root = () => {
  const [be, setBe] = useState<Backend | null>(() => (localStorage.getItem('exam-duty-mode') === 'demo' ? demo() : null));
  const [first, setFirst] = useState<{ data: Data; me: Me } | null>(null), [state, setState] = useState<'load' | 'in' | 'out' | 'none' | 'error'>('load'), [msg, setMsg] = useState('');
  const leave = useCallback(async () => {
    const d = localStorage.getItem('exam-duty-mode') === 'demo';
    localStorage.removeItem('exam-duty-mode');
    if (!d) await sb().auth.signOut({ scope: 'local' });
    setBe(null); setFirst(null); setState('out');
  }, []);
  const enter = useCallback(async (b: Backend) => {
    setState('load');
    try { const r = await b.load(); if (r) { setBe(b); setFirst(r); setState('in'); } else { const { data } = await sb().auth.getSession(); setState(data.session ? 'none' : 'out'); } } catch (e: any) { setMsg(e.message); setState('error'); }
  }, []);
  useEffect(() => { enter(be ?? live()); }, []); // eslint-disable-line

  if (state === 'load') return <div className="splash"><span className="spin big" /><p>{localStorage.getItem('exam-duty-mode') === 'demo' ? 'Preparing the demo college' : 'Opening'}</p></div>;
  if (state === 'error') return <div className="splash"><p>{msg}</p><Btn kind="main" onClick={() => enter(be ?? live())}>Try again</Btn><Btn kind="quiet" onClick={leave}>Back to sign in</Btn></div>;
  if (state === 'none') return <div className="splash"><p>This login has no access yet. Ask the exam cell to give it a role.</p><Btn onClick={leave}>Sign out</Btn></div>;
  if (state === 'out' || !be || !first) return <SignIn onLive={() => enter(live())} onDemo={() => { localStorage.setItem('exam-duty-mode', 'demo'); enter(demo()); }} />;
  if (first.me.must_change) return <NewPassword done={() => enter(live())} />;
  return <AppProvider key={first.me.id} be={be} first={first} leave={leave}><Shell /><AskHost /></AppProvider>;
};
createRoot(document.getElementById('root')!).render(<StrictMode><BrowserRouter><Guard><Root /></Guard></BrowserRouter></StrictMode>);
