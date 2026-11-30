import { FormEvent, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api';
import type { AddReason } from '../../api/types';
import { balance } from '../../domain/engine';
import { fmtDate, fmtMoney, fromDateInput, plural, toDateInput } from '../../lib/format';
import { useApp, useData } from '../../state';
import { Empty, Field, Page, Section } from '../../components/ui';

export function AddCreditsForm({ customerIds, onDone }: { customerIds: string[]; onDone?: () => void }) {
  const { run } = useApp();
  const [qty, setQty] = useState(1);
  const [reason, setReason] = useState<AddReason>('manual_add');
  const [expiry, setExpiry] = useState(toDateInput(new Date(Date.now() + 90 * 86400_000).toISOString()));
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const ok = await run(
      () => api.addCredits({ customerIds, quantity: qty, expiresAt: fromDateInput(expiry), reason, note }),
      customerIds.length > 1 ? `${plural(qty, 'credit')} added to ${customerIds.length} customers` : `${plural(qty, 'credit')} added`,
    );
    setBusy(false);
    if (ok) onDone?.();
  };
  return (
    <form onSubmit={submit} className="space-y-3">
      <Field label="How many credits?">
        <div className="flex gap-2">
          {[1, 4, 8].map((n) => (
            <button type="button" key={n} className={`btn flex-1 ${qty === n ? 'bg-brand text-white' : 'bg-slate-100'}`} onClick={() => setQty(n)}>{n}</button>
          ))}
          <input className="input w-24" type="number" min={1} value={qty} onChange={(e) => setQty(Number(e.target.value))} aria-label="Other amount" />
        </div>
      </Field>
      <Field label="Type">
        <select className="input" value={reason} onChange={(e) => setReason(e.target.value as AddReason)}>
          <option value="manual_add">Paid (cash or bank transfer)</option>
          <option value="promo">Free or promotional</option>
          <option value="correction">Correction</option>
        </select>
      </Field>
      <Field label="Expires on" hint="Leave blank for no expiry">
        <input className="input" type="date" value={expiry} onChange={(e) => setExpiry(e.target.value)} />
      </Field>
      <Field label="Note (optional)"><input className="input" placeholder="e.g. Paid by transfer 3 Dec" value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      <button className="btn-primary w-full" disabled={busy || customerIds.length === 0}>
        {busy ? 'Adding…' : customerIds.length > 1 ? `Add to ${customerIds.length} customers` : 'Add credits'}
      </button>
    </form>
  );
}

export function AdminCredits() {
  const { run } = useApp();
  const { db } = useData();
  const [selected, setSelected] = useState<string[]>([]);
  const [q, setQ] = useState('');
  const now = new Date();
  const pending = db.purchases.filter((p) => p.status === 'pending').sort((a, z) => a.createdAt.localeCompare(z.createdAt));
  const name = (id: string) => db.profiles.find((p) => p.id === id)?.fullName ?? 'Unknown';
  const pkg = (id: string) => db.packages.find((p) => p.id === id);
  const customers = db.profiles.filter((p) => p.role === 'customer').sort((a, z) => a.fullName.localeCompare(z.fullName));
  const shown = customers.filter((c) => c.fullName.toLowerCase().includes(q.toLowerCase()));
  const toggle = (id: string) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  return (
    <Page title="Credits">
      <Section title="Payments to confirm">
        {pending.length === 0 && <Empty>No payments waiting.</Empty>}
        <div className="space-y-2">
          {pending.map((p) => {
            const k = pkg(p.packageId);
            return (
              <div key={p.id} className="card">
                <div className="flex justify-between">
                  <Link to={`/admin/customers/${p.customerId}`} className="font-semibold">{name(p.customerId)}</Link>
                  <span className="font-bold">{k ? fmtMoney(k.pricePence) : ''}</span>
                </div>
                <div className="text-sm text-slate-500">{k?.name} · {plural(k?.credits ?? 0, 'credit')} · requested {fmtDate(p.createdAt)}</div>
                <p className="text-xs text-slate-500 mt-1">Check your bank for a payment with the reference "{name(p.customerId)}".</p>
                <div className="grid grid-cols-2 gap-2 mt-3">
                  <button className="btn-primary" onClick={() => run(() => api.markPurchasePaid(p.id), 'Payment confirmed, credits added')}>Payment received</button>
                  <button className="btn-ghost" onClick={() => run(() => api.rejectPurchase(p.id), 'Request declined')}>Decline</button>
                </div>
              </div>
            );
          })}
        </div>
      </Section>

      <Section title="Add credits to several people">
        <div className="card space-y-3">
          <div className="flex items-center gap-2">
            <input className="input" placeholder="Filter names" value={q} onChange={(e) => setQ(e.target.value)} />
            <button className="btn-ghost shrink-0" onClick={() => setSelected(selected.length === shown.length ? [] : shown.map((c) => c.id))}>
              {selected.length === shown.length && shown.length > 0 ? 'None' : 'All'}
            </button>
          </div>
          <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 -mx-1">
            {shown.map((c) => (
              <label key={c.id} className="flex items-center gap-3 px-1 min-h-[48px]">
                <input type="checkbox" className="h-5 w-5 accent-brand" checked={selected.includes(c.id)} onChange={() => toggle(c.id)} />
                <span className="flex-1">{c.fullName}</span>
                <span className="text-sm text-slate-500">{balance(db, c.id, now)}</span>
              </label>
            ))}
          </div>
          <div className="text-sm font-semibold">{selected.length} selected</div>
          <AddCreditsForm customerIds={selected} onDone={() => setSelected([])} />
        </div>
      </Section>
    </Page>
  );
}
