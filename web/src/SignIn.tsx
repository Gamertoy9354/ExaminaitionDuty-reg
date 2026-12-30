import '@fontsource-variable/anek-latin/wdth.css';
import { useEffect, useState } from 'react';
import { callApi, sb } from './lib/backend.ts';
import { Btn, Field } from './lib/ui.tsx';

const Frame = ({ children }: { children: React.ReactNode }) => (
  <main className="signin">
    <section className="chart" aria-hidden>
      {[['A-101', 'N. Parmar', 'ok'], ['A-102', 'H. Joshi', 'ok'], ['A-103', 'R. Mistry', 'hi'], ['A-104', 'M. Rana', 'ok'], ['A-105', 'on leave', 'bad'], ['A-106', 'D. Vyas', 'ok'], ['Reliever', 'K. Gamit', 'ok'], ['Standby', 'J. Trivedi', 'hi']].map(([a, b, c]) => <div key={a} className={c}><b>{a}</b><span>{b}</span></div>)}
    </section>
    <section className="card">{children}</section>
  </main>
);

export const SignIn = ({ onLive, onDemo }: { onLive: () => void; onDemo: () => void }) => {
  const [mode, setMode] = useState<'in' | 'setup'>('in'), [fresh, setFresh] = useState(false), [busy, setBusy] = useState(false), [err, setErr] = useState('');
  const [f, setF] = useState({ email: '', password: '', name: '', code: '' });
  useEffect(() => { sb().rpc('setup_needed').then(({ data }) => { if (data === true) { setFresh(true); setMode('setup'); } }); }, []);
  const go = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setErr('');
    try {
      if (mode === 'setup') await callApi('setup', f);
      const { error } = await sb().auth.signInWithPassword({ email: f.email.trim(), password: f.password });
      if (error) throw new Error(/invalid/i.test(error.message) ? 'The email or password is not right.' : /banned/i.test(error.message) ? 'This login has been switched off.' : error.message);
      onLive();
    } catch (x: any) { setErr(x.message); } finally { setBusy(false); }
  };
  const on = (k: keyof typeof f) => ({ value: f[k], onChange: (e: any) => setF({ ...f, [k]: e.target.value }), required: true });
  return (
    <Frame>
      <h1>{mode === 'setup' ? 'Set up the exam cell' : 'Exam Duty'}</h1>
      <p>{mode === 'setup' ? 'Nobody is in charge yet. Create the first exam controller login with the setup code you were given.' : 'Sign in with the login the exam cell gave you.'}</p>
      <form onSubmit={go}>
        {mode === 'setup' && <><Field label="Setup code"><input autoComplete="off" {...on('code')} /></Field><Field label="Your name"><input autoComplete="name" {...on('name')} /></Field></>}
        <Field label="Email"><input type="email" autoComplete="username" {...on('email')} /></Field>
        <Field label="Password" help={mode === 'setup' ? 'At least 10 characters.' : undefined}><input type="password" minLength={mode === 'setup' ? 10 : undefined} autoComplete={mode === 'setup' ? 'new-password' : 'current-password'} {...on('password')} /></Field>
        {err && <p className="err" role="alert">{err}</p>}
        <Btn type="submit" kind="main" busy={busy}>{mode === 'setup' ? 'Create login and open' : 'Sign in'}</Btn>
      </form>
      {mode === 'in' && <p className="help">Forgot your password? The exam cell can give you a new one.</p>}
      {fresh && <Btn kind="quiet" onClick={() => setMode(mode === 'in' ? 'setup' : 'in')}>{mode === 'in' ? 'First-time setup' : 'I already have a login'}</Btn>}
      <div className="or"><Btn icon="eye" onClick={onDemo}>Try the demo college</Btn><p className="help">Invented people, saved only in this browser.</p></div>
    </Frame>
  );
};

export const NewPassword = ({ done }: { done: () => void }) => {
  const [a, setA] = useState(''), [b, setB] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const go = async (e: React.FormEvent) => {
    e.preventDefault();
    if (a !== b) return setErr('The two passwords are different.');
    setBusy(true);
    const { error } = await sb().auth.updateUser({ password: a });
    if (error) { setErr(error.message); setBusy(false); return; }
    try { await callApi('account.changed'); done(); } catch (x: any) { setErr(x.message); setBusy(false); }
  };
  return (
    <Frame><h1>Choose your own password</h1><p>The one you were given works only once.</p>
      <form onSubmit={go}>
        <Field label="New password" help="At least 10 characters."><input type="password" minLength={10} autoComplete="new-password" required value={a} onChange={(e) => setA(e.target.value)} /></Field>
        <Field label="Type it again"><input type="password" autoComplete="new-password" required value={b} onChange={(e) => setB(e.target.value)} /></Field>
        {err && <p className="err" role="alert">{err}</p>}<Btn type="submit" kind="main" busy={busy}>Save and continue</Btn>
      </form></Frame>
  );
};
