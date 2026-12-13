import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { Button } from '../../components/ui/FormElements';
import '../agents/Agents.css';

// The only screen the contracted ISMS developer can open (boss, 13 Dec). She builds the
// ISO/IEC 27001 internal audit system on its own; here she reads the brief and logs progress,
// which the Super Admin can follow at any time.
const SCOPE = [
  'ISO/IEC 27001 ISMS internal audit system that a client company sets up for itself.',
  'Monitoring 24 hours a day, 365 days a year, for non-conformities.',
  'Management is notified on the Certify.cx™ dashboard and by email.',
  'Built as a stand-alone system first. Integration with QMS and ERP comes after testing.',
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
