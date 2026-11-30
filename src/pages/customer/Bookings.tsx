import { useState } from 'react';
import type { Booking, Session } from '../../domain/types';
import { fmtDay } from '../../lib/format';
import { useData } from '../../state';
import { Badge, Empty, Page } from '../../components/ui';
import { SessionInfo, useBookingFlow } from '../../components/BookingFlow';

export function BookingStatus({ b, s }: { b: Booking; s: Session }) {
  if (s.status === 'cancelled') return <Badge tone="red">Session cancelled</Badge>;
  if (b.status === 'late_cancelled') return <Badge tone="amber">Late cancel</Badge>;
  if (b.status === 'cancelled') return <Badge>Cancelled</Badge>;
  if (b.attendance === 'attended') return <Badge tone="green">Attended</Badge>;
  if (b.attendance === 'absent') return <Badge tone="red">Absent</Badge>;
  return new Date(s.startsAt) > new Date() ? <Badge tone="brand">Booked</Badge> : <Badge>Booked</Badge>;
}

export function Bookings() {
  const { db, me } = useData();
  const flow = useBookingFlow();
  const [tab, setTab] = useState<'upcoming' | 'past'>('upcoming');
  const now = new Date();
  const byId = new Map(db.sessions.map((s) => [s.id, s]));
  const rows = db.bookings
    .filter((b) => b.customerId === me.id)
    .map((b) => ({ b, s: byId.get(b.sessionId)! }))
    .filter((x) => x.s);
  const upcoming = rows.filter((x) => x.b.status === 'booked' && new Date(x.s.startsAt) > now).sort((a, z) => a.s.startsAt.localeCompare(z.s.startsAt));
  const past = rows.filter((x) => !upcoming.includes(x)).sort((a, z) => z.s.startsAt.localeCompare(a.s.startsAt));
  const list = tab === 'upcoming' ? upcoming : past;
  const attended = rows.filter((x) => x.b.attendance === 'attended').length;

  return (
    <Page title="My bookings">
      <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-200 p-1">
        {(['upcoming', 'past'] as const).map((t) => (
          <button key={t} className={`rounded-lg min-h-[40px] font-semibold capitalize ${tab === t ? 'bg-white shadow-sm' : 'text-slate-600'}`} onClick={() => setTab(t)}>
            {t === 'upcoming' ? `Upcoming (${upcoming.length})` : 'History'}
          </button>
        ))}
      </div>
      {tab === 'past' && attended > 0 && <p className="text-sm text-slate-600">You've attended {attended} sessions. Keep it up!</p>}
      {list.length === 0 && <Empty>{tab === 'upcoming' ? 'No upcoming bookings.' : 'No past bookings yet.'}</Empty>}
      <div className="space-y-2">
        {list.map(({ b, s }) => (
          <div key={b.id} className="card">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-sm text-slate-500">{fmtDay(s.startsAt)}</div>
                <SessionInfo s={s} />
              </div>
              <BookingStatus b={b} s={s} />
            </div>
            {tab === 'upcoming' && <button className="btn-ghost w-full mt-3" onClick={() => flow.startCancel(b, s)}>Cancel booking</button>}
          </div>
        ))}
      </div>
      {flow.sheets}
    </Page>
  );
}
