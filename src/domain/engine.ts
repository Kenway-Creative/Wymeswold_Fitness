// The credit engine: every booking and credit rule lives here as pure functions.
// Each function takes the whole Db and returns a new one, or throws EngineError.
// The Supabase SQL functions in supabase/migrations mirror these rules.
import type { Attendance, Booking, CreditLot, Db, LotSource, Profile, Session, TxnReason } from './types';

export class EngineError extends Error {}

const fail = (msg: string): never => {
  throw new EngineError(msg);
};

export const uid = (): string =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2) + Date.now().toString(36);

const iso = (d: Date) => d.toISOString();
const clone = (db: Db): Db => structuredClone(db);

// ---------- reads ----------

export const isUsable = (lot: CreditLot, now: Date) =>
  lot.remaining > 0 && (lot.expiresAt === null || new Date(lot.expiresAt) > now);

export const balance = (db: Db, customerId: string, now: Date): number =>
  db.lots.filter((l) => l.customerId === customerId && isUsable(l, now)).reduce((s, l) => s + l.remaining, 0);

/** Usable lots for a customer, soonest expiry first, no-expiry last. */
export const usableLots = (db: Db, customerId: string, now: Date): CreditLot[] =>
  db.lots
    .filter((l) => l.customerId === customerId && isUsable(l, now))
    .sort((a, b) => {
      if (a.expiresAt === b.expiresAt) return a.createdAt.localeCompare(b.createdAt);
      if (a.expiresAt === null) return 1;
      if (b.expiresAt === null) return -1;
      return a.expiresAt.localeCompare(b.expiresAt);
    });

export const bookedCount = (db: Db, sessionId: string) =>
  db.bookings.filter((b) => b.sessionId === sessionId && b.status === 'booked').length;

export const spacesLeft = (db: Db, s: Session) => Math.max(0, s.capacity - bookedCount(db, s.id));

export const hasStarted = (s: Session, now: Date) => new Date(s.startsAt) <= now;

/** Hours from now until the session starts. */
export const hoursUntil = (s: Session, now: Date) => (new Date(s.startsAt).getTime() - now.getTime()) / 3600_000;

export const canCancelWithRefund = (db: Db, s: Session, now: Date) =>
  hoursUntil(s, now) >= db.settings.cancellationWindowHours;

const findSession = (db: Db, id: string) => db.sessions.find((s) => s.id === id) ?? fail('Session not found');
const findBooking = (db: Db, id: string) => db.bookings.find((b) => b.id === id) ?? fail('Booking not found');
const findProfile = (db: Db, id: string) => db.profiles.find((p) => p.id === id) ?? fail('Customer not found');

function txn(db: Db, t: { customerId: string; lotId: string | null; change: number; reason: TxnReason; bookingId?: string | null; note?: string; actorId: string }, now: Date) {
  db.txns.push({
    id: uid(),
    customerId: t.customerId,
    lotId: t.lotId,
    change: t.change,
    reason: t.reason,
    bookingId: t.bookingId ?? null,
    note: t.note ?? '',
    createdBy: t.actorId,
    createdAt: iso(now),
  });
}

function newLot(db: Db, l: { customerId: string; quantity: number; expiresAt: string | null; source: LotSource; packageId?: string | null; note?: string; actorId: string }, now: Date): CreditLot {
  const lot: CreditLot = {
    id: uid(),
    customerId: l.customerId,
    quantity: l.quantity,
    remaining: l.quantity,
    expiresAt: l.expiresAt,
    source: l.source,
    packageId: l.packageId ?? null,
    note: l.note ?? '',
    createdBy: l.actorId,
    createdAt: iso(now),
  };
  db.lots.push(lot);
  return lot;
}

// ---------- customers ----------

const normEmail = (e: string) => e.trim().toLowerCase();

export function createCustomer(d: Db, c: { fullName: string; email: string; phone: string; emergencyContact?: string; role?: Profile['role']; userId?: string | null }, now: Date): Db {
  const db = clone(d);
  if (!c.fullName.trim()) fail('Name is required');
  const email = normEmail(c.email);
  if (email && db.profiles.some((p) => normEmail(p.email) === email)) fail('A customer with that email already exists');
  db.profiles.push({
    id: uid(),
    userId: c.userId ?? null,
    fullName: c.fullName.trim(),
    email,
    phone: c.phone.trim(),
    emergencyContact: c.emergencyContact?.trim() ?? '',
    role: c.role ?? 'customer',
    createdAt: iso(now),
  });
  return db;
}

export function updateProfile(d: Db, id: string, patch: Partial<Pick<Profile, 'fullName' | 'email' | 'phone' | 'emergencyContact'>>): Db {
  const db = clone(d);
  const p = findProfile(db, id);
  if (patch.email !== undefined) {
    const email = normEmail(patch.email);
    if (email && db.profiles.some((o) => o.id !== id && normEmail(o.email) === email)) fail('A customer with that email already exists');
    p.email = email;
  }
  if (patch.fullName !== undefined) {
    if (!patch.fullName.trim()) fail('Name is required');
    p.fullName = patch.fullName.trim();
  }
  if (patch.phone !== undefined) p.phone = patch.phone.trim();
  if (patch.emergencyContact !== undefined) p.emergencyContact = patch.emergencyContact.trim();
  return db;
}

/** On sign-up: link the login to an existing customer with that email, or create one. */
export function linkOrCreateUser(d: Db, u: { userId: string; email: string; fullName: string; phone?: string }, now: Date): { db: Db; profile: Profile } {
  const email = normEmail(u.email);
  const existing = d.profiles.find((p) => normEmail(p.email) === email);
  if (existing) {
    if (existing.userId && existing.userId !== u.userId) fail('An account with that email already exists');
    const db = clone(d);
    const p = db.profiles.find((x) => x.id === existing.id)!;
    p.userId = u.userId;
    return { db, profile: p };
  }
  const db = createCustomer(d, { fullName: u.fullName, email, phone: u.phone ?? '', userId: u.userId }, now);
  return { db, profile: db.profiles.at(-1)! };
}

// ---------- sessions ----------

export interface SessionTemplate {
  title: string;
  startsAt: string;
  durationMinutes: number;
  location: string;
  capacity: number;
  notes: string;
}

export function createSessions(d: Db, a: { template: SessionTemplate; weeks: number }, _now: Date): Db {
  const db = clone(d);
  const t = a.template;
  if (!t.title.trim()) fail('Title is required');
  if (!(t.capacity >= 1)) fail('Capacity must be at least 1');
  if (Number.isNaN(new Date(t.startsAt).getTime())) fail('Start time is invalid');
  const weeks = Math.max(1, Math.min(52, Math.floor(a.weeks)));
  const seriesId = weeks > 1 ? uid() : null;
  const start = new Date(t.startsAt).getTime();
  for (let i = 0; i < weeks; i++) {
    db.sessions.push({
      id: uid(),
      title: t.title.trim(),
      startsAt: new Date(start + i * 7 * 86400_000).toISOString(),
      durationMinutes: t.durationMinutes,
      location: t.location.trim(),
      capacity: t.capacity,
      status: 'scheduled',
      seriesId,
      notes: t.notes,
    });
  }
  return db;
}

export function updateSession(d: Db, id: string, patch: Partial<SessionTemplate>): Db {
  const db = clone(d);
  const s = findSession(db, id);
  if (patch.capacity !== undefined && patch.capacity < bookedCount(db, id)) fail('Capacity is below the number already booked');
  Object.assign(s, patch);
  return db;
}

export function cancelSession(d: Db, a: { sessionId: string; actorId: string }, now: Date): Db {
  let db = clone(d);
  const s = findSession(db, a.sessionId);
  if (s.status === 'cancelled') fail('Session is already cancelled');
  for (const b of db.bookings.filter((x) => x.sessionId === s.id && x.status === 'booked')) {
    db = cancelBooking(db, { bookingId: b.id, actorId: a.actorId, byAdmin: true, refund: true }, now);
  }
  findSession(db, a.sessionId).status = 'cancelled';
  return db;
}

// ---------- bookings ----------

export function bookSession(d: Db, a: { customerId: string; sessionId: string; actorId: string; override?: boolean }, now: Date): Db {
  const db = clone(d);
  findProfile(db, a.customerId);
  const s = findSession(db, a.sessionId);
  if (s.status === 'cancelled') fail('This session has been cancelled');
  if (hasStarted(s, now) && !a.override) fail('This session has already started');
  if (db.bookings.some((b) => b.sessionId === s.id && b.customerId === a.customerId && b.status === 'booked')) fail('Already booked onto this session');
  if (bookedCount(db, s.id) >= s.capacity && !a.override) fail('Sorry, this session is full');

  const lot = usableLots(db, a.customerId, now)[0];
  if (!lot && !a.override) fail('Not enough credits. Buy a package to book.');

  const booking: Booking = {
    id: uid(),
    sessionId: s.id,
    customerId: a.customerId,
    status: 'booked',
    attendance: 'unmarked',
    owesCredit: !lot,
    lotId: lot?.id ?? null,
    createdAt: iso(now),
    cancelledAt: null,
  };
  db.bookings.push(booking);
  if (lot) {
    lot.remaining -= 1;
    txn(db, { customerId: a.customerId, lotId: lot.id, change: -1, reason: 'booking', bookingId: booking.id, actorId: a.actorId }, now);
  } else {
    txn(db, { customerId: a.customerId, lotId: null, change: 0, reason: 'admin_override', bookingId: booking.id, note: 'Booked without a credit', actorId: a.actorId }, now);
  }
  return db;
}

/**
 * Customer cancel: the window decides the refund, and it's not allowed after the start.
 * Admin cancel (byAdmin): allowed any time, refunds unless refund === false.
 */
export function cancelBooking(d: Db, a: { bookingId: string; actorId: string; byAdmin?: boolean; refund?: boolean }, now: Date): Db {
  const db = clone(d);
  const b = findBooking(db, a.bookingId);
  if (b.status !== 'booked') fail('This booking is already cancelled');
  const s = findSession(db, b.sessionId);
  if (!a.byAdmin && hasStarted(s, now)) fail('This session has already started');

  const refund = a.byAdmin ? a.refund !== false : canCancelWithRefund(db, s, now);
  b.cancelledAt = iso(now);
  b.status = refund || a.byAdmin ? 'cancelled' : 'late_cancelled';

  if (refund && b.lotId) {
    const lot = db.lots.find((l) => l.id === b.lotId);
    const stillValid = lot && (lot.expiresAt === null || new Date(lot.expiresAt) > now);
    const target = stillValid ? lot! : newLot(db, { customerId: b.customerId, quantity: 0, expiresAt: null, source: 'refund', note: 'Refund after original credits expired', actorId: a.actorId }, now);
    target.remaining += 1;
    if (!stillValid) target.quantity = 1;
    txn(db, { customerId: b.customerId, lotId: target.id, change: 1, reason: 'cancellation_refund', bookingId: b.id, actorId: a.actorId }, now);
  }
  b.owesCredit = false;
  return db;
}

export function markAttendance(d: Db, a: { bookingId: string; attendance: Attendance }): Db {
  const db = clone(d);
  const b = findBooking(db, a.bookingId);
  if (b.status !== 'booked') fail('Only booked customers can be marked');
  b.attendance = a.attendance;
  return db;
}

// ---------- credits ----------

export function addCredits(d: Db, a: { customerIds: string[]; quantity: number; expiresAt: string | null; reason: 'manual_add' | 'promo' | 'purchase' | 'import' | 'correction'; note: string; actorId: string; packageId?: string | null }, now: Date): Db {
  const db = clone(d);
  if (!Number.isInteger(a.quantity) || a.quantity < 1) fail('Enter a whole number of credits, 1 or more');
  if (a.customerIds.length === 0) fail('Choose at least one customer');
  const source: LotSource = a.reason === 'promo' ? 'promo' : a.reason === 'purchase' ? 'purchase' : a.reason === 'import' ? 'import' : 'manual';
  for (const id of a.customerIds) {
    findProfile(db, id);
    const lot = newLot(db, { customerId: id, quantity: a.quantity, expiresAt: a.expiresAt, source, packageId: a.packageId, note: a.note, actorId: a.actorId }, now);
    txn(db, { customerId: id, lotId: lot.id, change: a.quantity, reason: a.reason, note: a.note, actorId: a.actorId }, now);
  }
  return db;
}

export function removeCredits(d: Db, a: { customerId: string; quantity: number; note: string; actorId: string }, now: Date): Db {
  const db = clone(d);
  if (!Number.isInteger(a.quantity) || a.quantity < 1) fail('Enter a whole number of credits, 1 or more');
  if (balance(db, a.customerId, now) < a.quantity) fail('They do not have that many credits');
  let left = a.quantity;
  for (const lot of usableLots(db, a.customerId, now)) {
    if (left === 0) break;
    const take = Math.min(lot.remaining, left);
    lot.remaining -= take;
    left -= take;
    txn(db, { customerId: a.customerId, lotId: lot.id, change: -take, reason: 'manual_remove', note: a.note, actorId: a.actorId }, now);
  }
  return db;
}

export function setLotExpiry(d: Db, a: { lotId: string; expiresAt: string | null }): Db {
  const db = clone(d);
  const lot = db.lots.find((l) => l.id === a.lotId) ?? fail('Credits not found');
  lot.expiresAt = a.expiresAt;
  return db;
}

/** Writes an expiry txn for any lot past its date that still has credits. */
export function expireLots(d: Db, now: Date): Db {
  const due = d.lots.filter((l) => l.remaining > 0 && l.expiresAt !== null && new Date(l.expiresAt) <= now);
  if (due.length === 0) return d;
  const db = clone(d);
  for (const l of db.lots.filter((x) => due.some((y) => y.id === x.id))) {
    txn(db, { customerId: l.customerId, lotId: l.id, change: -l.remaining, reason: 'expiry', actorId: 'system' }, now);
    l.remaining = 0;
  }
  return db;
}

// ---------- packages and purchases ----------

export function requestPurchase(d: Db, a: { customerId: string; packageId: string }, now: Date): Db {
  const db = clone(d);
  findProfile(db, a.customerId);
  const pkg = db.packages.find((p) => p.id === a.packageId && p.active) ?? fail('Package not available');
  db.purchases.push({ id: uid(), customerId: a.customerId, packageId: pkg.id, status: 'pending', createdAt: iso(now), resolvedAt: null });
  return db;
}

export function markPurchasePaid(d: Db, a: { purchaseId: string; actorId: string }, now: Date): Db {
  const db0 = clone(d);
  const p = db0.purchases.find((x) => x.id === a.purchaseId) ?? fail('Request not found');
  if (p.status !== 'pending') fail('This request has already been dealt with');
  const pkg = db0.packages.find((x) => x.id === p.packageId) ?? fail('Package not found');
  p.status = 'paid';
  p.resolvedAt = iso(now);
  const expiresAt = pkg.validityDays ? new Date(now.getTime() + pkg.validityDays * 86400_000).toISOString() : null;
  return addCredits(db0, { customerIds: [p.customerId], quantity: pkg.credits, expiresAt, reason: 'purchase', note: pkg.name, actorId: a.actorId, packageId: pkg.id }, now);
}

export function rejectPurchase(d: Db, a: { purchaseId: string }, now: Date): Db {
  const db = clone(d);
  const p = db.purchases.find((x) => x.id === a.purchaseId) ?? fail('Request not found');
  if (p.status !== 'pending') fail('This request has already been dealt with');
  p.status = 'rejected';
  p.resolvedAt = iso(now);
  return db;
}

/** Admin assigns a package directly (e.g. paid by bank transfer without a request). */
export function assignPackage(d: Db, a: { customerId: string; packageId: string; actorId: string }, now: Date): Db {
  const pkg = d.packages.find((x) => x.id === a.packageId) ?? fail('Package not found');
  const expiresAt = pkg.validityDays ? new Date(now.getTime() + pkg.validityDays * 86400_000).toISOString() : null;
  return addCredits(d, { customerIds: [a.customerId], quantity: pkg.credits, expiresAt, reason: 'purchase', note: pkg.name, actorId: a.actorId, packageId: pkg.id }, now);
}

// ---------- import ----------

export interface ImportRow {
  line: number;
  fullName: string;
  email: string;
  phone: string;
  credits: number;
  expiresAt: string | null;
}

/** Creates customers (or matches by email) and adds opening balances. */
export function importCustomers(d: Db, rows: ImportRow[], actorId: string, now: Date): { db: Db; created: number; updated: number } {
  let db = clone(d);
  let created = 0;
  let updated = 0;
  for (const r of rows) {
    const email = normEmail(r.email);
    let p: Profile | undefined = email ? db.profiles.find((x) => normEmail(x.email) === email) : undefined;
    if (!p) {
      db = createCustomer(db, { fullName: r.fullName, email, phone: r.phone }, now);
      p = db.profiles[db.profiles.length - 1];
      created++;
    } else updated++;
    if (r.credits > 0) {
      db = addCredits(db, { customerIds: [p!.id], quantity: r.credits, expiresAt: r.expiresAt, reason: 'import', note: 'Imported opening balance', actorId }, now);
    }
  }
  return { db, created, updated };
}
