import { FormEvent, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api';
import type { Package } from '../../domain/types';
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
