import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { api } from '../../api';
import { balance } from '../../domain/engine';
import type { Booking, Session } from '../../domain/types';
import { fmtDate, fmtDateTime, fromDateInput, plural, toDateInput } from '../../lib/format';
import { useApp, useData } from '../../state';
import { Badge, Empty, Field, Page, Section, Sheet, Stat } from '../../components/ui';
import { TxnList } from '../customer/Credits';
import { ProfileForm } from '../customer/Profile';
import { BookingStatus } from '../customer/Bookings';
import { AddCreditsForm } from './CreditsAdmin';

type Panel = null | 'add' | 'remove' | 'package' | 'book' | 'edit' | { lotId: string } | { cancel: Booking };

export function CustomerDetail() {
  const { id } = useParams();
  const { run } = useApp();
  const { db, counts } = useData();
  const [panel, setPanel] = useState<Panel>(null);
  const [removeQty, setRemoveQty] = useState(1);
  const [removeNote, setRemoveNote] = useState('');
  const [expiry, setExpiry] = useState('');
  const p = db.profiles.find((x) => x.id === id);
  if (!p) return <Page title="Customer"><Empty>Customer not found.</Empty></Page>;

  const now = new Date();
  const bal = balance(db, p.id, now);
  const close = () => setPanel(null);
  const byId = new Map(db.sessions.map((s) => [s.id, s]));
  const bookings = db.bookings.filter((b) => b.customerId === p.id).map((b) => ({ b, s: byId.get(b.sessionId)! })).filter((x) => x.s);
  const upcoming = bookings.filter((x) => x.b.status === 'booked' && new Date(x.s.startsAt) > now).sort((a, z) => a.s.startsAt.localeCompare(z.s.startsAt));
  const past = bookings.filter((x) => !upcoming.includes(x)).sort((a, z) => z.s.startsAt.localeCompare(a.s.startsAt));
  const attended = bookings.filter((x) => x.b.attendance === 'attended').length;
  const absent = bookings.filter((x) => x.b.attendance === 'absent').length;
  const lots = db.lots.filter((l) => l.customerId === p.id && l.remaining > 0).sort((a, z) => (a.expiresAt ?? '9').localeCompare(z.expiresAt ?? '9'));
  const txns = db.txns.filter((t) => t.customerId === p.id).sort((a, z) => z.createdAt.localeCompare(a.createdAt));
  const bookable = db.sessions
    .filter((s) => s.status === 'scheduled' && new Date(s.startsAt) > now && !upcoming.some((u) => u.s.id === s.id))
    .sort((a, z) => a.startsAt.localeCompare(z.startsAt))
    .slice(0, 20);
  const sessionTitle = (bookingId: string) => {
    const b = db.bookings.find((x) => x.id === bookingId);
    const s = b && byId.get(b.sessionId);
    return s ? `${s.title}, ${fmtDate(s.startsAt)}` : undefined;
  };

  const bookOnto = async (s: Session) => {
    const full = (counts[s.id] ?? 0) >= s.capacity;
    const override = full || bal < 1;
    const ok = await run(() => api.book({ sessionId: s.id, customerId: p.id, override }), override ? 'Booked (override)' : 'Booked');
    if (ok) close();
  };

  return (
    <Page title={p.fullName}>
      <div className="text-sm text-slate-600 -mt-2">
        {[p.email, p.phone].filter(Boolean).join(' · ') || 'No contact details'}
        {!p.userId && <Badge tone="slate">No login</Badge>}
        {p.emergencyContact && <div className="mt-1">Emergency: {p.emergencyContact}</div>}
      </div>

      <div className="grid grid-cols-3 gap-2">
        <Stat label="Credits" value={bal} tone="brand" />
        <Stat label="Attended" value={attended} />
        <Stat label="Absent" value={absent} />
      </div>

      <div className="grid grid-cols-2 gap-2">
        <button className="btn-primary" onClick={() => setPanel('add')}>+ Add credits</button>
        <button className="btn-ghost" onClick={() => setPanel('package')}>Paid for a package</button>
        <button className="btn-ghost" onClick={() => setPanel('book')}>Book onto session</button>
        <button className="btn-ghost" onClick={() => { setRemoveQty(1); setRemoveNote(''); setPanel('remove'); }} disabled={bal < 1}>Remove credits</button>
      </div>

      <Section title="Credits and expiry">
        {lots.length === 0 ? <div className="card text-slate-500">No credits.</div> : (
          <div className="card divide-y divide-slate-100 p-0">
            {lots.map((l) => {
              const expired = l.expiresAt && new Date(l.expiresAt) <= now;
              return (
                <div key={l.id} className="flex items-center justify-between gap-2 px-4 py-3">
                  <div>
                    <div className="font-semibold">{plural(l.remaining, 'credit')} <span className="font-normal text-slate-500">of {l.quantity}</span></div>
                    <div className="text-xs text-slate-500">{l.note || l.source} · added {fmtDate(l.createdAt)}</div>
                  </div>
                  <button className="text-sm text-brand font-semibold min-h-[44px]" onClick={() => { setExpiry(toDateInput(l.expiresAt)); setPanel({ lotId: l.id }); }}>
                    {expired ? 'Expired' : l.expiresAt ? `Expires ${fmtDate(l.expiresAt)}` : 'No expiry'}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </Section>

      <Section title={`Upcoming bookings (${upcoming.length})`}>
        {upcoming.length === 0 ? <div className="card text-slate-500">None.</div> : (
          <div className="card divide-y divide-slate-100 p-0">
            {upcoming.map(({ b, s }) => (
              <div key={b.id} className="flex items-center justify-between gap-2 px-4 py-3">
                <div>
                  <div className="font-semibold">{s.title}</div>
                  <div className="text-xs text-slate-500">{fmtDateTime(s.startsAt)}</div>
                </div>
                <div className="flex items-center gap-2">
                  {b.owesCredit && <Badge tone="red">Owes</Badge>}
                  <button className="text-sm text-red-700 font-semibold min-h-[44px]" onClick={() => setPanel({ cancel: b })}>Cancel</button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Section>

      <Section title="Booking history">
        {past.length === 0 ? <div className="card text-slate-500">None yet.</div> : (
          <div className="card divide-y divide-slate-100 p-0">
            {past.slice(0, 30).map(({ b, s }) => (
              <div key={b.id} className="flex items-center justify-between gap-2 px-4 py-3">
                <div>
                  <div className="font-semibold">{s.title}</div>
                  <div className="text-xs text-slate-500">{fmtDateTime(s.startsAt)}</div>
                </div>
                <BookingStatus b={b} s={s} />
              </div>
            ))}
          </div>
        )}
      </Section>

      <Section title="Credit history">
        <TxnList txns={txns} sessionTitle={sessionTitle} />
      </Section>

      <Section title="Details">
        {panel === 'edit' ? (
          <ProfileForm id={p.id} initial={{ fullName: p.fullName, email: p.email, phone: p.phone, emergencyContact: p.emergencyContact }} onSaved={close} />
        ) : (
          <button className="btn-ghost w-full" onClick={() => setPanel('edit')}>Edit details</button>
        )}
      </Section>

      <Sheet open={panel === 'add'} onClose={close} title={`Add credits for ${p.fullName}`}>
        <AddCreditsForm customerIds={[p.id]} onDone={close} />
      </Sheet>

      <Sheet open={panel === 'package'} onClose={close} title="Which package did they pay for?">
        <div className="space-y-2">
          {db.packages.filter((k) => k.active).map((k) => (
            <button key={k.id} className="card w-full text-left flex justify-between items-center" onClick={async () => { if (await run(() => api.assignPackage({ customerId: p.id, packageId: k.id }), `${plural(k.credits, 'credit')} added`)) close(); }}>
              <span className="font-semibold">{k.name}</span>
              <span className="text-slate-500">{plural(k.credits, 'credit')}{k.validityDays ? `, ${k.validityDays} days` : ''}</span>
            </button>
          ))}
        </div>
      </Sheet>

      <Sheet open={panel === 'remove'} onClose={close} title="Remove credits">
        <div className="space-y-3">
          <Field label={`How many? (they have ${bal})`}>
            <input className="input" type="number" min={1} max={bal} value={removeQty} onChange={(e) => setRemoveQty(Number(e.target.value))} />
          </Field>
          <Field label="Reason"><input className="input" placeholder="e.g. Added by mistake" value={removeNote} onChange={(e) => setRemoveNote(e.target.value)} /></Field>
          <button className="btn-danger w-full" onClick={async () => { if (await run(() => api.removeCredits({ customerId: p.id, quantity: removeQty, note: removeNote }), 'Credits removed')) close(); }}>Remove {plural(removeQty, 'credit')}</button>
        </div>
      </Sheet>

      <Sheet open={panel === 'book'} onClose={close} title={`Book ${p.fullName} onto…`}>
        {bal < 1 && <p className="mb-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">They have no credits, so the booking will be marked as owing a credit.</p>}
        <div className="divide-y divide-slate-100">
          {bookable.map((s) => {
            const full = (counts[s.id] ?? 0) >= s.capacity;
            return (
              <button key={s.id} className="w-full text-left py-3 flex justify-between items-center min-h-[44px]" onClick={() => bookOnto(s)}>
                <span><b>{fmtDateTime(s.startsAt)}</b> {s.title}</span>
                <Badge tone={full ? 'amber' : 'green'}>{full ? 'Full' : `${s.capacity - (counts[s.id] ?? 0)} left`}</Badge>
              </button>
            );
          })}
          {bookable.length === 0 && <p className="py-3 text-slate-500">No upcoming sessions to book.</p>}
        </div>
      </Sheet>

      <Sheet open={typeof panel === 'object' && panel !== null && 'lotId' in panel} onClose={close} title="Change expiry date">
        <div className="space-y-3">
          <Field label="Expires on" hint="Leave blank for no expiry">
            <input className="input" type="date" value={expiry} onChange={(e) => setExpiry(e.target.value)} />
          </Field>
          <button className="btn-primary w-full" onClick={async () => {
            if (typeof panel === 'object' && panel && 'lotId' in panel && (await run(() => api.setLotExpiry({ lotId: panel.lotId, expiresAt: fromDateInput(expiry) }), 'Expiry updated'))) close();
          }}>Save</button>
        </div>
      </Sheet>

      <Sheet open={typeof panel === 'object' && panel !== null && 'cancel' in panel} onClose={close} title="Cancel this booking?">
        {typeof panel === 'object' && panel && 'cancel' in panel && (
          <>
            <button className="btn-primary w-full" onClick={async () => { if (await run(() => api.cancel({ bookingId: panel.cancel.id, byAdmin: true, refund: true }), 'Cancelled and refunded')) close(); }}>
              {panel.cancel.owesCredit ? 'Cancel booking' : 'Cancel and refund credit'}
            </button>
            {!panel.cancel.owesCredit && (
              <button className="btn-ghost w-full mt-2" onClick={async () => { if (await run(() => api.cancel({ bookingId: panel.cancel.id, byAdmin: true, refund: false }), 'Cancelled, no refund')) close(); }}>Cancel, no refund</button>
            )}
          </>
        )}
      </Sheet>
    </Page>
  );
}
