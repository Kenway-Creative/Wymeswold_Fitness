import { FormEvent, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api';
import type { Package, Profile } from '../../domain/types';
import { useApp, useData } from '../../state';
import { Field, Page, Section } from '../../components/ui';
import { SignOutButtons } from '../customer/Profile';
import { ChevronIcon } from '../../components/icons';

function PackageRow({ p }: { p: Package }) {
  const { run } = useApp();
  const [f, setF] = useState({ name: p.name, price: (p.pricePence / 100).toFixed(2), credits: p.credits, validity: p.validityDays ?? '', active: p.active });
  const save = (e: FormEvent) => {
    e.preventDefault();
    run(() => api.updatePackage({
      id: p.id, name: f.name, pricePence: Math.round(Number(f.price) * 100), credits: Number(f.credits),
      validityDays: f.validity === '' ? null : Number(f.validity), active: f.active,
    }), `${f.name} saved`);
  };
  return (
    <form onSubmit={save} className="card space-y-2">
      <Field label="Name"><input className="input" required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
      <div className="grid grid-cols-3 gap-2">
        <Field label="Price (£)"><input className="input" type="number" step="0.01" min={0} required value={f.price} onChange={(e) => setF({ ...f, price: e.target.value })} /></Field>
        <Field label="Credits"><input className="input" type="number" min={1} required value={f.credits} onChange={(e) => setF({ ...f, credits: Number(e.target.value) })} /></Field>
        <Field label="Expires (days)"><input className="input" type="number" min={1} placeholder="Never" value={f.validity} onChange={(e) => setF({ ...f, validity: e.target.value === '' ? '' : Number(e.target.value) })} /></Field>
      </div>
      <div className="flex items-center justify-between">
        <label className="flex items-center gap-2 min-h-[44px]">
          <input type="checkbox" className="h-5 w-5 accent-brand" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} />
          <span>Show to customers</span>
        </label>
        <button className="btn-primary">Save</button>
      </div>
    </form>
  );
}


function Permissions() {
  const { run } = useApp();
  const { db, me } = useData();
  const [allowed, setAllowed] = useState(false);
  const [search, setSearch] = useState('');
  const [pending, setPending] = useState(false);
  const [confirm, setConfirm] = useState<{ id: string; role: Profile['role']; name: string } | null>(null);
  useEffect(() => {
    let active = true;
    setAllowed(false);
    api.canManagePermissions?.().then((ok) => { if (active) setAllowed(ok); }).catch(() => undefined);
    return () => { active = false; };
  }, [me.id, me.role]);
  if (!allowed) return null;
  const query = search.trim().toLowerCase();
  const people = db.profiles.filter(p => p.id !== me.id &&
    (!query || (p.fullName + ' ' + p.email).toLowerCase().includes(query)))
    .sort((a, b) => Number(b.role === 'admin') - Number(a.role === 'admin') || a.fullName.localeCompare(b.fullName));
  const save = async () => {
    if (!confirm || pending || !api.setUserRole) return;
    const change = confirm;
    const next = change.role === 'admin' ? 'customer' : 'admin';
    setPending(true);
    try {
      await run(() => api.setUserRole!(change.id, next, change.role), next === 'admin' ? 'Admin access granted' : 'Admin access removed');
    } finally { setPending(false); setConfirm(null); }
  };
  return (
    <Section title="Manage permissions">
      <div className="card space-y-3">
        <p className="font-semibold">Your account: Owner (protected)</p>
        <p className="text-sm">Only you can change admin access. Admins can manage all customers, bookings, credits and settings. Removing access keeps the member's account and records.</p>
        <Field label="Find a member"><input className="input" type="search" value={search} onChange={e => setSearch(e.target.value)} placeholder="Name or email" /></Field>
        {people.length === 0 && <p className="text-sm">No matching members.</p>}
        {people.map(p => (
          <div key={p.id} className="border-t pt-3 space-y-2">
            <div className="break-words"><p className="font-semibold">{p.fullName}</p><p className="text-sm">{p.email}</p><p className="text-sm">{p.role === 'admin' ? 'Admin' : 'Customer'}{!p.userId && ' · No login yet'}</p></div>
            {confirm?.id === p.id ? <div className="space-y-2">
              <p className="text-sm" role="alert">{confirm.role === 'admin' ? 'Remove admin access from' : 'Grant full admin access to'} {confirm.name}?</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" className="btn-primary" disabled={pending} onClick={save}>{pending ? 'Saving…' : 'Confirm change'}</button>
                <button type="button" className="btn-secondary" disabled={pending} onClick={() => setConfirm(null)}>Cancel</button>
              </div>
            </div> : <button type="button" className="btn-secondary" disabled={!p.userId || pending} onClick={() => setConfirm({ id: p.id, role: p.role, name: p.fullName })}>{p.role === 'admin' ? 'Remove admin access' : 'Make admin'}</button>}
          </div>
        ))}
      </div>
    </Section>
  );
}

export function AdminSettings() {
  const { run } = useApp();
  const { db } = useData();
  const [s, setS] = useState(db.settings);
  const save = (e: FormEvent) => {
    e.preventDefault();
    run(() => api.updateSettings(s), 'Settings saved');
  };
  const bank = (k: keyof typeof s.bank) => (e: React.ChangeEvent<HTMLInputElement>) => setS({ ...s, bank: { ...s.bank, [k]: e.target.value } });

  return (
    <Page title="Settings">
      <Link to="/admin/import" className="card flex items-center justify-between"><span className="font-semibold">Import customers from a spreadsheet</span><ChevronIcon /></Link>

      <Permissions />

      <Section title="Booking rules and bank details">
        <form onSubmit={save} className="card space-y-3">
          <Field label="Cancel for a refund up to (hours before)">
            <input className="input" type="number" min={0} value={s.cancellationWindowHours} onChange={(e) => setS({ ...s, cancellationWindowHours: Number(e.target.value) })} />
          </Field>
          <Field label="Warn customers when credits drop to">
            <input className="input" type="number" min={0} value={s.lowCreditThreshold} onChange={(e) => setS({ ...s, lowCreditThreshold: Number(e.target.value) })} />
          </Field>
          <Field label="Account name"><input className="input" value={s.bank.accountName} onChange={bank('accountName')} /></Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Sort code"><input className="input" inputMode="numeric" value={s.bank.sortCode} onChange={bank('sortCode')} /></Field>
            <Field label="Account number"><input className="input" inputMode="numeric" value={s.bank.accountNumber} onChange={bank('accountNumber')} /></Field>
          </div>
          <button className="btn-primary w-full">Save settings</button>
        </form>
      </Section>

      <Section title="Packages and prices">
        <div className="space-y-2">{db.packages.map((p) => <PackageRow key={p.id} p={p} />)}</div>
      </Section>

      <SignOutButtons />
    </Page>
  );
}
