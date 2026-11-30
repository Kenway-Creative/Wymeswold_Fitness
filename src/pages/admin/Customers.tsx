import { FormEvent, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../../api';
import { balance } from '../../domain/engine';
import { useApp, useData } from '../../state';
import { Badge, Empty, Field, Page } from '../../components/ui';
import { ChevronIcon } from '../../components/icons';

export function AdminCustomers() {
  const { db } = useData();
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState('');
  const filter = params.get('filter') ?? 'all';
  const now = new Date();
  const owing = new Set(db.bookings.filter((b) => b.status === 'booked' && b.owesCredit).map((b) => b.customerId));
  const rows = db.profiles
    .filter((p) => p.role === 'customer')
    .map((p) => ({ p, bal: balance(db, p.id, now) }))
    .filter(({ p }) => (p.fullName + ' ' + p.email + ' ' + p.phone).toLowerCase().includes(q.toLowerCase()))
    .filter(({ p, bal }) => (filter === 'low' ? bal <= db.settings.lowCreditThreshold : filter === 'owing' ? owing.has(p.id) : filter === 'nologin' ? !p.userId : true))
    .sort((a, z) => a.p.fullName.localeCompare(z.p.fullName));
  const filters = [
    ['all', 'All'],
    ['low', 'Low credits'],
    ['owing', 'Owes credit'],
    ['nologin', 'No login'],
  ];

  return (
    <Page title="Customers" action={<Link to="/admin/customers/new" className="btn-primary">+ Add</Link>}>
      <input className="input" placeholder="Search name, email or phone" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="flex gap-2 overflow-x-auto -mx-4 px-4">
        {filters.map(([k, label]) => (
          <button key={k} className={`shrink-0 rounded-full px-4 min-h-[36px] text-sm font-semibold ${filter === k ? 'bg-brand text-white' : 'bg-white border border-slate-200 text-slate-700'}`} onClick={() => setParams(k === 'all' ? {} : { filter: k })}>
            {label}
          </button>
        ))}
      </div>
      <div className="flex justify-between text-sm text-slate-500">
        <span>{rows.length} customers</span>
        <Link to="/admin/import" className="font-semibold text-brand">Import from spreadsheet</Link>
      </div>
      {rows.length === 0 && <Empty>No customers match.</Empty>}
      <div className="card divide-y divide-slate-100 p-0">
        {rows.map(({ p, bal }) => (
          <Link key={p.id} to={`/admin/customers/${p.id}`} className="flex items-center gap-3 px-4 py-3 min-h-[56px]">
            <div className="flex-1 min-w-0">
              <div className="font-semibold truncate">{p.fullName}</div>
              <div className="text-xs text-slate-500 truncate">{p.email || p.phone || 'No contact details'}{!p.userId ? ' · no login' : ''}</div>
            </div>
            {owing.has(p.id) && <Badge tone="red">Owes</Badge>}
            <Badge tone={bal <= db.settings.lowCreditThreshold ? 'amber' : 'brand'}>{bal}</Badge>
            <ChevronIcon />
          </Link>
        ))}
      </div>
    </Page>
  );
}

export function NewCustomer() {
  const { run, refresh } = useApp();
  const nav = useNavigate();
  const [f, setF] = useState({ fullName: '', email: '', phone: '' });
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const ok = await run(() => api.createCustomer(f), `${f.fullName} added`);
    setBusy(false);
    if (ok) {
      await refresh();
      nav('/admin/customers');
    }
  };
  return (
    <Page title="Add customer">
      <p className="text-sm text-slate-600">They don't need to use the app. If they sign up later with this email, their account links to this record automatically.</p>
      <form onSubmit={submit} className="card space-y-3">
        <Field label="Full name"><input className="input" required value={f.fullName} onChange={(e) => setF({ ...f, fullName: e.target.value })} /></Field>
        <Field label="Email (optional)"><input className="input" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
        <Field label="Mobile (optional)"><input className="input" type="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
        <button className="btn-primary w-full" disabled={busy}>{busy ? 'Adding…' : 'Add customer'}</button>
      </form>
    </Page>
  );
}
