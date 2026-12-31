import type { Attendance, Db, Package, Profile, Settings } from '../domain/types';
import type { ImportRow, SessionTemplate } from '../domain/engine';

/**
 * Everything the screens can see. For a customer, `db` only holds their own
 * profile, bookings, credits and purchases (in Supabase this is enforced by RLS),
 * plus all sessions, packages and settings. `counts` is booked places per session.
 */
export interface Snapshot {
  db: Db;
  counts: Record<string, number>;
}

export type AddReason = 'manual_add' | 'promo' | 'correction';

export interface Api {
  mode: 'demo' | 'supabase';

  // auth
  currentProfile(): Promise<Profile | null>;
  signIn(email: string, password: string): Promise<void>;
  signUp(a: { fullName: string; email: string; phone: string; password: string }): Promise<void>;
  signOut(): Promise<void>;
  /** Demo only: jump straight in as the sample customer or the owner. */
  demoSignIn?(role: 'customer' | 'admin'): Promise<void>;
  /** Demo only: wipe and reseed the sample data. */
  demoReset?(): Promise<void>;

  load(): Promise<Snapshot>;

  // customer (also usable by admin)
  book(a: { sessionId: string; customerId: string; override?: boolean }): Promise<void>;
  cancel(a: { bookingId: string; byAdmin?: boolean; refund?: boolean }): Promise<void>;
  requestPurchase(packageId: string): Promise<void>;
  updateProfile(id: string, patch: Partial<Pick<Profile, 'fullName' | 'email' | 'phone' | 'emergencyContact'>>): Promise<void>;

  // owner-only permissions (not available in demo mode)
  canManagePermissions?(): Promise<boolean>;
  setUserRole?(id: string, role: Profile['role'], expectedRole: Profile['role']): Promise<void>;

  // admin
  createCustomer(c: { fullName: string; email: string; phone: string }): Promise<void>;
  addCredits(a: { customerIds: string[]; quantity: number; expiresAt: string | null; reason: AddReason; note: string }): Promise<void>;
  removeCredits(a: { customerId: string; quantity: number; note: string }): Promise<void>;
  setLotExpiry(a: { lotId: string; expiresAt: string | null }): Promise<void>;
  assignPackage(a: { customerId: string; packageId: string }): Promise<void>;
  createSessions(a: { template: SessionTemplate; weeks: number }): Promise<void>;
  updateSession(id: string, patch: Partial<SessionTemplate>): Promise<void>;
  cancelSession(sessionId: string): Promise<void>;
  markAttendance(a: { bookingId: string; attendance: Attendance }): Promise<void>;
  markPurchasePaid(purchaseId: string): Promise<void>;
  rejectPurchase(purchaseId: string): Promise<void>;
  importCustomers(rows: ImportRow[]): Promise<{ created: number; updated: number }>;
  updateSettings(s: Settings): Promise<void>;
  updatePackage(p: Package): Promise<void>;
}
