import { FormEvent, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../../api';
import { useApp, useData } from '../../state';
import { Field, Page } from '../../components/ui';

export function ProfileForm({ id, initial, onSaved }: { id: string; initial: { fullName: string; email: string; phone: string; emergencyContact: string }; onSaved?: () => void }) {
  const { run } = useApp();
  const [f, setF] = useState(initial);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const ok = await run(() => api.updateProfile(id, f), 'Details saved');
    setBusy(false);
    if (ok) onSaved?.();
  };
  return (
    <form onSubmit={submit} className="card space-y-3">
      <Field label="Full name"><input className="input" required value={f.fullName} onChange={set('fullName')} /></Field>
      <Field label="Email"><input className="input" type="email" value={f.email} onChange={set('email')} /></Field>
      <Field label="Mobile"><input className="input" type="tel" value={f.phone} onChange={set('phone')} /></Field>
      <Field label="Emergency contact" hint="Name and number of someone to call in an emergency">
        <input className="input" value={f.emergencyContact} onChange={set('emergencyContact')} />
      </Field>
      <button className="btn-primary w-full" disabled={busy}>{busy ? 'Saving…' : 'Save details'}</button>
    </form>
  );
}

export function SignOutButtons() {
  const { run } = useApp();
  const nav = useNavigate();
  return (
    <div className="space-y-2">
      <button className="btn-ghost w-full" onClick={async () => { await run(() => api.signOut()); nav('/login'); }}>Log out</button>
      {api.demoReset && (
        <button className="btn-ghost w-full text-slate-500" onClick={async () => { await run(async () => { await api.demoReset!(); await api.signOut(); }, 'Demo data reset'); nav('/login'); }}>
          Reset demo data
        </button>
      )}
    </div>
  );
}

export function Profile() {
  const { me } = useData();
  return (
    <Page title="My details">
      <ProfileForm id={me.id} initial={{ fullName: me.fullName, email: me.email, phone: me.phone, emergencyContact: me.emergencyContact }} />
      <SignOutButtons />
    </Page>
  );
}
