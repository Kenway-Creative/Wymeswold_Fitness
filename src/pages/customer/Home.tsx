import { Link } from 'react-router-dom';
import { balance, usableLots } from '../../domain/engine';
import { fmtDate, fmtDay, plural } from '../../lib/format';
import { useData } from '../../state';
import { Page, Section } from '../../components/ui';
import { SessionCard, SessionInfo, spacesFor, useBookingFlow } from '../../components/BookingFlow';

export function Home() {
  const { db, counts, me } = useData();
  const flow = useBookingFlow();
  const now = new Date();
  const bal = balance(db, me.id, now);
  const soon = usableLots(db, me.id, now).find((l) => l.expiresAt && new Date(l.expiresAt).getTime() - now.getTime() < 14 * 86400_000);
  const mine = db.bookings.filter((b) => b.customerId === me.id && b.status === 'booked');
  const sessionById = new Map(db.sessions.map((s) => [s.id, s]));
  const next = mine
    .map((b) => ({ b, s: sessionById.get(b.sessionId)! }))
    .filter((x) => x.s && new Date(x.s.startsAt) > now)
    .sort((a, z) => a.s.startsAt.localeCompare(z.s.startsAt))[0];
  const upcoming = db.sessions
    .filter((s) => s.status === 'scheduled' && new Date(s.startsAt) > now)
    .sort((a, z) => a.startsAt.localeCompare(z.startsAt))
    .slice(0, 3);

  return (
    <Page title={`Hi ${me.fullName.split(' ')[0]}`}>
      <div className="card bg-brand text-white border-brand">
        <div className="text-white/80 text-sm">Your credits</div>
        <div className="flex items-end justify-between">
          <div className="text-5xl font-bold">{bal}</div>
          <Link to="/credits" className="btn bg-white/15 text-white">Buy more</Link>
        </div>
        {bal <= db.settings.lowCreditThreshold && <p className="mt-2 text-sm rounded-lg bg-white/15 px-3 py-2">You're running low. Top up to keep booking.</p>}
        {soon && <p className="mt-2 text-sm text-white/90">{plural(soon.remaining, 'credit')} expire on {fmtDate(soon.expiresAt!)}</p>}
      </div>

      <Link to="/timetable" className="btn-accent w-full text-lg min-h-[56px]">Book a session</Link>

      <Section title="Your next session">
        {next ? (
          <div className="card">
            <div className="text-sm text-slate-500">{fmtDay(next.s.startsAt)}</div>
            <SessionInfo s={next.s} />
            <button className="btn-ghost mt-3 w-full" onClick={() => flow.startCancel(next.b, next.s)}>Cancel booking</button>
          </div>
        ) : (
          <div className="card text-slate-500">Nothing booked yet.</div>
        )}
      </Section>

      <Section title="Coming up" action={<Link to="/timetable" className="text-sm font-semibold text-brand">See all</Link>}>
        <div className="space-y-2">
          {upcoming.map((s) => {
            const b = mine.find((x) => x.sessionId === s.id);
            return (
              <div key={s.id}>
                <div className="text-xs font-semibold text-slate-500 mb-1">{fmtDay(s.startsAt)}</div>
                <SessionCard s={s} mine={b} spaces={spacesFor(counts, s)} onBook={() => flow.startBook(s)} onCancel={() => b && flow.startCancel(b, s)} />
              </div>
            );
          })}
        </div>
      </Section>
      {flow.sheets}
    </Page>
  );
}
