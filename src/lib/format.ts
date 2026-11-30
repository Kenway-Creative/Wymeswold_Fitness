const TZ = 'Europe/London';

export const fmtDay = (iso: string) =>
  new Date(iso).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: TZ });

export const fmtShortDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: TZ });

export const fmtDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: TZ });

export const fmtTime = (iso: string) =>
  new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: TZ });

export const fmtDateTime = (iso: string) => `${fmtShortDate(iso)}, ${fmtTime(iso)}`;

export const fmtMoney = (pence: number) =>
  (pence / 100).toLocaleString('en-GB', { style: 'currency', currency: 'GBP', minimumFractionDigits: pence % 100 ? 2 : 0 });

export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** Key for grouping by calendar day in UK time. */
export const dayKey = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { timeZone: TZ });

/** yyyy-mm-dd for <input type="date"> from an ISO string. */
export const toDateInput = (iso: string | null) => (iso ? dayKey(iso) : '');

/** End of the chosen day (UK) as ISO, from <input type="date">. */
export const fromDateInput = (v: string) => (v ? new Date(`${v}T23:59:00`).toISOString() : null);

/** Local date and time inputs to ISO. */
export const fromDateTimeInputs = (date: string, time: string) => new Date(`${date}T${time}:00`).toISOString();

export const REASON_LABEL: Record<string, string> = {
  purchase: 'Package purchased',
  manual_add: 'Credits added',
  manual_remove: 'Credits removed',
  promo: 'Free credits',
  booking: 'Booked a session',
  cancellation_refund: 'Refund for cancellation',
  correction: 'Correction',
  expiry: 'Credits expired',
  import: 'Opening balance',
  admin_override: 'Booked without a credit',
};
