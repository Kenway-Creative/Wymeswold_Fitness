import { useMemo } from 'react';
import { dayKey, fmtDay } from '../../lib/format';
import { useData } from '../../state';
import { Empty, Page } from '../../components/ui';
import { SessionCard, spacesFor, useBookingFlow } from '../../components/BookingFlow';
import { balance } from '../../domain/engine';

export function Timetable() {
  const { db, counts, me } = useData();
  const flow = useBookingFlow();
  const now = new Date();
  const groups = useMemo(() => {
    const out = new Map<string, typeof db.sessions>();
    db.sessions
      .filter((s) => new Date(s.startsAt) > now)
      .sort((a, z) => a.startsAt.localeCompare(z.startsAt))
      .forEach((s) => out.set(dayKey(s.startsAt), [...(out.get(dayKey(s.startsAt)) ?? []), s]));
    return [...out.values()];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db.sessions]);
  const mine = db.bookings.filter((b) => b.customerId === me.id && b.status === 'booked');

  return (
    <Page title="Timetable" action={<span className="text-sm text-slate-500">{balance(db, me.id, now)} credits</span>}>
      {groups.length === 0 && <Empty>No sessions are scheduled yet. Check back soon.</Empty>}
      {groups.map((day) => (
        <section key={day[0].id}>
          <h2 className="text-sm font-semibold text-slate-500 mb-2">{fmtDay(day[0].startsAt)}</h2>
          <div className="space-y-2">
            {day.map((s) => {
              const b = mine.find((x) => x.sessionId === s.id);
              return <SessionCard key={s.id} s={s} mine={b} spaces={spacesFor(counts, s)} onBook={() => flow.startBook(s)} onCancel={() => b && flow.startCancel(b, s)} />;
            })}
          </div>
        </section>
      ))}
      {flow.sheets}
    </Page>
  );
}
