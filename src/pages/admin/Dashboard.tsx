import { Link } from 'react-router-dom';
import { balance } from '../../domain/engine';
import { dayKey, fmtDay, fmtTime } from '../../lib/format';
import { useData } from '../../state';
import { Badge, Empty, Page, Section, Stat } from '../../components/ui';
import { ChevronIcon } from '../../components/icons';

export function AdminDashboard() {
  const { db, counts } = useData();
  const now = new Date();
  const customers = db.profiles.filter((p) => p.role === 'customer');
  const since = now.getTime() - 60 * 86400_000;
  const sessionStart = new Map(db.sessions.map((s) => [s.id, new Date(s.startsAt).getTime()]));
  const active = customers.filter(
    (c) => balance(db, c.id, now) > 0 || db.bookings.some((b) => b.customerId === c.id && b.status === 'booked' && (sessionStart.get(b.sessionId) ?? 0) > since),
  ).length;
  const outstanding = customers.reduce((s, c) => s + balance(db, c.id, now), 0);
  const pending = db.purchases.filter((p) => p.status === 'pending').length;
  const owing = db.bookings.filter((b) => b.status === 'booked' && b.owesCredit).length;
  const toMark = db.sessions.filter(
    (s) => s.status === 'scheduled' && new Date(s.startsAt) < now && new Date(s.startsAt).getTime() > now.getTime() - 7 * 86400_000 &&
      db.bookings.some((b) => b.sessionId === s.id && b.status === 'booked' && b.attendance === 'unmarked'),
  );
  const upcoming = db.sessions
    .filter((s) => new Date(s.startsAt).getTime() + s.durationMinutes * 60_000 > now.getTime())
    .sort((a, z) => a.startsAt.localeCompare(z.startsAt))
    .slice(0, 6);
  const today = dayKey(now.toISOString());

  return (
    <Page title="Today">
      <div className="grid grid-cols-2 gap-3">
        <Stat label="Active customers" value={active} tone="brand" />
        <Stat label="Credits outstanding" value={outstanding} />
      </div>

      {(pending > 0 || toMark.length > 0 || owing > 0) && (
        <Section title="Needs attention">
          <div className="space-y-2">
            {pending > 0 && (
              <Link to="/admin/credits" className="card flex items-center justify-between">
                <span><b>{pending}</b> payment {pending === 1 ? 'request' : 'requests'} to confirm</span><ChevronIcon />
              </Link>
            )}
            {toMark.map((s) => (
              <Link key={s.id} to={`/admin/sessions/${s.id}`} className="card flex items-center justify-between">
                <span>Mark attendance: {s.title}, {fmtDay(s.startsAt)}</span><ChevronIcon />
              </Link>
            ))}
            {owing > 0 && (
              <Link to="/admin/customers?filter=owing" className="card flex items-center justify-between">
                <span><b>{owing}</b> {owing === 1 ? 'booking' : 'bookings'} without a credit</span><ChevronIcon />
              </Link>
            )}
          </div>
        </Section>
      )}

      <Section title="Next sessions" action={<Link to="/admin/sessions/new" className="text-sm font-semibold text-brand">+ New session</Link>}>
        {upcoming.length === 0 && <Empty>No sessions scheduled. <Link to="/admin/sessions/new" className="text-brand font-semibold underline">Create one</Link></Empty>}
        <div className="space-y-2">
          {upcoming.map((s) => {
            const n = counts[s.id] ?? 0;
            return (
              <Link key={s.id} to={`/admin/sessions/${s.id}`} className="card flex items-center gap-3">
                <div className="flex-1 min-w-0">
                  <div className="text-xs font-semibold text-slate-500">{dayKey(s.startsAt) === today ? 'Today' : fmtDay(s.startsAt)}</div>
                  <div className="font-bold">{fmtTime(s.startsAt)} <span className="font-semibold text-slate-700">{s.title}</span></div>
                </div>
                {s.status === 'cancelled' ? <Badge tone="red">Cancelled</Badge> : <Badge tone={n >= s.capacity ? 'amber' : 'brand'}>{n}/{s.capacity}</Badge>}
                <ChevronIcon />
              </Link>
            );
          })}
        </div>
      </Section>
    </Page>
  );
}
