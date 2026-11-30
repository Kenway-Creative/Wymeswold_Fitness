import { describe, expect, it } from 'vitest';
import { parseCustomerCsv } from './csv';
import { importCustomers, balance } from './engine';
import { emptyDb } from './types';

describe('parseCustomerCsv', () => {
  it('handles header case, blank lines, quoted commas and bad rows', () => {
    const csv = [
      'Name,EMAIL,Phone,Credits,Expiry Date',
      '"Smith, Jo",jo@example.com,07700 900000,4,31/01/2027',
      '',
      'Sam Lee,,,,',
      'Bad Credits,b@example.com,,two,',
      'Bad Date,d@example.com,,1,31/02/2027',
      'Iso Date,i@example.com,,2,2027-03-01',
    ].join('\r\n');
    const { rows, errors } = parseCustomerCsv(csv);
    expect(rows.map((r) => r.fullName)).toEqual(['Smith, Jo', 'Sam Lee', 'Iso Date']);
    expect(rows[0]).toMatchObject({ email: 'jo@example.com', credits: 4, expiresAt: '2027-01-31T23:59:00.000Z' });
    expect(rows[1]).toMatchObject({ credits: 0, expiresAt: null });
    expect(errors).toEqual([
      { line: 5, message: expect.stringMatching(/whole number/) },
      { line: 6, message: expect.stringMatching(/not a date/) },
    ]);
  });

  it('reports a missing name column', () => {
    expect(parseCustomerCsv('email,credits\na@b.com,2').errors[0].message).toMatch(/name/);
  });
});

describe('importCustomers', () => {
  it('creates customers, matches existing emails and adds import lots', () => {
    const now = new Date('2026-12-01T09:00:00Z');
    const { rows } = parseCustomerCsv('name,email,credits\nJo,jo@example.com,3\nJo Again,JO@example.com,1\nNo Email,,0');
    const { db, created, updated } = importCustomers(emptyDb(), rows, 'admin', now);
    expect(created).toBe(2);
    expect(updated).toBe(1);
    const jo = db.profiles.find((p) => p.email === 'jo@example.com')!;
    expect(balance(db, jo.id, now)).toBe(4);
    expect(db.txns.every((t) => t.reason === 'import')).toBe(true);
  });
});
