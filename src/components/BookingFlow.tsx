import { useState } from 'react';
import { api } from '../api';
import { balance, canCancelWithRefund } from '../domain/engine';
import type { Booking, Session } from '../domain/types';
import { fmtDay, fmtTime, plural } from '../lib/format';
import { useApp, useData } from '../state';
import { Badge, Sheet } from './ui';
import { PinIcon } from './icons';
import { Link } from 'react-router-dom';

export const spacesFor = (counts: Record<string, number>, s: Session) => Math.max(0, s.capacity - (counts[s.id] ?? 0));

export function SessionInfo({ s }: { s: Session }) {
  return (
    <div className="min-w-0">
      <div className="text-lg font-bold">{fmtTime(s.startsAt)}<span className="ml-2 text-base font-semibold text-slate-700">{s.title}</span></div>
      <div className="flex items-center gap-1 text-sm text-slate-500 min-w-0">
        <span className="shrink-0"><PinIcon /></span>
        <span className="truncate">{s.location}</span>
        <span className="shrink-0 whitespace-nowrap">· {s.durationMinutes} min</span>
      </div>
    </div>
  );
}

/** Customer booking and cancelling, with confirm sheets. */
export function useBookingFlow() {
  const { run } = useApp();
  const { db, me } = useData();
  const [booking, setBooking] = useState<Session | null>(null);
  const [done, setDone] = useState<Session | null>(null);
  const [cancelling, setCancelling] = useState<{ b: Booking; s: Session } | null>(null);
  const [busy, setBusy] = useState(false);
  const now = new Date();
  const bal = balance(db, me.id, now);

  const confirmBook = async () => {
    if (!booking) return;
    setBusy(true);
    const ok = await run(() => api.book({ sessionId: booking.id, customerId: me.id }));
    setBusy(false);
    if (ok) setDone(booking);
    setBooking(null);
  };

  const confirmCancel = async () => {
    if (!cancelling) return;
    setBusy(true);
    const refund = canCancelWithRefund(db, cancelling.s, new Date());
    await run(() => api.cancel({ bookingId: cancelling.b.id }), refund ? 'Booking cancelled. Your credit is back.' : 'Booking cancelled.');
    setBusy(false);
    setCancelling(null);
  };

  const sheets = (
    <>
      <Sheet open={!!booking} onClose={() => setBooking(null)} title="Book this session?">
        {booking && (
          <>
            <div className="card bg-slate-50 mb-4">
              <div className="text-sm text-slate-500">{fmtDay(booking.startsAt)}</div>
              <SessionInfo s={booking} />
            </div>
            {bal < 1 ? (
              <>
                <p className="mb-4">You don't have any credits. Buy a package first, then come back to book.</p>
                <Link to="/credits" className="btn-accent w-full" onClick={() => setBooking(null)}>Buy credits</Link>
              </>
            ) : (
              <>
                <p className="mb-4 text-slate-700">This uses <b>1 credit</b>. You'll have <b>{plural(bal - 1, 'credit')}</b> left.</p>
                <button className="btn-primary w-full text-lg" disabled={busy} onClick={confirmBook}>{busy ? 'Booking…' : 'Confirm booking'}</button>
                <button className="btn-ghost w-full mt-2" onClick={() => setBooking(null)}>Not now</button>
              </>
            )}
          </>
        )}
      </Sheet>

      <Sheet open={!!done} onClose={() => setDone(null)} title="You're booked in!">
        {done && (
          <>
            <div className="text-5xl text-center my-2" aria-hidden="true">✅</div>
            <p className="text-center text-slate-700 mb-1">{done.title}</p>
            <p className="text-center font-semibold mb-1">{fmtDay(done.startsAt)} at {fmtTime(done.startsAt)}</p>
            <p className="text-center text-slate-500 mb-5">{done.location}</p>
            <p className="text-center text-sm text-slate-500 mb-4">You can cancel for a refund up to {db.settings.cancellationWindowHours} hours before it starts.</p>
            <button className="btn-primary w-full" onClick={() => setDone(null)}>Done</button>
          </>
        )}
      </Sheet>

      <Sheet open={!!cancelling} onClose={() => setCancelling(null)} title="Cancel this booking?">
        {cancelling && (
          <>
            <div className="card bg-slate-50 mb-4">
              <div className="text-sm text-slate-500">{fmtDay(cancelling.s.startsAt)}</div>
              <SessionInfo s={cancelling.s} />
            </div>
            {cancelling.b.owesCredit ? (
              <p className="mb-4">This booking was added without a credit, so there's nothing to refund.</p>
            ) : canCancelWithRefund(db, cancelling.s, now) ? (
              <p className="mb-4">Your credit will go back into your account.</p>
            ) : (
              <p className="mb-4 rounded-xl bg-amber-50 p-3 text-amber-900">
                It's less than {db.settings.cancellationWindowHours} hours until the session, so <b>you won't get your credit back</b>.
              </p>
            )}
            <button className="btn-danger w-full" disabled={busy} onClick={confirmCancel}>{busy ? 'Cancelling…' : 'Yes, cancel booking'}</button>
            <button className="btn-ghost w-full mt-2" onClick={() => setCancelling(null)}>Keep my place</button>
          </>
        )}
      </Sheet>
    </>
  );

  return { sheets, startBook: setBooking, startCancel: (b: Booking, s: Session) => setCancelling({ b, s }) };
}

export function SessionCard({ s, mine, spaces, onBook, onCancel }: { s: Session; mine?: Booking; spaces: number; onBook(): void; onCancel(): void }) {
  const started = new Date(s.startsAt) <= new Date();
  return (
    <div className={`card flex items-center gap-3 ${mine ? 'border-brand/40 ring-1 ring-brand/20' : ''}`}>
      <div className="flex-1 min-w-0">
        <SessionInfo s={s} />
        <div className="mt-1.5">
          {s.status === 'cancelled' ? (
            <Badge tone="red">Cancelled</Badge>
          ) : mine ? (
            <Badge tone="brand">You're booked</Badge>
          ) : spaces === 0 ? (
            <Badge tone="amber">Full</Badge>
          ) : (
            <Badge tone={spaces <= 3 ? 'amber' : 'green'}>{plural(spaces, 'space')} left</Badge>
          )}
        </div>
      </div>
      {s.status === 'scheduled' && !started && (
        mine ? (
          <button className="btn-ghost shrink-0" onClick={onCancel}>Cancel</button>
        ) : (
          <button className="btn-primary shrink-0 px-6" disabled={spaces === 0} onClick={onBook}>{spaces === 0 ? 'Full' : 'Book'}</button>
        )
      )}
    </div>
  );
}
