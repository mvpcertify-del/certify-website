import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../../lib/supabase';
import DataTable from '../../components/ui/DataTable';

// One list of every numbered document (client, 29 Dec: auto numbers for all transactions and vouchers, with
// the code of the document). Read from the `document_register` view (supabase/phase72_document_numbers.sql).
const TYPES = [
  ['SI', 'Sales Invoice'], ['RVB', 'Receipt Voucher - Bank'], ['RVC', 'Receipt Voucher - Card'], ['RVH', 'Receipt Voucher - Cash'],
  ['RVO', 'Receipt Voucher - Other'], ['PV', 'Payment Voucher'], ['JE', 'Journal Entry'],
];
const money = (n, c) => `${c || ''} ${Number(n || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`.trim();

export default function DocumentRegister() {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const [type, setType] = useState('');
  const [q, setQ] = useState('');

  useEffect(() => {
    let live = true;
    (async () => {
      const { data, error: err } = await supabase.from('document_register').select('*').order('doc_date', { ascending: false }).limit(5000);
      if (!live) return;
      if (err) {
        setError(/document_register|does not exist/i.test(err.message) ? 'The register is not set up yet. Run supabase/phase72_document_numbers.sql in Supabase.' : err.message);
        setRows([]);
      } else setRows(data || []);
    })();
    return () => { live = false; };
  }, []);

  const shown = useMemo(() => (rows || [])
    .filter((r) => !type || r.code === type)
    .filter((r) => !q.trim() || `${r.doc_number} ${r.party || ''}`.toLowerCase().includes(q.trim().toLowerCase()))
    .map((r) => ({ ...r, id: `${r.code}-${r.id}` })), [rows, type, q]);

  const columns = [
    { key: 'doc_number', label: 'Document no.', render: (v) => <code dir="ltr">{v}</code> },
    { key: 'doc_type', label: 'Document' },
    { key: 'doc_date', label: 'Date', render: (v) => (v ? new Date(v).toLocaleDateString() : '—') },
    { key: 'party', label: 'Party / description', render: (v) => v || '—' },
    { key: 'amount', label: 'Amount', render: (v, r) => money(v, r.currency) },
    { key: 'status', label: 'Status', render: (v) => v || '—' },
  ];

  return (
    <div className="page-container">
      <header>
        <h1 className="page-title">Document Register</h1>
        <p className="page-subtitle">Every invoice, receipt voucher, payment voucher and journal entry, each with its own automatic number. Numbers are never reused or edited.</p>
      </header>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', margin: '16px 0' }}>
        <select className="form-select" value={type} onChange={(e) => setType(e.target.value)} aria-label="Filter by document type">
          <option value="">All documents ({(rows || []).length})</option>
          {TYPES.map(([c, n]) => <option key={c} value={c}>{n} ({(rows || []).filter((r) => r.code === c).length})</option>)}
        </select>
        <input className="form-input" style={{ minWidth: 260 }} placeholder="Search number or name" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search documents" />
      </div>
      {error && <p className="auth-form__error" role="alert">{error}</p>}
      {rows === null ? <p>Loading…</p> : <DataTable columns={columns} data={shown} emptyMessage="No documents yet." />}
    </div>
  );
}
