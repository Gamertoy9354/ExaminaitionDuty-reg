/** Excel in and out. Loaded only when somebody needs it. */
export const readSheet = async (file: File): Promise<any[][]> => {
  if (/\.csv$/i.test(file.name)) return parseCsv(await file.text());
  const { default: read } = await import('read-excel-file/browser');
  const rows: any = await read(file);
  // Newer versions return a list of sheets, older ones the rows of the first sheet.
  return (rows[0]?.data ?? rows) as any[][];
};
export const parseCsv = (t: string): string[][] => {
  const out: string[][] = [[]]; let cell = '', q = false;
  t = t.replace(/^\uFEFF/, '');
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c === '"') { if (t[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; continue; }
    if (c === '"') q = true;
    else if (c === ',') { out.at(-1)!.push(cell); cell = ''; } else if (c === '\n') { out.at(-1)!.push(cell); cell = ''; out.push([]); } else if (c !== '\r') cell += c;
  }
  out.at(-1)!.push(cell);
  return out.filter((r) => r.some((x) => x.trim()));
};
export const download = (name: string, blob: Blob): void => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
};
export const writeSheet = async (name: string, head: string[], rows: (string | number | null | undefined)[][]): Promise<void> => {
  const { default: write } = await import('write-excel-file/browser');
  const data: any = [head.map((value) => ({ value, fontWeight: 'bold' })), ...rows.map((r) => r.map((value) => (value === null || value === undefined || value === '' ? null : { value, type: typeof value === 'number' ? Number : String })))];
  const columns = head.map((h, i) => ({ width: Math.min(45, Math.max(h.length + 2, ...rows.slice(0, 300).map((r) => String(r[i] ?? '').length + 2))) }));
  const out: any = await (write as any)(data, { columns });
  download(name + '.xlsx', out instanceof Blob ? out : await out.toBlob());
};
/** A leading = + - or @ would run as a formula when someone opens the file, so it is quoted. */
export const csv = (head: string[], rows: any[][]): Blob => new Blob(['\uFEFF' + [head, ...rows].map((r) => r.map((x) => { let s = String(x ?? ''); if (/^[=+\-@\t]/.test(s)) s = "'" + s; return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }).join(',')).join('\r\n')], { type: 'text/csv' });
