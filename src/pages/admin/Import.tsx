import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api';
import { parseCustomerCsv } from '../../domain/csv';
import type { ImportRow } from '../../domain/engine';
import { fmtDate } from '../../lib/format';
import { useApp } from '../../state';
import { Page, Section } from '../../components/ui';

const TEMPLATE = 'name,email,phone,credits,expiry\nJo Bloggs,jo@example.com,07700 900123,4,31/03/2027\n';

export function ImportCustomers() {
  const { run } = useApp();
  const [parsed, setParsed] = useState<{ rows: ImportRow[]; errors: { line: number; message: string }[] } | null>(null);
  const [result, setResult] = useState<{ created: number; updated: number } | null>(null);
  const [busy, setBusy] = useState(false);

  const onFile = async (file: File | undefined) => {
    setResult(null);
    if (!file) return;
    setParsed(parseCustomerCsv(await file.text()));
  };

  const doImport = async () => {
    if (!parsed) return;
    setBusy(true);
    await run(async () => setResult(await api.importCustomers(parsed.rows)), 'Import complete');
    setBusy(false);
    setParsed(null);
  };

  return (
    <Page title="Import customers" action={<Link to="/admin/customers" className="text-sm font-semibold text-brand">Customers</Link>}>
      <div className="card space-y-2 text-sm text-slate-700">
        <p>Bring your existing customers and their credit balances across from a spreadsheet.</p>
        <ol className="list-decimal pl-5 space-y-1">
          <li>In Excel or Google Sheets, make columns: <b>name, email, phone, credits, expiry</b>. Only name is required.</li>
          <li>Expiry dates look like <b>31/03/2027</b>. Leave blank for no expiry.</li>
          <li>Save or download it as a <b>CSV</b> file and choose it below.</li>
        </ol>
        <p>If an email matches someone already here, their credits are added to that person.</p>
        <a className="font-semibold text-brand underline" href={`data:text/csv;charset=utf-8,${encodeURIComponent(TEMPLATE)}`} download="wymeswold-import-template.csv">Download a template</a>
      </div>

      <label className="btn-primary w-full cursor-pointer">
        Choose CSV file
        <input type="file" accept=".csv,text/csv" className="sr-only" onChange={(e) => onFile(e.target.files?.[0])} />
      </label>

      {result && (
        <div className="card bg-green-50 border-green-200">
          <p className="font-semibold text-green-900">{result.created} new customers added, {result.updated} existing customers updated.</p>
        </div>
      )}

      {parsed && (
        <>
          {parsed.errors.length > 0 && (
            <Section title={`${parsed.errors.length} rows skipped`}>
              <div className="card bg-amber-50 border-amber-200 text-sm space-y-1">
                {parsed.errors.map((er) => <div key={er.line}>Line {er.line}: {er.message}</div>)}
              </div>
            </Section>
          )}
          <Section title={`${parsed.rows.length} rows ready`}>
            <div className="card p-0 divide-y divide-slate-100 max-h-80 overflow-y-auto">
              {parsed.rows.map((r) => (
                <div key={r.line} className="flex justify-between gap-2 px-4 py-2 text-sm">
                  <div className="min-w-0">
                    <div className="font-semibold truncate">{r.fullName}</div>
                    <div className="text-xs text-slate-500 truncate">{r.email || 'no email'}</div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-semibold">{r.credits} credits</div>
                    <div className="text-xs text-slate-500">{r.expiresAt ? `exp ${fmtDate(r.expiresAt)}` : 'no expiry'}</div>
                  </div>
                </div>
              ))}
            </div>
          </Section>
          <button className="btn-accent w-full" disabled={busy || parsed.rows.length === 0} onClick={doImport}>
            {busy ? 'Importing…' : `Import ${parsed.rows.length} customers`}
          </button>
        </>
      )}
    </Page>
  );
}
