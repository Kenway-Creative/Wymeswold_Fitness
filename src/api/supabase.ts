// Supabase mode: same Api, backed by the tables and functions in supabase/migrations.
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import type { Booking, CreditLot, CreditTxn, Db, Package, Profile, PurchaseRequest, Session, Settings } from '../domain/types';
import { DEFAULT_SETTINGS } from '../domain/types';
import type { Api, Snapshot } from './types';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let client: SupabaseClient<any, any, any> | null = null;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function sb(): SupabaseClient<any, any, any> {
  if (!client) {
    const url = import.meta.env.VITE_SUPABASE_URL as string;
    const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string;
    if (!url || !key) throw new Error('Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.');
    client = createClient(url, key, { db: { schema: 'wymeswold' } });
  }
  return client;
}

/** Throws the database's own message (e.g. "Sorry, this session is full"). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function check(res: { data: any; error: { message: string } | null }): any {
  if (res.error) throw new Error(res.error.message);
  return res.data;
}

const rpc = async (fn: string, args: Record<string, unknown>) => check(await sb().rpc(fn, args));

// ---------- row mapping (snake_case in the database, camelCase in the app) ----------

type Row = Record<string, any>;

const toProfile = (r: Row): Profile => ({
  id: r.id, userId: r.user_id, fullName: r.full_name, email: r.email, phone: r.phone,
  emergencyContact: r.emergency_contact, role: r.role, createdAt: r.created_at,
});
const toSession = (r: Row): Session => ({
  id: r.id, title: r.title, startsAt: r.starts_at, durationMinutes: r.duration_minutes, location: r.location,
  capacity: r.capacity, status: r.status, seriesId: r.series_id, notes: r.notes,
});
const toBooking = (r: Row): Booking => ({
  id: r.id, sessionId: r.session_id, customerId: r.customer_id, status: r.status, attendance: r.attendance,
  owesCredit: r.owes_credit, lotId: r.lot_id, createdAt: r.created_at, cancelledAt: r.cancelled_at,
});
const toLot = (r: Row): CreditLot => ({
  id: r.id, customerId: r.customer_id, quantity: r.quantity, remaining: r.remaining, expiresAt: r.expires_at,
  source: r.source, packageId: r.package_id, note: r.note, createdBy: r.created_by, createdAt: r.created_at,
});
const toTxn = (r: Row): CreditTxn => ({
  id: r.id, customerId: r.customer_id, lotId: r.lot_id, change: r.change, reason: r.reason, bookingId: r.booking_id,
  note: r.note, createdBy: r.created_by ?? 'system', createdAt: r.created_at,
});
const toPackage = (r: Row): Package => ({
  id: r.id, name: r.name, pricePence: r.price_pence, credits: r.credits, validityDays: r.validity_days, active: r.active,
});
const toPurchase = (r: Row): PurchaseRequest => ({
  id: r.id, customerId: r.customer_id, packageId: r.package_id, status: r.status, createdAt: r.created_at, resolvedAt: r.resolved_at,
});

async function all(table: string, order = 'id'): Promise<Row[]> {
  // Page through results so large tables aren't cut off at Supabase's default row limit.
  const out: Row[] = [];
  for (let from = 0; ; from += 1000) {
    const rows = check(await sb().from(table).select('*').order(order).range(from, from + 999)) as Row[];
    out.push(...rows);
    if (rows.length < 1000) return out;
  }
}

export const supabaseApi: Api = {
  mode: 'supabase',

  async currentProfile() {
    const { data } = await sb().auth.getSession();
    if (!data.session) return null;
    const rows = check(await sb().from('profiles').select('*').eq('user_id', data.session.user.id)) as Row[];
    return rows[0] ? toProfile(rows[0]) : null;
  },

  async signIn(email, password) {
    check(await sb().auth.signInWithPassword({ email: email.trim(), password }));
  },

  async signUp(a) {
    const res = await sb().auth.signUp({
      email: a.email.trim(),
      password: a.password,
      options: {
        data: { app: 'wymeswold', full_name: a.fullName, phone: a.phone },
        emailRedirectTo: window.location.origin + window.location.pathname,
      },
    });
    check(res);
    if (!res.data.session) throw new Error('Check your email to confirm your account, then log in.');
  },

  async signOut() {
    await sb().auth.signOut();
  },

  async load(): Promise<Snapshot> {
    // Writes expiry records for any credits past their date, so the history explains the balance.
    await rpc('expire_lots', {});
    const [profiles, sessions, bookings, lots, txns, packages, purchases, settingsRows, counts] = await Promise.all([
      all('profiles'),
      all('sessions', 'starts_at'),
      all('bookings'),
      all('credit_lots'),
      all('credit_transactions', 'created_at'),
      all('packages'),
      all('purchase_requests', 'created_at'),
      sb().from('settings').select('*').eq('id', 1).then(check) as Promise<Row[]>,
      rpc('session_counts', {}) as Promise<{ session_id: string; booked: number }[]>,
    ]);
    const s = settingsRows[0];
    const settings: Settings = s
      ? { cancellationWindowHours: s.cancellation_window_hours, lowCreditThreshold: s.low_credit_threshold, bank: { ...DEFAULT_SETTINGS.bank, ...s.bank } }
      : DEFAULT_SETTINGS;
    const db: Db = {
      profiles: profiles.map(toProfile),
      sessions: sessions.map(toSession),
      bookings: bookings.map(toBooking),
      lots: lots.map(toLot),
      txns: txns.map(toTxn),
      packages: packages.map(toPackage),
      purchases: purchases.map(toPurchase),
      settings,
    };
    return { db, counts: Object.fromEntries(counts.map((c) => [c.session_id, c.booked])) };
  },

  async book(a) {
    await rpc('book_session', { p_session: a.sessionId, p_customer: a.customerId, p_override: !!a.override });
  },
  async cancel(a) {
    await rpc('cancel_booking', { p_booking: a.bookingId, p_by_admin: !!a.byAdmin, p_refund: a.refund ?? null });
  },
  async requestPurchase(packageId) {
    await rpc('request_purchase', { p_package: packageId });
  },
  async updateProfile(id, patch) {
    const cur = check(await sb().from('profiles').select('*').eq('id', id).single()) as Row;
    const p = { ...toProfile(cur), ...patch };
    await rpc('update_profile', { p_id: id, p_full_name: p.fullName, p_email: p.email, p_phone: p.phone, p_emergency_contact: p.emergencyContact });
  },

  async canManagePermissions() {
    return (await rpc('can_manage_permissions', {})) === true;
  },
  async setUserRole(id, role, expectedRole) {
    await rpc('set_user_role', { p_profile: id, p_role: role, p_expected_role: expectedRole });
  },
  async createCustomer(c) {
    await rpc('create_customer', { p_full_name: c.fullName, p_email: c.email, p_phone: c.phone });
  },
  async addCredits(a) {
    await rpc('add_credits', { p_customer_ids: a.customerIds, p_quantity: a.quantity, p_expires_at: a.expiresAt, p_reason: a.reason, p_note: a.note });
  },
  async removeCredits(a) {
    await rpc('remove_credits', { p_customer: a.customerId, p_quantity: a.quantity, p_note: a.note });
  },
  async setLotExpiry(a) {
    await rpc('set_lot_expiry', { p_lot: a.lotId, p_expires_at: a.expiresAt });
  },
  async assignPackage(a) {
    await rpc('assign_package', { p_customer: a.customerId, p_package: a.packageId });
  },
  async createSessions({ template: t, weeks }) {
    await rpc('create_sessions', {
      p_title: t.title, p_starts_at: t.startsAt, p_duration_minutes: t.durationMinutes, p_location: t.location,
      p_capacity: t.capacity, p_notes: t.notes, p_weeks: weeks,
    });
  },
  async updateSession(id, patch) {
    const cur = toSession(check(await sb().from('sessions').select('*').eq('id', id).single()) as Row);
    const t = { ...cur, ...patch };
    await rpc('update_session', {
      p_id: id, p_title: t.title, p_starts_at: t.startsAt, p_duration_minutes: t.durationMinutes,
      p_location: t.location, p_capacity: t.capacity, p_notes: t.notes,
    });
  },
  async cancelSession(sessionId) {
    await rpc('cancel_session', { p_session: sessionId });
  },
  async markAttendance(a) {
    await rpc('mark_attendance', { p_booking: a.bookingId, p_attendance: a.attendance });
  },
  async markPurchasePaid(id) {
    await rpc('mark_purchase_paid', { p_purchase: id });
  },
  async rejectPurchase(id) {
    await rpc('reject_purchase', { p_purchase: id });
  },
  async importCustomers(rows) {
    const res = (await rpc('import_customers', {
      p_rows: rows.map((r) => ({ fullName: r.fullName, email: r.email, phone: r.phone, credits: r.credits, expiresAt: r.expiresAt })),
    })) as { created: number; updated: number };
    return res;
  },
  async updateSettings(s) {
    check(await sb().from('settings').update({ cancellation_window_hours: s.cancellationWindowHours, low_credit_threshold: s.lowCreditThreshold, bank: s.bank }).eq('id', 1));
  },
  async updatePackage(p) {
    check(await sb().from('packages').upsert({ id: p.id, name: p.name, price_pence: p.pricePence, credits: p.credits, validity_days: p.validityDays, active: p.active }));
  },
};
