import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Data, Id } from '../../../core/types.ts';
import { Engine } from '../../../core/engine.ts';
import { AppError, MemoryStore, run } from '../../../core/service.ts';
import { allows } from '../../../core/defaults.ts';
import { localNow, type Now } from '../../../core/time.ts';
import type { Backend, Me } from './backend.ts';

export type Toast = { id: number; text: string; bad?: boolean; undo?: () => void };
export type App = {
  be: Backend; data: Data; en: Engine; me: Me; now: Now;
  can(perm: string | null): boolean;
  /** The college's own word for something, for example "Hall" instead of "Block". */
  L(key: string): string;
  /** Run an action. Returns undefined and shows a message if it is refused. `fast` shows the result before the server answers. */
  act(action: string, payload?: any, o?: { fast?: boolean; done?: string; undo?: () => void; quiet?: boolean }): Promise<any>;
  /** Insert or change rows in a list the college manages itself. */
  save(table: string, rows: any[], done?: string): Promise<boolean>;
  remove(table: string, ids: Id[], done?: string): Promise<boolean>;
  setting(key: string, value: any, done?: string): Promise<boolean>;
  /** Try settings on screen without saving them. */
  preview(s: Record<string, any> | null): void;
  reload(): Promise<void>; say(text: string, o?: { bad?: boolean; undo?: () => void }): void; busy: boolean; leave(): void;
};
const C = createContext<App>(null as any);
export const useApp = (): App => useContext(C);
export const newId = (): Id => crypto.randomUUID();

export const AppProvider = ({ be, first, leave, children }: { be: Backend; first: { data: Data; me: Me }; leave: () => void; children: ReactNode }) => {
  const [raw, setRaw] = useState(first), [look, preview] = useState<Record<string, any> | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]), [busy, setBusy] = useState(0), [now, setNow] = useState(() => localNow(first.data.settings.general.timezone));
  const latest = useRef(raw); latest.current = raw;
  const data = useMemo(() => (look ? { ...raw.data, settings: { ...raw.data.settings, ...look } } : raw.data), [raw, look]);
  const en = useMemo(() => new Engine(data), [data]);

  const say = useCallback((text: string, o: { bad?: boolean; undo?: () => void } = {}) => {
    const id = Math.random();
    setToasts((t) => [...t.slice(-2), { id, text, ...o }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), o.bad ? 9000 : 5000);
  }, []);
  const fetching = useRef(0), pending = useRef(0), queue = useRef<Promise<any>>(Promise.resolve());
  const reload = useCallback(async () => {
    const n = ++fetching.current;
    try { const r = await be.load(); if (n !== fetching.current) return; if (r) setRaw(r); else leave(); } catch (e: any) { say(e.message, { bad: true }); }
  }, [be, leave, say]);
  useEffect(() => be.watch(reload), [be, reload]);
  useEffect(() => { const t = setInterval(() => setNow(localNow(latest.current.data.settings.general.timezone)), 20000); return () => clearInterval(t); }, []);

  const app = useMemo<App>(() => {
    const work = async (f: () => Promise<any>, done?: string): Promise<boolean> => {
      setBusy((b) => b + 1);
      try { await f(); await reload(); if (done) say(done); return true; } catch (e: any) { say(e.message, { bad: true }); return false; } finally { setBusy((b) => b - 1); }
    };
    return {
      be, data, en, me: raw.me, now, busy: busy > 0, reload, say, preview, leave,
      can: (p) => (p === null ? !!raw.me.person_id : allows(data.settings, raw.me.role, p)),
      L: (k) => data.settings.labels[k] ?? k,
      async act(action, payload = {}, o = {}) {
        setBusy((b) => b + 1);
        let counted = false;
        try {
          if (o.fast) {
            pending.current++; counted = true;
            // One after another, so quick clicks build on each other instead of overwriting each other.
            const step = queue.current.then(async () => {
              const d = latest.current.data, m = new MemoryStore(d), who = latest.current.me;
              await run(m, { profile_id: who.id, role: who.role, person_id: who.person_id, name: who.name }, action, payload);
              fetching.current++; // an older load must not undo this
              setRaw(latest.current = { data: { ...m.data, notices: d.notices }, me: who });
            });
            queue.current = step.catch(() => {});
            await step;
          }
          const r = await be.act(action, payload);
          if (counted) { pending.current--; counted = false; }
          if (!o.fast) await reload(); else if (!pending.current) reload();
          if (o.done) say(o.done, { undo: o.undo });
          return r ?? true;
        } catch (e: any) {
          if (counted) pending.current--;
          if (o.fast) reload();
          if (o.quiet) throw e;
          say(e.message, { bad: true });
        } finally { setBusy((b) => b - 1); }
      },
      save: (table, rows, done) => work(async () => {
        const have = new Map(((latest.current.data as any)[table] as any[]).map((x) => [x.id, x]));
        const fresh = rows.filter((r) => !have.has(r.id));
        if (fresh.length) await be.insert(table, fresh);
        const changed = rows.filter((r) => have.has(r.id)).map((r) => { const old = have.get(r.id), v: any = {}; for (const k in r) if (JSON.stringify(old[k] ?? null) !== JSON.stringify(r[k] ?? null)) v[k] = r[k]; return [r.id, v] as const; }).filter(([, v]) => Object.keys(v).length);
        for (let i = 0; i < changed.length; i += 8) await Promise.all(changed.slice(i, i + 8).map(([id, v]) => be.update(table, id, v)));
      }, done),
      remove: (table, ids, done) => work(() => be.remove(table, ids), done),
      setting: (key, value, done) => work(() => be.setting(key, value), done),
    };
  }, [be, data, en, raw.me, now, busy, reload, say, leave]);

  return (
    <C.Provider value={app}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={'toast' + (t.bad ? ' bad' : '')}>
            <span>{t.text}</span>
            {t.undo && <button onClick={() => { t.undo!(); setToasts((l) => l.filter((x) => x.id !== t.id)); }}>Undo</button>}
            <button aria-label="Dismiss" onClick={() => setToasts((l) => l.filter((x) => x.id !== t.id))}>×</button>
          </div>
        ))}
      </div>
    </C.Provider>
  );
};
export { AppError };
