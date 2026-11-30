import type { ImportRow } from './engine';

/** Splits CSV text into rows of cells, handling quoted fields with commas, quotes and newlines. */
export function splitCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;
  const src = text.replace(/^﻿/, '');
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"' && src[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') inQuotes = false;
      else cell += ch;
    } else if (ch === '"') inQuotes = true;
    else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += ch;
  }
  if (cell !== '' || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

const HEADERS: Record<string, keyof Omit<ImportRow, 'line'>> = {
  name: 'fullName',
  'full name': 'fullName',
  email: 'email',
  'email address': 'email',
  phone: 'phone',
  mobile: 'phone',
  credits: 'credits',
  balance: 'credits',
  expiry: 'expiresAt',
  'expiry date': 'expiresAt',
  expires: 'expiresAt',
};

/** Accepts dd/mm/yyyy or yyyy-mm-dd. Returns end of that day (UK time is close enough at 23:59 UTC), or undefined if invalid. */
export function parseUkDate(v: string): string | null | undefined {
  const s = v.trim();
  if (!s) return null;
  let y: number, m: number, d: number;
  let match = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  if (match) [d, m, y] = [Number(match[1]), Number(match[2]), Number(match[3])];
  else if ((match = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/))) [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  else return undefined;
  const date = new Date(Date.UTC(y, m - 1, d, 23, 59, 0));
  if (date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return undefined;
  return date.toISOString();
}

export function parseCustomerCsv(text: string): { rows: ImportRow[]; errors: { line: number; message: string }[] } {
  const all = splitCsv(text);
  const errors: { line: number; message: string }[] = [];
  const rows: ImportRow[] = [];
  const headerIdx = all.findIndex((r) => r.some((c) => c.trim() !== ''));
  if (headerIdx === -1) return { rows, errors: [{ line: 1, message: 'The file is empty' }] };

  const cols = all[headerIdx].map((h) => HEADERS[h.trim().toLowerCase()]);
  if (!cols.includes('fullName')) return { rows, errors: [{ line: headerIdx + 1, message: 'Missing a "name" column' }] };

  for (let i = headerIdx + 1; i < all.length; i++) {
    const line = i + 1;
    const cells = all[i];
    if (cells.every((c) => c.trim() === '')) continue;
    const get = (k: keyof Omit<ImportRow, 'line'>) => {
      const idx = cols.indexOf(k);
      return idx === -1 ? '' : (cells[idx] ?? '').trim();
    };
    const fullName = get('fullName');
    if (!fullName) {
      errors.push({ line, message: 'Name is missing' });
      continue;
    }
    const creditsRaw = get('credits');
    const credits = creditsRaw === '' ? 0 : Number(creditsRaw);
    if (!Number.isInteger(credits) || credits < 0) {
      errors.push({ line, message: `Credits "${creditsRaw}" is not a whole number` });
      continue;
    }
    const expiresAt = parseUkDate(get('expiresAt'));
    if (expiresAt === undefined) {
      errors.push({ line, message: `Expiry "${get('expiresAt')}" is not a date (use dd/mm/yyyy)` });
      continue;
    }
    rows.push({ line, fullName, email: get('email'), phone: get('phone'), credits, expiresAt });
  }
  return { rows, errors };
}
