import { FormEvent, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, DATA_MODE } from '../api';
import { brand } from '../brand';
import { Field } from '../components/ui';
import { useApp } from '../state';

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-brand flex flex-col">
      <div className="flex flex-col items-center text-white pt-14 pb-8 px-6">
        <img src={brand.logo} alt="" className="h-20 w-20 rounded-2xl shadow-lg" />
        <h1 className="text-3xl font-bold mt-4">{brand.name}</h1>
        <p className="text-white/80">{brand.tagline}</p>
      </div>
      <div className="flex-1 bg-slate-50 rounded-t-3xl px-5 pt-6 pb-10">
        <div className="max-w-sm mx-auto">{children}</div>
      </div>
    </div>
  );
}

export function Login() {
  const { run, showToast } = useApp();
  const nav = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const ok = await run(() => api.signIn(email, password));
    setBusy(false);
    if (ok) nav('/');
  };

  const demo = async (role: 'customer' | 'admin') => {
    const ok = await run(() => api.demoSignIn!(role));
    if (ok) {
      nav(role === 'admin' ? '/admin' : '/');
      showToast(role === 'admin' ? 'Viewing as the owner' : 'Viewing as Sarah, a customer');
    }
  };

  return (
    <Shell>
      {DATA_MODE === 'demo' && (
        <div className="card mb-6 border-accent/40 bg-amber-50">
          <p className="font-semibold mb-1">This is a demo</p>
          <p className="text-sm text-slate-600 mb-3">It uses sample data saved on this device only. Try it both ways:</p>
          <div className="grid grid-cols-2 gap-2">
            <button className="btn-primary" onClick={() => demo('customer')}>Try as customer</button>
            <button className="btn-accent" onClick={() => demo('admin')}>Try as owner</button>
          </div>
        </div>
      )}
      <h2 className="text-xl font-bold mb-4">Log in</h2>
      <form onSubmit={submit} className="space-y-3">
        <Field label="Email">
          <input className="input" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Field label="Password">
          <input className="input" type="password" autoComplete="current-password" required={DATA_MODE !== 'demo'} value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <button className="btn-primary w-full text-lg" disabled={busy}>{busy ? 'Logging in…' : 'Log in'}</button>
      </form>
      <p className="text-center mt-6 text-slate-600">
        New here? <Link to="/signup" className="font-semibold text-brand underline">Create an account</Link>
      </p>
    </Shell>
  );
}

export function SignUp() {
  const { run } = useApp();
  const nav = useNavigate();
  const [f, setF] = useState({ fullName: '', email: '', phone: '', password: '' });
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const ok = await run(() => api.signUp(f), 'Welcome to Wymeswold Fitness!');
    setBusy(false);
    if (ok) nav('/');
  };

  return (
    <Shell>
      <h2 className="text-xl font-bold mb-4">Create your account</h2>
      <form onSubmit={submit} className="space-y-3">
        <Field label="Full name">
          <input className="input" autoComplete="name" required value={f.fullName} onChange={set('fullName')} />
        </Field>
        <Field label="Email" hint="If you've trained with us before, use the email we have for you and your credits will be waiting.">
          <input className="input" type="email" autoComplete="email" required value={f.email} onChange={set('email')} />
        </Field>
        <Field label="Mobile number (optional)">
          <input className="input" type="tel" autoComplete="tel" value={f.phone} onChange={set('phone')} />
        </Field>
        <Field label="Password" hint="At least 8 characters">
          <input className="input" type="password" autoComplete="new-password" required minLength={8} value={f.password} onChange={set('password')} />
        </Field>
        <button className="btn-primary w-full text-lg" disabled={busy}>{busy ? 'Creating account…' : 'Create account'}</button>
      </form>
      <p className="text-center mt-6 text-slate-600">
        Already have an account? <Link to="/login" className="font-semibold text-brand underline">Log in</Link>
      </p>
    </Shell>
  );
}
