import { FormEvent, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../../api';
import type { Session } from '../../domain/types';
import { dayKey, fmtDay, fmtTime, fromDateTimeInputs, toDateInput } from '../../lib/format';
import { useApp, useData } from '../../state';
import { Badge, Empty, Field, Page } from '../../components/ui';
import { ChevronIcon } from '../../components/icons';

export function AdminSessions() {
  const { db, counts } = useData();
  const [tab, setTab] = useState<'upcoming' | 'past'>('upcoming');
  const now = Date.now();
  const list = db.sessions
    .filter((s) => (tab === 'upcoming' ? new Date(s.startsAt).getTime() > now - 3 * 3600_000 : new Date(s.startsAt).getTime() <= now))
    .sort((a, z) => (tab === 'upcoming' ? a.startsAt.localeCompare(z.startsAt) : z.startsAt.localeCompare(a.startsAt)));
  let lastDay = '';

  return (
    <Page title="Sessions" action={<Link to="/admin/sessions/new" className="btn-primary">+ New</Link>}>
      <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-200 p-1">
        {(['upcoming', 'past'] as const).map((t) => (
          <button key={t} className={`rounded-lg min-h-[40px] font-semibold capitalize ${tab === t ? 'bg-white shadow-sm' : 'text-slate-600'}`} onClick={() => setTab(t)}>{t}</button>
        ))}
      </div>
      {list.length === 0 && <Empty>No {tab} sessions.</Empty>}
      <div className="space-y-2">
        {list.map((s) => {
          const header = dayKey(s.startsAt) !== lastDay;
          lastDay = dayKey(s.startsAt);
          const n = counts[s.id] ?? 0;
          const unmarked = tab === 'past' && db.bookings.some((b) => b.sessionId === s.id && b.status === 'booked' && b.attendance === 'unmarked');
          return (
            <div key={s.id}>
              {header && <div className="text-xs font-semibold text-slate-500 mt-3 mb-1">{fmtDay(s.startsAt)}</div>}
              <Link to={`/admin/sessions/${s.id}`} className="card flex items-center gap-3">
                <div className="flex-1 min-w-0">
                  <div className="font-bold">{fmtTime(s.startsAt)} <span className="font-semibold text-slate-700">{s.title}</span></div>
                  <div className="text-sm text-slate-500 truncate">{s.location}{s.seriesId ? ' · weekly' : ''}</div>
                </div>
                {unmarked && <Badge tone="amber">Mark</Badge>}
                {s.status === 'cancelled' ? <Badge tone="red">Cancelled</Badge> : <Badge tone={n >= s.capacity ? 'amber' : 'brand'}>{n}/{s.capacity}</Badge>}
                <ChevronIcon />
              </Link>
            </div>
          );
        })}
      </div>
    </Page>
  );
}

export function SessionForm({ initial, onSubmit, submitLabel, allowRepeat }: {
  initial?: Session;
  onSubmit(v: { title: string; startsAt: string; durationMinutes: number; location: string; capacity: number; notes: string; weeks: number }): Promise<boolean>;
  submitLabel: string;
  allowRepeat?: boolean;
}) {
  const { db } = useData();
  const last = [...db.sessions].sort((a, z) => z.startsAt.localeCompare(a.startsAt))[0];
  const [f, setF] = useState({
    title: initial?.title ?? last?.title ?? 'Bootcamp',
    date: initial ? toDateInput(initial.startsAt) : toDateInput(new Date(Date.now() + 86400_000).toISOString()),
    time: initial ? fmtTime(initial.startsAt) : '18:30',
    durationMinutes: initial?.durationMinutes ?? 45,
    location: initial?.location ?? last?.location ?? '',
    capacity: initial?.capacity ?? 14,
    notes: initial?.notes ?? '',
    repeat: false,
    weeks: 8,
  });
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    await onSubmit({
      title: f.title, startsAt: fromDateTimeInputs(f.date, f.time), durationMinutes: Number(f.durationMinutes), location: f.location,
      capacity: Number(f.capacity), notes: f.notes, weeks: f.repeat ? Number(f.weeks) : 1,
    });
    setBusy(false);
  };
  return (
    <form onSubmit={submit} className="card space-y-3">
      <Field label="Session name"><input className="input" required value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Date"><input className="input" type="date" required value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
        <Field label="Start time"><input className="input" type="time" required value={f.time} onChange={(e) => setF({ ...f, time: e.target.value })} /></Field>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Length (minutes)"><input className="input" type="number" min={10} step={5} required value={f.durationMinutes} onChange={(e) => setF({ ...f, durationMinutes: Number(e.target.value) })} /></Field>
        <Field label="Max people"><input className="input" type="number" min={1} required value={f.capacity} onChange={(e) => setF({ ...f, capacity: Number(e.target.value) })} /></Field>
      </div>
      <Field label="Location"><input className="input" required value={f.location} onChange={(e) => setF({ ...f, location: e.target.value })} /></Field>
      <Field label="Notes (optional)"><input className="input" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field>
      {allowRepeat && (
        <div className="rounded-xl bg-slate-50 p-3">
          <label className="flex items-center gap-3 min-h-[44px]">
            <input type="checkbox" className="h-5 w-5 accent-brand" checked={f.repeat} onChange={(e) => setF({ ...f, repeat: e.target.checked })} />
            <span className="font-medium">Repeat every week</span>
          </label>
          {f.repeat && (
            <Field label="For how many weeks?">
              <input className="input" type="number" min={2} max={52} value={f.weeks} onChange={(e) => setF({ ...f, weeks: Number(e.target.value) })} />
            </Field>
          )}
        </div>
      )}
      <button className="btn-primary w-full" disabled={busy}>{busy ? 'Saving…' : submitLabel}</button>
    </form>
  );
}

export function NewSession() {
  const { run } = useApp();
  const nav = useNavigate();
  return (
    <Page title="New session">
      <SessionForm
        allowRepeat
        submitLabel="Create session"
        onSubmit={async ({ weeks, ...template }) => {
          const ok = await run(() => api.createSessions({ template, weeks }), weeks > 1 ? `${weeks} weekly sessions created` : 'Session created');
          if (ok) nav('/admin/sessions');
          return ok;
        }}
      />
    </Page>
  );
}
