// Dates are 'YYYY-MM-DD' and times 'HH:MM' in the college's own time zone.
// Keeping them as plain strings avoids every "shifted by one day" time zone bug.

export type Now = { date: string; time: string; iso: string };

export const mins = (t: string): number => {
  const [h, m] = t.split(':');
  return +h * 60 + +m;
};

export const hhmm = (n: number): string => {
  const x = ((n % 1440) + 1440) % 1440;
  return `${String(Math.floor(x / 60)).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}`;
};

export const cut = (t?: string | null): string => (t ? t.slice(0, 5) : '');

export const addDays = (d: string, n: number): string => {
  const x = new Date(d + 'T00:00:00Z');
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
};

export const daysBetween = (a: string, b: string): number =>
  Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000);

/** 1 = Monday ... 7 = Sunday */
export const dow = (d: string): number => ((new Date(d + 'T00:00:00Z').getUTCDay() + 6) % 7) + 1;

export const weekStart = (d: string): string => addDays(d, 1 - dow(d));

export const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export const dayName = (d: string): string => DAYS[dow(d) - 1];
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Thu 11 Mar */
export const niceDate = (d: string, year = false): string =>
  `${dayName(d).slice(0, 3)} ${+d.slice(8, 10)} ${MON[+d.slice(5, 7) - 1]}${year ? ' ' + d.slice(0, 4) : ''}`;

/** 2:30 pm */
export const niceTime = (t: string): string => {
  const m = mins(t);
  const h = Math.floor(m / 60);
  return `${((h + 11) % 12) + 1}:${String(m % 60).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;
};

export const localNow = (tz: string, at: Date = new Date()): Now => {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).formatToParts(at).map((x) => [x.type, x.value]),
  );
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}`, iso: at.toISOString() };
};

/** Minutes from now until the given local date and time. Negative once it has passed. */
export const minutesUntil = (now: Now, date: string, time: string): number =>
  daysBetween(now.date, date) * 1440 + mins(time) - mins(now.time);

export const overlap = (a1: number, a2: number, b1: number, b2: number): boolean => a1 < b2 && b1 < a2;
