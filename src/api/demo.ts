// Demo mode: the whole database lives in this browser's localStorage and runs the same engine.
import * as e from '../domain/engine';
import type { Db } from '../domain/types';
import type { Api, Snapshot } from './types';
import { buildSeed, DEMO_ADMIN_EMAIL, DEMO_CUSTOMER_EMAIL } from './seed';

const DB_KEY = 'wf-demo-db-v1';
const USER_KEY = 'wf-demo-user';

// In-memory fallback if storage is blocked (private browsing, some embedded views).
const memory: Record<string, string> = {};
const store = {
  get(k: string): string | null {
    try {
      return localStorage.getItem(k);
    } catch {
      return memory[k] ?? null;
    }
  },
  set(k: string, v: string) {
    try {
      localStorage.setItem(k, v);
    } catch {
      memory[k] = v;
    }
  },
  remove(k: string) {
    try {
      localStorage.removeItem(k);
    } catch {
      delete memory[k];
    }
  },
};

function read(): Db {
  const raw = store.get(DB_KEY);
  if (raw) {
    try {
      return JSON.parse(raw) as Db;
    } catch {
      /* fall through and reseed */
    }
  }
  const db = buildSeed();
  write(db);
  return db;
}
const write = (db: Db) => store.set(DB_KEY, JSON.stringify(db));

const tick = () => new Promise((r) => setTimeout(r, 120)); // feels like a network call

function me(db: Db) {
  const id = store.get(USER_KEY);
  return db.profiles.find((p) => p.id === id) ?? null;
}

function requireMe(db: Db) {
  return me(db) ?? (() => { throw new e.EngineError('Please log in again'); })();
}

function requireAdmin(db: Db) {
  const p = requireMe(db);
  if (p.role !== 'admin') throw new e.EngineError('Only the owner can do that');
  return p;
}

/** Runs an engine change against the stored db and saves it. */
async function mutate(fn: (db: Db, now: Date) => Db) {
  await tick();
  const now = new Date();
  const next = fn(e.expireLots(read(), now), now);
  write(next);
}

export const demoApi: Api = {
  mode: 'demo',

  async currentProfile() {
    return me(read());
  },

  async signIn(email) {
    await tick();
    const db = read();
    const p = db.profiles.find((x) => x.email === email.trim().toLowerCase());
    if (!p) throw new e.EngineError('No account with that email. In the demo, any password works.');
    store.set(USER_KEY, p.id);
  },

  async signUp(a) {
    await tick();
    if (a.password.length < 8) throw new e.EngineError('Password must be at least 8 characters');
    const { db, profile } = e.linkOrCreateUser(read(), { userId: 'demo-' + e.uid(), email: a.email, fullName: a.fullName, phone: a.phone }, new Date());
    write(db);
    store.set(USER_KEY, profile.id);
  },

  async signOut() {
    store.remove(USER_KEY);
  },

  async demoSignIn(role) {
    await demoApi.signIn(role === 'admin' ? DEMO_ADMIN_EMAIL : DEMO_CUSTOMER_EMAIL, '');
  },

  async demoReset() {
    write(buildSeed());
  },

  async load(): Promise<Snapshot> {
    await tick();
    const now = new Date();
    const full = e.expireLots(read(), now);
    write(full);
    const counts: Record<string, number> = {};
    for (const s of full.sessions) counts[s.id] = e.bookedCount(full, s.id);
    const user = me(full);
    if (!user || user.role === 'admin') return { db: full, counts };
    // Mirror what RLS would let a customer see.
    const mine = <T extends { customerId: string }>(xs: T[]) => xs.filter((x) => x.customerId === user.id);
    return {
      db: { ...full, profiles: [user], bookings: mine(full.bookings), lots: mine(full.lots), txns: mine(full.txns), purchases: mine(full.purchases) },
      counts,
    };
  },

  book: (a) =>
    mutate((db, now) => {
      const actor = requireMe(db);
      if (actor.role !== 'admin' && (a.customerId !== actor.id || a.override)) throw new e.EngineError('Not allowed');
      return e.bookSession(db, { ...a, actorId: actor.id }, now);
    }),

  cancel: (a) =>
    mutate((db, now) => {
      const actor = requireMe(db);
      const b = db.bookings.find((x) => x.id === a.bookingId);
      if (actor.role !== 'admin' && (b?.customerId !== actor.id || a.byAdmin)) throw new e.EngineError('Not allowed');
      return e.cancelBooking(db, { ...a, actorId: actor.id }, now);
    }),

  requestPurchase: (packageId) => mutate((db, now) => e.requestPurchase(db, { customerId: requireMe(db).id, packageId }, now)),

  updateProfile: (id, patch) =>
    mutate((db) => {
      const actor = requireMe(db);
      if (actor.role !== 'admin' && actor.id !== id) throw new e.EngineError('Not allowed');
      return e.updateProfile(db, id, patch);
    }),

  createCustomer: (c) => mutate((db, now) => (requireAdmin(db), e.createCustomer(db, c, now))),
  addCredits: (a) => mutate((db, now) => e.addCredits(db, { ...a, actorId: requireAdmin(db).id }, now)),
  removeCredits: (a) => mutate((db, now) => e.removeCredits(db, { ...a, actorId: requireAdmin(db).id }, now)),
  setLotExpiry: (a) => mutate((db) => (requireAdmin(db), e.setLotExpiry(db, a))),
  assignPackage: (a) => mutate((db, now) => e.assignPackage(db, { ...a, actorId: requireAdmin(db).id }, now)),
  createSessions: (a) => mutate((db, now) => (requireAdmin(db), e.createSessions(db, a, now))),
  updateSession: (id, patch) => mutate((db) => (requireAdmin(db), e.updateSession(db, id, patch))),
  cancelSession: (sessionId) => mutate((db, now) => e.cancelSession(db, { sessionId, actorId: requireAdmin(db).id }, now)),
  markAttendance: (a) => mutate((db) => (requireAdmin(db), e.markAttendance(db, a))),
  markPurchasePaid: (purchaseId) => mutate((db, now) => e.markPurchasePaid(db, { purchaseId, actorId: requireAdmin(db).id }, now)),
  rejectPurchase: (purchaseId) => mutate((db, now) => (requireAdmin(db), e.rejectPurchase(db, { purchaseId }, now))),

  async importCustomers(rows) {
    let result = { created: 0, updated: 0 };
    await mutate((db, now) => {
      const r = e.importCustomers(db, rows, requireAdmin(db).id, now);
      result = { created: r.created, updated: r.updated };
      return r.db;
    });
    return result;
  },

  updateSettings: (s) => mutate((db) => (requireAdmin(db), { ...db, settings: s })),
  updatePackage: (p) =>
    mutate((db) => {
      requireAdmin(db);
      const exists = db.packages.some((x) => x.id === p.id);
      return { ...db, packages: exists ? db.packages.map((x) => (x.id === p.id ? p : x)) : [...db.packages, p] };
    }),
};
