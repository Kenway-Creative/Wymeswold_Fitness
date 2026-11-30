// Sample data for demo mode. Everything is relative to "now" so the timetable always looks current.
import * as e from '../domain/engine';
import { emptyDb, Db } from '../domain/types';

export const DEMO_ADMIN_EMAIL = 'owner@wymeswoldfitness.demo';
export const DEMO_CUSTOMER_EMAIL = 'sarah@example.com';

const NAMES = [
  ['Sarah Jones', DEMO_CUSTOMER_EMAIL],
  ['Tom Baxter', 'tom.baxter@example.com'],
  ['Priya Patel', 'priya@example.com'],
  ['Mark Ellis', 'mark.ellis@example.com'],
  ['Lucy Hart', 'lucy.hart@example.com'],
  ['James Moore', 'jmoore@example.com'],
  ['Hannah Clarke', 'hannahc@example.com'],
  ['Dave Wilson', ''],
  ['Emma Shaw', 'emma.shaw@example.com'],
  ['Chris Allen', 'chris.allen@example.com'],
  ['Jenny Ford', ''],
  ['Rob Turner', 'rob.t@example.com'],
];

function at(base: Date, dayOffset: number, h: number, m: number) {
  const d = new Date(base);
  d.setDate(d.getDate() + dayOffset);
  d.setHours(h, m, 0, 0);
  return d;
}

export function buildSeed(now = new Date()): Db {
  let db = emptyDb();
  const past = new Date(now.getTime() - 21 * 86400_000);
  db = e.createCustomer(db, { fullName: 'Owner (Demo)', email: DEMO_ADMIN_EMAIL, phone: '', role: 'admin', userId: 'demo-admin' }, past);
  const admin = db.profiles[0].id;
  NAMES.forEach(([name, email], i) => {
    db = e.createCustomer(db, { fullName: name, email, phone: i % 3 === 0 ? '07700 900' + String(100 + i) : '', userId: email ? `demo-${i}` : null }, past);
  });
  const customers = db.profiles.filter((p) => p.role === 'customer');

  // Starting balances, set 14 days ago, expiring in about 2.5 months.
  const granted = new Date(now.getTime() - 14 * 86400_000);
  const expiry = new Date(granted.getTime() + 90 * 86400_000).toISOString();
  customers.forEach((c, i) => {
    const qty = [8, 4, 8, 4, 1, 8, 4, 4, 8, 1, 4, 8][i];
    db = e.addCredits(db, { customerIds: [c.id], quantity: qty, expiresAt: expiry, reason: 'purchase', note: qty === 8 ? '8-session block' : qty === 4 ? '4-session block' : 'Pay As You Go', actorId: admin, packageId: qty === 8 ? 'pkg-8' : qty === 4 ? 'pkg-4' : 'pkg-payg' }, granted);
  });

  // Weekly slots: Monday and Wednesday 18:30, Saturday 09:00. One week back, three weeks ahead.
  const monday = new Date(now);
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7) - 7);
  const slots: [number, number, number, string][] = [
    [0, 18, 30, 'Evening Bootcamp'],
    [2, 18, 30, 'Evening Bootcamp'],
    [5, 9, 0, 'Saturday Bootcamp'],
  ];
  for (const [day, h, m, title] of slots) {
    db = e.createSessions(db, { template: { title, startsAt: at(monday, day, h, m).toISOString(), durationMinutes: 45, location: 'Wymeswold Playing Field', capacity: 14, notes: '' }, weeks: 4 }, past);
  }
  db.sessions.sort((a, b) => a.startsAt.localeCompare(b.startsAt));

  // Bookings: past sessions get bookings and attendance; the next few sessions get some bookings.
  const bookAt = new Date(now.getTime() - 10 * 86400_000);
  const pastSessions = db.sessions.filter((s) => new Date(s.startsAt) < now);
  const nextSessions = db.sessions.filter((s) => new Date(s.startsAt) >= now).slice(0, 4);
  pastSessions.forEach((s, si) => {
    customers.slice(0, 6 + (si % 3)).forEach((c, ci) => {
      if (e.balance(db, c.id, bookAt) < 1) return;
      db = e.bookSession(db, { customerId: c.id, sessionId: s.id, actorId: c.id }, new Date(Math.min(bookAt.getTime(), new Date(s.startsAt).getTime() - 3600_000)));
      const b = db.bookings.at(-1)!;
      db = e.markAttendance(db, { bookingId: b.id, attendance: (ci + si) % 7 === 3 ? 'absent' : 'attended' });
    });
  });
  nextSessions.forEach((s, si) => {
    const who = si === 0 ? customers.slice(1, 14) : customers.slice(si, si + 5);
    who.forEach((c) => {
      if (e.balance(db, c.id, now) < 1) return;
      db = e.bookSession(db, { customerId: c.id, sessionId: s.id, actorId: c.id }, new Date(now.getTime() - 86400_000));
    });
  });

  // One pending bank transfer request.
  db = e.requestPurchase(db, { customerId: customers[4].id, packageId: 'pkg-4' }, new Date(now.getTime() - 3600_000));
  db.settings.bank = { accountName: 'Wymeswold Fitness', sortCode: '12-34-56', accountNumber: '12345678', referenceHint: 'Your full name' };
  return db;
}
