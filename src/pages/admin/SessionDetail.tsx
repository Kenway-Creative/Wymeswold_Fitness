import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../../api';
import { balance } from '../../domain/engine';
import type { Attendance, Booking, Profile } from '../../domain/types';
import { fmtDay, fmtTime, plural } from '../../lib/format';
import { useApp, useData } from '../../state';
import { Badge, Empty, Page, Section, Sheet } from '../../components/ui';
import { PinIcon } from '../../components/icons';
import { SessionForm } from './Sessions';

export function CustomerPicker({ customers, onPick, exclude = [] }: { customers: Profile[]; onPick(p: Profile): void; exclude?: string[] }) {
  const [q, setQ] = useState('');
  const list = customers
    .filter((c) => !exclude.includes(c.id))
    .filter((c) => (c.fullName + ' ' + c.email).toLowerCase().includes(q.toLowerCase()))
    .slice(0, 50);
  return (
    <>
      <input className="input mb-3" placeholder="Search by name or email" value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
      <div className="divide-y divide-slate-100 max-h-[50vh] overflow-y-auto">
        {list.map((c) => (
          <button key={c.id} className="w-full text-left py-3 min-h-[44px] font-medium" onClick={() => onPick(c)}>{c.fullName}</button>
        ))}
        {list.length === 0 && <p className="py-3 text-slate-500">No customers found.</p>}
      </div>
    </>
  );
}

export function SessionDetail() {
  const { id } = useParams();
  const { run } = useApp();
  const nav = useNavigate();
  const { db, counts } = useData();
  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState(false);
  const [override, setOverride] = useState<{ p: Profile; reasons: string[] } | null>(null);
  const [removing, setRemoving] = useState<Booking | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const s = db.sessions.find((x) => x.id === id);
  if (!s) return <Page title="Session"><Empty>Session not found.</Empty></Page>;

  const now = new Date();
  const started = new Date(s.startsAt) <= now;
  const name = (cid: string) => db.profiles.find((p) => p.id === cid)?.fullName ?? 'Unknown';
  const booked = db.bookings.filter((b) => b.sessionId === s.id && b.status === 'booked').sort((a, z) => name(a.customerId).localeCompare(name(z.customerId)));
  const cancelled = db.bookings.filter((b) => b.sessionId === s.id && b.status !== 'booked');
  const n = counts[s.id] ?? booked.length;
  const customers = db.profiles.filter((p) => p.role === 'customer').sort((a, z) => a.fullName.localeCompare(z.fullName));

  const add = async (p: Profile, force = false) => {
    const reasons: string[] = [];
    if (n >= s.capacity) reasons.push(`The session is full (${n}/${s.capacity}).`);
    if (balance(db, p.id, now) < 1) reasons.push(`${p.fullName} has no credits. They'll be marked as owing a credit.`);
    if (started) reasons.push('The session has already started.');
    if (reasons.length && !force) {
      setAdding(false);
      setOverride({ p, reasons });
      return;
    }
    const ok = await run(() => api.book({ sessionId: s.id, customerId: p.id, override: force }), `${p.fullName} added`);
    if (ok) {
      setAdding(false);
      setOverride(null);
    }
  };

  const mark = (b: Booking, attendance: Attendance) =>
    run(() => api.markAttendance({ bookingId: b.id, attendance: b.attendance === attendance ? 'unmarked' : attendance }));

  const markAll = () => run(async () => {
    for (const b of booked.filter((x) => x.attendance === 'unmarked')) await api.markAttendance({ bookingId: b.id, attendance: 'attended' });
  }, 'Everyone marked as attended');

  return (
    <Page title={s.title} action={<Link to="/admin/sessions" className="text-sm font-semibold text-brand">All sessions</Link>}>
      {editing ? (
        <SessionForm
          initial={s}
          submitLabel="Save changes"
          onSubmit={async ({ weeks: _w, ...patch }) => {
            const ok = await run(() => api.updateSession(s.id, patch), 'Session updated');
            if (ok) setEditing(false);
            return ok;
          }}
        />
      ) : (
        <div className="card">
          <div className="text-sm text-slate-500">{fmtDay(s.startsAt)}</div>
          <div className="text-2xl font-bold">{fmtTime(s.startsAt)} <span className="text-base font-medium text-slate-500">· {s.durationMinutes} min</span></div>
          <div className="flex items-center gap-1 text-slate-600"><PinIcon /> {s.location}</div>
          {s.notes && <p className="mt-2 text-sm text-slate-600">{s.notes}</p>}
          <div className="mt-3 flex items-center gap-2">
            {s.status === 'cancelled' ? <Badge tone="red">Cancelled</Badge> : <Badge tone={n >= s.capacity ? 'amber' : 'green'}>{n} booked · {plural(Math.max(0, s.capacity - n), 'space')} left</Badge>}
          </div>
          {s.status === 'scheduled' && (
            <div className="grid grid-cols-2 gap-2 mt-3">
              <button className="btn-ghost" onClick={() => setEditing(true)}>Edit</button>
              <button className="btn-danger" onClick={() => setCancelling(true)}>Cancel session</button>
            </div>
          )}
        </div>
      )}

      <Section
        title={started ? 'Register' : 'Booked'}
        action={s.status === 'scheduled' && <button className="text-sm font-semibold text-brand min-h-[44px]" onClick={() => setAdding(true)}>+ Add person</button>}
      >
        {booked.length === 0 && <Empty>Nobody booked yet.</Empty>}
        {started && booked.some((b) => b.attendance === 'unmarked') && (
          <button className="btn-primary w-full mb-2" onClick={markAll}>Mark everyone unmarked as attended</button>
        )}
        <div className="space-y-2">
          {booked.map((b) => (
            <div key={b.id} className="card">
              <div className="flex items-center justify-between gap-2">
                <Link to={`/admin/customers/${b.customerId}`} className="font-semibold underline-offset-2 hover:underline">{name(b.customerId)}</Link>
                <div className="flex items-center gap-1">
                  {b.owesCredit && <Badge tone="red">Owes a credit</Badge>}
                  <span className="text-xs text-slate-500">{balance(db, b.customerId, now)} left</span>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2 mt-2">
                <button className={`btn ${b.attendance === 'attended' ? 'bg-green-600 text-white' : 'bg-slate-100 text-slate-700'}`} onClick={() => mark(b, 'attended')}>Attended</button>
                <button className={`btn ${b.attendance === 'absent' ? 'bg-red-600 text-white' : 'bg-slate-100 text-slate-700'}`} onClick={() => mark(b, 'absent')}>Absent</button>
                <button className="btn bg-white border border-slate-200 text-slate-600" onClick={() => setRemoving(b)}>Remove</button>
              </div>
            </div>
          ))}
        </div>
      </Section>

      {cancelled.length > 0 && (
        <Section title="Cancelled bookings">
          <div className="card divide-y divide-slate-100 p-0">
            {cancelled.map((b) => (
              <div key={b.id} className="flex items-center justify-between px-4 py-3">
                <span>{name(b.customerId)}</span>
                <Badge tone={b.status === 'late_cancelled' ? 'amber' : 'slate'}>{b.status === 'late_cancelled' ? 'Late cancel' : 'Cancelled'}</Badge>
              </div>
            ))}
          </div>
        </Section>
      )}

      <Sheet open={adding} onClose={() => setAdding(false)} title="Add someone to this session">
        <CustomerPicker customers={customers} exclude={booked.map((b) => b.customerId)} onPick={(p) => add(p)} />
      </Sheet>

      <Sheet open={!!override} onClose={() => setOverride(null)} title={`Add ${override?.p.fullName ?? ''} anyway?`}>
        {override && (
          <>
            <ul className="mb-4 space-y-1 text-slate-700 list-disc pl-5">{override.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
            <button className="btn-primary w-full" onClick={() => add(override.p, true)}>Yes, add them</button>
            <button className="btn-ghost w-full mt-2" onClick={() => setOverride(null)}>Go back</button>
          </>
        )}
      </Sheet>

      <Sheet open={!!removing} onClose={() => setRemoving(null)} title={`Remove ${removing ? name(removing.customerId) : ''}?`}>
        {removing && (
          <>
            {removing.owesCredit ? (
              <button className="btn-primary w-full" onClick={async () => { if (await run(() => api.cancel({ bookingId: removing.id, byAdmin: true }), 'Removed')) setRemoving(null); }}>Remove from session</button>
            ) : (
              <>
                <button className="btn-primary w-full" onClick={async () => { if (await run(() => api.cancel({ bookingId: removing.id, byAdmin: true, refund: true }), 'Removed and credit refunded')) setRemoving(null); }}>Remove and refund credit</button>
                <button className="btn-ghost w-full mt-2" onClick={async () => { if (await run(() => api.cancel({ bookingId: removing.id, byAdmin: true, refund: false }), 'Removed, credit kept')) setRemoving(null); }}>Remove, no refund (no-show)</button>
              </>
            )}
            <button className="btn-ghost w-full mt-2 text-slate-500" onClick={() => setRemoving(null)}>Keep them booked</button>
          </>
        )}
      </Sheet>

      <Sheet open={cancelling} onClose={() => setCancelling(false)} title="Cancel this session?">
        <p className="mb-4 text-slate-700">Everyone booked ({booked.length}) gets their credit back automatically. This can't be undone.</p>
        <button className="btn-danger w-full" onClick={async () => { if (await run(() => api.cancelSession(s.id), 'Session cancelled and credits refunded')) { setCancelling(false); nav('/admin/sessions'); } }}>Yes, cancel session</button>
        <button className="btn-ghost w-full mt-2" onClick={() => setCancelling(false)}>Keep session</button>
      </Sheet>
    </Page>
  );
}
