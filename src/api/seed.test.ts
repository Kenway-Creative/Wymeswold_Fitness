import { describe, expect, it } from 'vitest';
import { buildSeed } from './seed';
import { balance } from '../domain/engine';

describe('demo seed', () => {
  it('builds a consistent sample database', () => {
    const now = new Date();
    const db = buildSeed(now);
    expect(db.profiles.filter((p) => p.role === 'admin')).toHaveLength(1);
    expect(db.sessions.length).toBe(12);
    expect(db.bookings.length).toBeGreaterThan(10);
    for (const p of db.profiles) {
      const fromLedger = db.txns.filter((t) => t.customerId === p.id).reduce((s, t) => s + t.change, 0);
      expect(fromLedger).toBe(balance(db, p.id, now));
    }
  });
});
