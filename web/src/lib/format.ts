import { niceDate, niceTime } from '../../../core/time.ts';
import type { Session, Duty, Issue } from '../../../core/types.ts';
import type { Tone } from './ui.tsx';

export const ago = (at: string | undefined, now: string): string => {
  if (!at) return '';
  const m = Math.round((Date.parse(now) - Date.parse(at)) / 60000);
  return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.floor(m / 60)} h ago` : niceDate(new Date(at).toISOString().slice(0, 10));
};
export const when = (at: string): string => new Date(at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
export const span = (s: Session): string => `${niceTime(s.start_time)} to ${niceTime(s.end_time)}`;
export const sessionName = (s: Session): string => `${niceDate(s.date)}, ${s.label || niceTime(s.start_time)}`;
export const byTime = (a: Session, b: Session): number => (a.date + a.start_time).localeCompare(b.date + b.start_time);
export const initials = (n: string): string => n.split(/\s+/).filter((x) => /^[A-Za-z\u0A80-\u0AFF\u0900-\u097F]/.test(x)).map((x) => x[0]).slice(0, 2).join('').toUpperCase();
export const LEVEL: Record<string, { tone: Tone; label: string }> = { ok: { tone: 'ok', label: 'Free' }, off: { tone: 'ok', label: 'Free' }, prefer: { tone: 'ok', label: 'Free' }, warn: { tone: 'warn', label: 'Possible' }, approval: { tone: 'hi', label: 'Needs a reason' }, block: { tone: 'bad', label: 'Not available' } };
export const STATUS: Record<string, { tone: Tone; label: string }> = { open: { tone: 'mute', label: 'Empty' }, assigned: { tone: 'info', label: 'Not confirmed' }, confirmed: { tone: 'ok', label: 'Confirmed' }, declined: { tone: 'bad', label: 'Cannot come' }, present: { tone: 'ok', label: 'Present' }, late: { tone: 'warn', label: 'Late' }, absent: { tone: 'bad', label: 'Absent' } };
export const dutyState = (x: Duty) => STATUS[x.attendance ?? x.status];
export const EXAM: Record<string, { tone: Tone; label: string }> = { draft: { tone: 'mute', label: 'Draft' }, review: { tone: 'hi', label: 'Waiting for sign-off' }, published: { tone: 'ok', label: 'Published' }, closed: { tone: 'info', label: 'Closed' }, archived: { tone: 'mute', label: 'Archived' } };
export const texts = (l: Issue[]): string => l.map((i) => i.text).join('; ');
export { niceDate, niceTime };
