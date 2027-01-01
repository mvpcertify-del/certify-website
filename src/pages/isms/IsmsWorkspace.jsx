import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { Button } from '../../components/ui/FormElements';
import '../agents/Agents.css';

// Requested ISMS scope from the client email. The Super Admin can follow build progress here;
// deployment and pilot acceptance remain separate from this progress log.
const SCOPE = [
  'Objective: Build a stand-alone ISO/IEC 27001:2022 ISMS and internal-audit system that Certify.cx™ can set up for each client company.',
  'Client enablement: Provide the system with its policies, procedures and operations manual for clients that do not have the resources to establish them.',
  'Core workflow: Support risk assessment, a tailored Statement of Applicability (SoA) and risk-treatment plan, control evidence, nonconformities and corrective actions through closure verification.',
  'Audit readiness: Generate internal-audit reports and provide third-party auditors with read-only review of the SoA, reports, evidence packages, and open or closed nonconformities.',
  'Monitoring: Check continuously for overdue corrective actions, missing evidence and missed audits; notify management in the dashboard and by email.',
  'Integration: Build standalone first, with an integration-ready design for ISO 9001, ISO 14001, SOC 2 and other systems or standards.',
];

export default function IsmsWorkspace() {
  const [rows, setRows] = useState([]);
  const [note, setNote] = useState('');
  const [link, setLink] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const { data, error: e } = await supabase.from('isms_dev_updates')
      .select('id,note,link,created_at').order('created_at', { ascending: false }).limit(200);
    if (e) setError(e.message); else setRows(data || []);
  }, []);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load(); }, [load]);

  const add = async (e) => {
    e.preventDefault();
    setError('');
    const { error: err } = await supabase.from('isms_dev_updates').insert({ note: note.trim(), link: link.trim() || null });
    if (err) { setError(err.message); return; }
    setNote(''); setLink(''); load();
  };

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1 className="page-title">ISMS Internal Audit: build workspace</h1>
          <p className="page-subtitle">ISO/IEC 27001 internal audit system, stand-alone build</p>
        </div>
      </div>
      <div className="agents__card">
        <h3>Scope</h3>
        <ul>{SCOPE.map((s) => <li key={s}>{s}</li>)}</ul>
      </div>
      <form className="agents__card agents__form" onSubmit={add}>
        <h3>Progress log</h3>
        <textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="What was done, what is next" required />
        <input type="url" value={link} onChange={(e) => setLink(e.target.value)} placeholder="Link to code or demo (optional)" />
        <Button type="submit" size="sm">Add update</Button>
        {error && <p className="agents__error">{error}</p>}
      </form>
      {rows.map((r) => (
        <div key={r.id} className="agents__card">
          <small>{new Date(r.created_at).toLocaleString()}</small>
          <p>{r.note}</p>
          {r.link && /^https?:\/\//.test(r.link) && <a href={r.link} target="_blank" rel="noopener noreferrer">{r.link}</a>}
        </div>
      ))}
    </div>
  );
}
