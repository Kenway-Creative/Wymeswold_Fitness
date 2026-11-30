import { describe, expect, it } from 'vitest';
import { emptyDb, Db } from './types';
import * as e from './engine';

const NOW = new Date('2026-12-01T09:00:00Z');
const hours = (h: number) => new Date(NOW.getTime() + h * 3600_000).toISOString();
const ADMIN = 'admin-1';

function setup(): { db: Db; cust: string; sess: string } {
  let db = emptyDb();
  db = e.createCustomer(db, { fullName: 'Amy Test', email: 'amy@example.com', phone: '' }, NOW);
  const cust = db.profiles[0].id;
  db = e.createSessions(db, { template: { title: 'Bootcamp', startsAt: hours(48), durationMinutes: 45, location: 'Field', capacity: 2, notes: '' }, weeks: 1 }, NOW);
  return { db, cust, sess: db.sessions[0].id };
}

const credit = (db: Db, cust: string, qty: number, expiresAt: string | null = null) =>
  e.addCredits(db, { customerIds: [cust], quantity: qty, expiresAt, reason: 'manual_add', note: '', actorId: ADMIN }, NOW);

describe('booking', () => {
  it('deducts one credit and records a booking txn', () => {
    let { db, cust, sess } = setup();
    db = credit(db, cust, 2);
    db = e.bookSession(db, { customerId: cust, sessionId: sess, actorId: cust }, NOW);
    expect(e.balance(db, cust, NOW)).toBe(1);
    expect(db.txns.at(-1)).toMatchObject({ change: -1, reason: 'booking' });
  });

  it('rejects with zero credits', () => {
    const { db, cust, sess } = setup();
    expect(() => e.bookSession(db, { customerId: cust, sessionId: sess, actorId: cust }, NOW)).toThrow(/credit/i);
  });

  it('rejects when full', () => {
    let { db, cust, sess } = setup();
    for (const name of ['B', 'C']) {
      db = e.createCustomer(db, { fullName: name, email: '', phone: '' }, NOW);
      const id = db.profiles.at(-1)!.id;
      db = credit(db, id, 1);
      db = e.bookSession(db, { customerId: id, sessionId: sess, actorId: id }, NOW);
    }
    db = credit(db, cust, 1);
    expect(() => e.bookSession(db, { customerId: cust, sessionId: sess, actorId: cust }, NOW)).toThrow(/full/i);
  });

  it('rejects booking the same session twice', () => {
    let { db, cust, sess } = setup();
    db = credit(db, cust, 2);
    db = e.bookSession(db, { customerId: cust, sessionId: sess, actorId: cust }, NOW);
    expect(() => e.bookSession(db, { customerId: cust, sessionId: sess, actorId: cust }, NOW)).toThrow(/already booked/i);
    expect(e.balance(db, cust, NOW)).toBe(1);
  });

  it('admin override books with no credit and flags owesCredit', () => {
    const { db: d0, cust, sess } = setup();
    const db = e.bookSession(d0, { customerId: cust, sessionId: sess, actorId: ADMIN, override: true }, NOW);
    expect(db.bookings[0]).toMatchObject({ status: 'booked', owesCredit: true, lotId: null });
    expect(db.txns.at(-1)).toMatchObject({ change: 0, reason: 'admin_override' });
  });

  it('uses the soonest-expiring lot first', () => {
    let { db, cust, sess } = setup();
    db = credit(db, cust, 1, null);
    db = credit(db, cust, 1, hours(24 * 10));
    db = e.bookSession(db, { customerId: cust, sessionId: sess, actorId: cust }, NOW);
    const soon = db.lots.find((l) => l.expiresAt)!;
    expect(soon.remaining).toBe(0);
  });

  it('rejects booking a session that has started', () => {
    let { db, cust } = setup();
    db = credit(db, cust, 1);
    db = e.createSessions(db, { template: { title: 'Past', startsAt: hours(-1), durationMinutes: 45, location: 'x', capacity: 14, notes: '' }, weeks: 1 }, NOW);
    const past = db.sessions.at(-1)!.id;
    expect(() => e.bookSession(db, { customerId: cust, sessionId: past, actorId: cust }, NOW)).toThrow(/started/i);
  });
});

describe('cancelling', () => {
  it('refunds to the same lot outside the 12 hour window', () => {
    let { db, cust, sess } = setup();
    db = credit(db, cust, 1);
    db = e.bookSession(db, { customerId: cust, sessionId: sess, actorId: cust }, NOW);
    db = e.cancelBooking(db, { bookingId: db.bookings[0].id, actorId: cust }, NOW);
    expect(db.bookings[0].status).toBe('cancelled');
    expect(db.lots).toHaveLength(1);
    expect(e.balance(db, cust, NOW)).toBe(1);
    expect(db.txns.at(-1)).toMatchObject({ change: 1, reason: 'cancellation_refund' });
  });

  it('marks late cancellation with no refund inside the window', () => {
    let { db, cust, sess } = setup();
    db = credit(db, cust, 1);
    db = e.bookSession(db, { customerId: cust, sessionId: sess, actorId: cust }, NOW);
    const later = new Date(new Date(db.sessions[0].startsAt).getTime() - 6 * 3600_000);
    db = e.cancelBooking(db, { bookingId: db.bookings[0].id, actorId: cust }, later);
    expect(db.bookings[0].status).toBe('late_cancelled');
    expect(e.balance(db, cust, later)).toBe(0);
  });

  it('refunds into a new no-expiry lot if the original lot has expired', () => {
    let { db, cust, sess } = setup();
    db = credit(db, cust, 1, hours(20));
    db = e.bookSession(db, { customerId: cust, sessionId: sess, actorId: cust }, NOW);
    const later = new Date(NOW.getTime() + 30 * 3600_000); // lot expired, still 18h before session
    db = e.cancelBooking(db, { bookingId: db.bookings[0].id, actorId: cust }, later);
    expect(db.lots).toHaveLength(2);
    expect(db.lots[1]).toMatchObject({ source: 'refund', expiresAt: null, remaining: 1 });
    expect(e.balance(db, cust, later)).toBe(1);
  });

  it('rejects a customer cancelling after the session has started', () => {
    let { db, cust, sess } = setup();
    db = credit(db, cust, 1);
    db = e.bookSession(db, { customerId: cust, sessionId: sess, actorId: cust }, NOW);
    const after = new Date(new Date(db.sessions[0].startsAt).getTime() + 60_000);
    expect(() => e.cancelBooking(db, { bookingId: db.bookings[0].id, actorId: cust }, after)).toThrow(/started/i);
  });

  it('admin removal refunds by default, or not for a no-show', () => {
    let { db, cust, sess } = setup();
    db = credit(db, cust, 2);
    db = e.bookSession(db, { customerId: cust, sessionId: sess, actorId: cust }, NOW);
    const late = new Date(new Date(db.sessions[0].startsAt).getTime() - 3600_000);
    const refunded = e.cancelBooking(db, { bookingId: db.bookings[0].id, actorId: ADMIN, byAdmin: true }, late);
    expect(e.balance(refunded, cust, late)).toBe(2);
    const kept = e.cancelBooking(db, { bookingId: db.bookings[0].id, actorId: ADMIN, byAdmin: true, refund: false }, late);
    expect(e.balance(kept, cust, late)).toBe(1);
  });

  it('cancelling a session refunds everyone', () => {
    let { db, cust, sess } = setup();
    db = credit(db, cust, 1);
    db = e.bookSession(db, { customerId: cust, sessionId: sess, actorId: cust }, NOW);
    const late = new Date(new Date(db.sessions[0].startsAt).getTime() - 3600_000);
    db = e.cancelSession(db, { sessionId: sess, actorId: ADMIN }, late);
    expect(db.sessions[0].status).toBe('cancelled');
    expect(e.balance(db, cust, late)).toBe(1);
  });
});

describe('admin credits', () => {
  it('bulk adds to several customers', () => {
    let { db, cust } = setup();
    db = e.createCustomer(db, { fullName: 'Ben', email: '', phone: '' }, NOW);
    const ben = db.profiles[1].id;
    db = e.addCredits(db, { customerIds: [cust, ben], quantity: 3, expiresAt: null, reason: 'promo', note: 'Xmas', actorId: ADMIN }, NOW);
    expect(e.balance(db, cust, NOW)).toBe(3);
    expect(e.balance(db, ben, NOW)).toBe(3);
    expect(db.lots[0].source).toBe('promo');
  });

  it('removes credits but never below zero', () => {
    let { db, cust } = setup();
    db = credit(db, cust, 2);
    expect(() => e.removeCredits(db, { customerId: cust, quantity: 3, note: '', actorId: ADMIN }, NOW)).toThrow();
    expect(e.balance(db, cust, NOW)).toBe(2);
    db = e.removeCredits(db, { customerId: cust, quantity: 2, note: 'mistake', actorId: ADMIN }, NOW);
    expect(e.balance(db, cust, NOW)).toBe(0);
  });

  it('expiry writes an expiry txn and zeroes the lot', () => {
    let { db, cust } = setup();
    db = credit(db, cust, 3, hours(1));
    const later = new Date(NOW.getTime() + 2 * 3600_000);
    db = e.expireLots(db, later);
    expect(db.lots[0].remaining).toBe(0);
    expect(db.txns.at(-1)).toMatchObject({ change: -3, reason: 'expiry' });
    expect(e.expireLots(db, later).txns).toHaveLength(db.txns.length);
  });

  it('marking a purchase paid adds credits expiring 90 days later', () => {
    let { db, cust } = setup();
    db = e.requestPurchase(db, { customerId: cust, packageId: 'pkg-4' }, NOW);
    db = e.markPurchasePaid(db, { purchaseId: db.purchases[0].id, actorId: ADMIN }, NOW);
    expect(db.purchases[0].status).toBe('paid');
    expect(e.balance(db, cust, NOW)).toBe(4);
    expect(db.lots[0].expiresAt).toBe(new Date(NOW.getTime() + 90 * 86400_000).toISOString());
    expect(() => e.markPurchasePaid(db, { purchaseId: db.purchases[0].id, actorId: ADMIN }, NOW)).toThrow();
  });
});

describe('sessions', () => {
  it('weekly repeat creates sessions 7 days apart in one series', () => {
    const db = e.createSessions(emptyDb(), { template: { title: 'Bootcamp', startsAt: hours(24), durationMinutes: 45, location: 'Field', capacity: 14, notes: '' }, weeks: 4 }, NOW);
    expect(db.sessions).toHaveLength(4);
    const gap = new Date(db.sessions[1].startsAt).getTime() - new Date(db.sessions[0].startsAt).getTime();
    expect(gap).toBe(7 * 86400_000);
    expect(new Set(db.sessions.map((s) => s.seriesId)).size).toBe(1);
  });

  it('marks attendance', () => {
    let { db, cust, sess } = setup();
    db = credit(db, cust, 1);
    db = e.bookSession(db, { customerId: cust, sessionId: sess, actorId: cust }, NOW);
    db = e.markAttendance(db, { bookingId: db.bookings[0].id, attendance: 'attended' });
    expect(db.bookings[0].attendance).toBe('attended');
  });
});

describe('customers', () => {
  it('rejects a duplicate email', () => {
    const { db } = setup();
    expect(() => e.createCustomer(db, { fullName: 'Dup', email: 'AMY@example.com', phone: '' }, NOW)).toThrow(/email/i);
  });

  it('links a new login to an existing customer by email', () => {
    const { db: d0 } = setup();
    const { db, profile } = e.linkOrCreateUser(d0, { userId: 'u-1', email: 'Amy@Example.com', fullName: 'Amy' }, NOW);
    expect(db.profiles).toHaveLength(1);
    expect(profile.userId).toBe('u-1');
  });
});
