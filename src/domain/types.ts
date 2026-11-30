export type Role = 'customer' | 'admin';

export interface Profile {
  id: string;
  userId: string | null; // set once the customer has a login
  fullName: string;
  email: string;
  phone: string;
  emergencyContact: string;
  role: Role;
  createdAt: string;
}

export interface Session {
  id: string;
  title: string;
  startsAt: string; // ISO
  durationMinutes: number;
  location: string;
  capacity: number;
  status: 'scheduled' | 'cancelled';
  seriesId: string | null;
  notes: string;
}

export type BookingStatus = 'booked' | 'cancelled' | 'late_cancelled';
export type Attendance = 'unmarked' | 'attended' | 'absent';

export interface Booking {
  id: string;
  sessionId: string;
  customerId: string;
  status: BookingStatus;
  attendance: Attendance;
  owesCredit: boolean;
  lotId: string | null;
  createdAt: string;
  cancelledAt: string | null;
}

export type LotSource = 'purchase' | 'manual' | 'promo' | 'refund' | 'import';

export interface CreditLot {
  id: string;
  customerId: string;
  quantity: number;
  remaining: number;
  expiresAt: string | null;
  source: LotSource;
  packageId: string | null;
  note: string;
  createdBy: string;
  createdAt: string;
}

export type TxnReason =
  | 'purchase'
  | 'manual_add'
  | 'manual_remove'
  | 'promo'
  | 'booking'
  | 'cancellation_refund'
  | 'correction'
  | 'expiry'
  | 'import'
  | 'admin_override';

export interface CreditTxn {
  id: string;
  customerId: string;
  lotId: string | null;
  change: number;
  reason: TxnReason;
  bookingId: string | null;
  note: string;
  createdBy: string;
  createdAt: string;
}

export interface Package {
  id: string;
  name: string;
  pricePence: number;
  credits: number;
  validityDays: number | null;
  active: boolean;
}

export interface PurchaseRequest {
  id: string;
  customerId: string;
  packageId: string;
  status: 'pending' | 'paid' | 'rejected';
  createdAt: string;
  resolvedAt: string | null;
}

export interface Settings {
  cancellationWindowHours: number;
  lowCreditThreshold: number;
  bank: { accountName: string; sortCode: string; accountNumber: string; referenceHint: string };
}

export interface Db {
  profiles: Profile[];
  sessions: Session[];
  bookings: Booking[];
  lots: CreditLot[];
  txns: CreditTxn[];
  packages: Package[];
  purchases: PurchaseRequest[];
  settings: Settings;
}

export const DEFAULT_SETTINGS: Settings = {
  cancellationWindowHours: 12,
  lowCreditThreshold: 1,
  bank: { accountName: 'Wymeswold Fitness', sortCode: '00-00-00', accountNumber: '00000000', referenceHint: 'Your name' },
};

export const DEFAULT_PACKAGES: Package[] = [
  { id: 'pkg-payg', name: 'Pay As You Go', pricePence: 600, credits: 1, validityDays: 90, active: true },
  { id: 'pkg-4', name: '4-session block', pricePence: 2200, credits: 4, validityDays: 90, active: true },
  { id: 'pkg-8', name: '8-session block', pricePence: 4000, credits: 8, validityDays: 90, active: true },
];

export const emptyDb = (): Db => ({
  profiles: [],
  sessions: [],
  bookings: [],
  lots: [],
  txns: [],
  packages: structuredClone(DEFAULT_PACKAGES),
  purchases: [],
  settings: structuredClone(DEFAULT_SETTINGS),
});
