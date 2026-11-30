import { useState } from 'react';
import { api } from '../../api';
import { balance, usableLots } from '../../domain/engine';
import type { Package } from '../../domain/types';
import { fmtDate, fmtMoney, plural, REASON_LABEL } from '../../lib/format';
import { useApp, useData } from '../../state';
import { Badge, Page, Section, Sheet } from '../../components/ui';

export function TxnList({ txns, sessionTitle }: { txns: { id: string; change: number; reason: string; note: string; createdAt: string; bookingId: string | null }[]; sessionTitle?: (bookingId: string) => string | undefined }) {
  if (txns.length === 0) return <div className="card text-slate-500">No history yet.</div>;
  return (
    <div className="card divide-y divide-slate-100 p-0">
      {txns.map((t) => (
        <div key={t.id} className="flex items-center justify-between gap-3 px-4 py-3">
          <div className="min-w-0">
            <div className="font-medium">{REASON_LABEL[t.reason] ?? t.reason}</div>
            <div className="text-xs text-slate-500 truncate">
              {fmtDate(t.createdAt)}
              {t.bookingId && sessionTitle?.(t.bookingId) ? ` · ${sessionTitle(t.bookingId)}` : ''}
              {t.note ? ` · ${t.note}` : ''}
            </div>
          </div>
          <div className={`font-bold tabular-nums ${t.change > 0 ? 'text-green-700' : t.change < 0 ? 'text-slate-900' : 'text-slate-400'}`}>
            {t.change > 0 ? `+${t.change}` : t.change}
          </div>
        </div>
      ))}
    </div>
  );
}

export function Credits() {
  const { run } = useApp();
  const { db, me } = useData();
  const [buying, setBuying] = useState<Package | null>(null);
  const [busy, setBusy] = useState(false);
  const now = new Date();
  const bal = balance(db, me.id, now);
  const lots = usableLots(db, me.id, now);
  const pending = db.purchases.filter((p) => p.customerId === me.id && p.status === 'pending');
  const pkgName = (id: string) => db.packages.find((p) => p.id === id)?.name ?? 'Package';
  const txns = db.txns.filter((t) => t.customerId === me.id && t.change !== 0).sort((a, z) => z.createdAt.localeCompare(a.createdAt));
  const sessionTitle = (bookingId: string) => {
    const b = db.bookings.find((x) => x.id === bookingId);
    const s = b && db.sessions.find((x) => x.id === b.sessionId);
    return s ? `${s.title}, ${fmtDate(s.startsAt)}` : undefined;
  };

  const confirm = async () => {
    if (!buying) return;
    setBusy(true);
    const ok = await run(() => api.requestPurchase(buying.id), "Thanks! Your credits will be added once the payment's received.");
    setBusy(false);
    if (ok) setBuying(null);
  };

  return (
    <Page title="My credits">
      <div className="card bg-brand text-white border-brand">
        <div className="text-white/80 text-sm">Available credits</div>
        <div className="text-5xl font-bold">{bal}</div>
        {lots.some((l) => l.expiresAt) && (
          <ul className="mt-2 space-y-0.5 text-sm text-white/90">
            {lots.filter((l) => l.expiresAt).map((l) => (
              <li key={l.id}>{plural(l.remaining, 'credit')} expire on {fmtDate(l.expiresAt!)}</li>
            ))}
          </ul>
        )}
      </div>

      {pending.length > 0 && (
        <Section title="Waiting for payment">
          <div className="space-y-2">
            {pending.map((p) => (
              <div key={p.id} className="card flex items-center justify-between">
                <div>
                  <div className="font-semibold">{pkgName(p.packageId)}</div>
                  <div className="text-xs text-slate-500">Requested {fmtDate(p.createdAt)}</div>
                </div>
                <Badge tone="amber">Pending</Badge>
              </div>
            ))}
          </div>
        </Section>
      )}

      <Section title="Buy credits">
        <div className="space-y-2">
          {db.packages.filter((p) => p.active).map((p) => (
            <button key={p.id} className="card w-full flex items-center justify-between text-left active:scale-[0.99]" onClick={() => setBuying(p)}>
              <div>
                <div className="font-semibold">{p.name}</div>
                <div className="text-sm text-slate-500">
                  {plural(p.credits, 'session')}
                  {p.credits > 1 ? ` · ${fmtMoney(Math.round(p.pricePence / p.credits))} each` : ''}
                  {p.validityDays ? ` · use within ${Math.round(p.validityDays / 30)} months` : ''}
                </div>
              </div>
              <div className="text-xl font-bold text-brand">{fmtMoney(p.pricePence)}</div>
            </button>
          ))}
        </div>
      </Section>

      <Section title="History">
        <TxnList txns={txns} sessionTitle={sessionTitle} />
      </Section>

      <Sheet open={!!buying} onClose={() => setBuying(null)} title={buying ? `Buy ${buying.name}` : ''}>
        {buying && (
          <>
            <p className="mb-3 text-slate-700">Pay <b>{fmtMoney(buying.pricePence)}</b> by bank transfer to:</p>
            <dl className="card bg-slate-50 grid grid-cols-[auto,1fr] gap-x-4 gap-y-1 text-sm mb-3">
              <dt className="text-slate-500">Name</dt><dd className="font-semibold">{db.settings.bank.accountName}</dd>
              <dt className="text-slate-500">Sort code</dt><dd className="font-semibold tabular-nums">{db.settings.bank.sortCode}</dd>
              <dt className="text-slate-500">Account</dt><dd className="font-semibold tabular-nums">{db.settings.bank.accountNumber}</dd>
              <dt className="text-slate-500">Reference</dt><dd className="font-semibold">{me.fullName}</dd>
            </dl>
            <p className="mb-4 text-sm text-slate-500">Tap below once you've paid. Your {plural(buying.credits, 'credit')} will appear as soon as the payment is confirmed.</p>
            <button className="btn-primary w-full" disabled={busy} onClick={confirm}>{busy ? 'Sending…' : "I've sent the payment"}</button>
            <button className="btn-ghost w-full mt-2" onClick={() => setBuying(null)}>Not now</button>
          </>
        )}
      </Sheet>
    </Page>
  );
}
